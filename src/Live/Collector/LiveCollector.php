<?php

declare(strict_types=1);

namespace App\Live\Collector;

use App\Entity\FetchLog;
use App\Live\Model\ChargingStatus;
use App\Live\Model\LiveState;
use App\Live\Model\RadarSeries;
use App\Live\Model\SolarNow;
use App\Live\Model\TrainBoard;
use App\Live\Model\WarningSet;
use App\Live\Model\Weather;
use App\Live\Rule\EventDetector;
use App\Live\Source\BrightSkyClient;
use App\Live\Source\DwdWarningsClient;
use App\Live\Source\OpenMeteoClient;
use App\Live\Source\SingoldstromClient;
use App\Live\Source\SingoldtaktClient;
use App\Live\Source\SourceException;
use App\Repository\EventRepository;
use App\Repository\FetchLogRepository;
use App\Repository\LiveMetricRepository;
use App\Repository\LiveSnapshotRepository;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\Clock\ClockInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\Lock\LockFactory;

/**
 * One run of the live cron (docs/PLAN.md phase 4): every source whose interval is over is fetched on its own, so one
 * failing source does not stop the others. A lock keeps two runs from overlapping. Afterwards the events are detected
 * from the change of state. Called by app:live:collect and /api/internal/cron/live.
 */
class LiveCollector
{
    public const string SOLAR_METRIC = 'solar.pv_kw';

    /** Cron calls drift by some seconds; a source counts as due this much before its interval is over */
    private const int TOLERANCE_SECONDS = 30;

    public function __construct(
        private readonly SingoldtaktClient $singoldtakt,
        private readonly SingoldstromClient $singoldstrom,
        private readonly OpenMeteoClient $openMeteo,
        private readonly BrightSkyClient $brightSky,
        private readonly DwdWarningsClient $dwdWarnings,
        private readonly LiveSnapshotRepository $snapshots,
        private readonly LiveMetricRepository $metrics,
        private readonly FetchLogRepository $logs,
        private readonly EventRepository $events,
        private readonly LiveStore $store,
        private readonly Sources $sources,
        private readonly EventDetector $detector,
        private readonly EntityManagerInterface $entityManager,
        private readonly LockFactory $locks,
        private readonly ClockInterface $clock,
        #[Autowire('%app.timezone%')]
        private readonly string $timezone,
    ) {}

    /**
     * @return array{locked: bool, sources: array<string, string>, events: int}
     *               per source "ok", "error: …" or "skipped"
     */
    public function collect(): array
    {
        return $this->run(false);
    }

    /**
     * Like collect(), but fetches every source regardless of its interval (console, by hand).
     *
     * @return array{locked: bool, sources: array<string, string>, events: int}
     */
    public function collectAll(): array
    {
        return $this->run(true);
    }

    /**
     * @return array{locked: bool, sources: array<string, string>, events: int}
     */
    private function run(bool $all): array
    {
        $lock = $this->locks->createLock('live-collector', 300);
        if (!$lock->acquire()) {
            return ['locked' => true, 'sources' => [], 'events' => 0];
        }
        try {
            // Before fetching, and only with fresh sources: events compare two states that were both valid
            $previous = $this->store->state($this->clock->now());
            $results = [];
            foreach (Sources::LIVE as $source) {
                $results[$source] = $all || $this->due($source) ? $this->fetch($source) : 'skipped';
            }
            $events = $this->recordEvents($previous);

            return ['locked' => false, 'sources' => $results, 'events' => $events];
        } finally {
            $lock->release();
        }
    }

    private function due(string $source): bool
    {
        $last = $this->logs->lastAttempt($source);
        if (null === $last) {
            return true;
        }
        $elapsed = $this->clock->now()->getTimestamp() - $last->startedAt->getTimestamp();

        return $elapsed >= (($this->sources->intervalMinutes($source) * 60) - self::TOLERANCE_SECONDS);
    }

    private function fetch(string $source): string
    {
        $started = $this->clock->now();
        $timer = hrtime(true);
        try {
            match ($source) {
                Sources::TRAINS => $this->storeTrains($this->singoldtakt->board(), $started),
                Sources::SOLAR => $this->storeSolar($this->singoldstrom->now(), $started),
                Sources::CHARGING => $this->storeCharging($this->singoldstrom->chargingStations(), $started),
                Sources::RADAR => $this->storeRadar($this->brightSky->radar($started), $started),
                Sources::WARNINGS => $this->storeWarnings($this->dwdWarnings->warnings(), $started),
                default => $this->storeWeather($this->openMeteo->current(), $started),
            };
            $status = FetchLog::OK;
            $error = null;
        } catch (SourceException $exception) {
            $status = FetchLog::ERROR;
            $error = mb_substr($exception->getMessage(), 0, 500);
        }
        $this->entityManager->persist(
            new FetchLog($source, $started, $status, (int) ((hrtime(true) - $timer) / 1_000_000), $error),
        );
        $this->entityManager->flush();

        return null === $error ? $status : 'error: ' . $error;
    }

    private function storeTrains(TrainBoard $board, DateTimeImmutable $fetchedAt): void
    {
        $this->snapshots->store(Sources::TRAINS, $fetchedAt, $board->collectorLastSuccess, $board->toPayload());
        $time = $board->collectorLastSuccess ?? $fetchedAt;
        $late = 0;
        $canceled = 0;
        foreach ($board->departures as $departure) {
            $canceled += $departure->canceled ? 1 : 0;
            $late += !$departure->canceled && $departure->delayMin >= 5 ? 1 : 0;
        }
        $this->metrics->add('trains.late', $time, $late);
        $this->metrics->add('trains.canceled', $time, $canceled);
    }

    private function storeSolar(SolarNow $solar, DateTimeImmutable $fetchedAt): void
    {
        $this->snapshots->store(Sources::SOLAR, $fetchedAt, $solar->timestamp, $solar->toPayload());
        if (null !== $solar->pvKw) {
            $this->metrics->add(self::SOLAR_METRIC, $solar->timestamp, $solar->pvKw);
        }
        if (null !== $solar->selfSufficiencyNow) {
            $this->metrics->add('solar.self_sufficiency', $solar->timestamp, $solar->selfSufficiencyNow);
        }
    }

    private function storeCharging(ChargingStatus $charging, DateTimeImmutable $fetchedAt): void
    {
        $this->snapshots->store(Sources::CHARGING, $fetchedAt, null, $charging->toPayload());
        $this->metrics->add('charging.available', $fetchedAt, $charging->totals->available);
        $this->metrics->add('charging.occupied', $fetchedAt, $charging->totals->occupied);
        $this->metrics->add('charging.without_status', $fetchedAt, $charging->totals->withoutStatus());
    }

    private function storeWeather(Weather $weather, DateTimeImmutable $fetchedAt): void
    {
        $this->snapshots->store(Sources::WEATHER, $fetchedAt, $weather->time, $weather->toPayload());
        $this->metrics->add('weather.temperature', $weather->time, $weather->temperature);
        $this->metrics->add('weather.precipitation', $weather->time, $weather->precipitation);
        $this->metrics->add('weather.snowfall', $weather->time, $weather->snowfall);
        $this->metrics->add('weather.cloud_cover', $weather->time, $weather->cloudCover);
    }

    /** Only the last answer: the images replace each other, nothing goes into the time series */
    private function storeRadar(RadarSeries $radar, DateTimeImmutable $fetchedAt): void
    {
        $this->snapshots->store(Sources::RADAR, $fetchedAt, $radar->run, $radar->toPayload());
    }

    /**
     * Only the last answer, also an empty one: "no warning" is a statement that needs a fresh fetch behind it. The
     * snapshot carries no time of the source, so its age is the age of the last successful fetch.
     */
    private function storeWarnings(WarningSet $warnings, DateTimeImmutable $fetchedAt): void
    {
        $this->snapshots->store(Sources::WARNINGS, $fetchedAt, null, $warnings->toPayload());
    }

    /**
     * Events from the change between the state before this run and now.
     */
    private function recordEvents(LiveState $previous): int
    {
        $now = $this->clock->now();
        $count = 0;
        foreach ($this->detector->detect($previous, $this->store->state($now), $this->todayPeak($now)) as $event) {
            $count += $this->events->record($event) ? 1 : 0;
        }
        $this->entityManager->flush();

        return $count;
    }

    /**
     * @return array{kw: float, at: DateTimeImmutable}|null
     */
    private function todayPeak(DateTimeImmutable $now): ?array
    {
        $zone = new DateTimeZone($this->timezone);
        $midnight = $now->setTimezone($zone)->setTime(0, 0);
        $peak = $this->metrics->peak(self::SOLAR_METRIC, $midnight, $midnight->modify('+1 day'));

        return null === $peak ? null : ['kw' => $peak->value, 'at' => $peak->measuredAt];
    }
}
