<?php

declare(strict_types=1);

namespace App\Live\View;

use App\Entity\LiveSnapshot;
use App\Live\Collector\LiveStore;
use App\Live\Collector\Sources;
use App\Live\Model\ChargingSite;
use App\Live\Model\ChargingStatus;
use App\Live\Model\Departure;
use App\Live\Model\SolarNow;
use App\Live\Model\TrainBoard;
use App\Live\Model\Weather;
use App\Live\Model\WeatherHour;
use App\Live\Rule\SunCalculator;
use App\Live\Source\SourceException;
use DateTimeImmutable;
use DateTimeInterface;
use DateTimeZone;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * Builds the answer of GET /api/live (docs/PLAN.md section 4): headline, trains, solar, charging, weather, rain and weather warnings, each block
 * with updatedAt, stale and source. Stale data is handled after docs/PLAN.md 5.1. generatedAt is the time of the answer.
 */
final readonly class LiveView
{
    public function __construct(
        private LiveStore $store,
        private Sources $sources,
        private HeadlineService $headlines,
        private WarningsView $warnings,
        #[Autowire('%app.timezone%')]
        private string $timezone,
        #[Autowire('%app.location.latitude%')]
        private float $latitude,
        #[Autowire('%app.location.longitude%')]
        private float $longitude,
        #[Autowire('%app.live.trains_minutes%')]
        private int $trainsMinutes,
    ) {}

    /**
     * @return array<string, mixed>
     */
    public function build(DateTimeImmutable $now): array
    {
        $headline = $this->headlines->current($now);

        return [
            // The page marks an answer as old once it gets no newer one, e.g. offline from the service worker's cache
            'generatedAt' => $now->format(DateTimeInterface::ATOM),
            'headline' => [
                'text' => $headline->text,
                'short' => $headline->short,
                'rule' => $headline->rule,
                'since' => $headline->since->format(DateTimeInterface::ATOM),
            ],
            'values' => $this->values($now),
            'trains' => $this->trains($now),
            'solar' => $this->solar($now),
            'charging' => $this->charging($now),
            'weather' => $this->weather($now),
            'rain' => $this->rain($now),
            'warnings' => $this->warnings->build($now),
        ];
    }

    /**
     * The four values as finished text, in the order of the page (docs/PLAN.md section 1).
     *
     * @return list<array{key: string, label: string, value: string, detail: string, stale: bool}>
     */
    private function values(DateTimeImmutable $now): array
    {
        $trainsStale = $this->store->isStale(Sources::TRAINS, $now);
        $solarStale = $this->store->isStale(Sources::SOLAR, $now);
        $chargingStale = $this->store->isStale(Sources::CHARGING, $now);
        $weatherStale = $this->store->isStale(Sources::WEATHER, $now);
        $board = $trainsStale ? null : $this->read(Sources::TRAINS, TrainBoard::fromPayload(...));
        $times = SunCalculator::times($now, $this->latitude, $this->longitude, $this->timezone);

        return [
            ['key' => 'station', 'stale' => $trainsStale]
                + ValueTexts::station($board?->departures, $now, $this->timezone),
            ['key' => 'roofs', 'stale' => $solarStale]
                + ValueTexts::roofs(
                    $this->read(Sources::SOLAR, SolarNow::fromPayload(...)),
                    $solarStale,
                    $this->timezone,
                ),
            ['key' => 'charging', 'stale' => $chargingStale]
                + ValueTexts::charging(
                    $chargingStale ? null : $this->read(Sources::CHARGING, ChargingStatus::fromPayload(...)),
                    $now,
                ),
            ['key' => 'sky', 'stale' => $weatherStale]
                + ValueTexts::sky(
                    $weatherStale ? null : $this->read(Sources::WEATHER, Weather::fromPayload(...)),
                    $times['sunrise'] ?? null,
                    $times['sunset'] ?? null,
                    $this->timezone,
                    $this->store->state($now)->precipitation(),
                ),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function block(string $source, DateTimeImmutable $now): array
    {
        $snapshot = $this->store->snapshot($source);

        return [
            'updatedAt' => $snapshot?->dataTime()->format(DateTimeInterface::ATOM),
            'stale' => $this->store->isStale($source, $now),
            'source' => $this->sources->label($source),
        ];
    }

    /**
     * Stale: no train moves (docs/PLAN.md 5.1), so the list stays empty.
     *
     * @return array<string, mixed>
     */
    private function trains(DateTimeImmutable $now): array
    {
        $block = $this->block(Sources::TRAINS, $now);
        $board = $this->store->isStale(Sources::TRAINS, $now)
            ? null
            : $this->read(Sources::TRAINS, TrainBoard::fromPayload(...));
        $until = $now->modify(sprintf('+%d minutes', $this->trainsMinutes));
        $departures = array_values(array_filter(
            $board->departures ?? [],
            static fn(Departure $departure): bool => (
                $departure->time() >= $now->modify('-2 minutes')
                && $departure->planned <= $until
            ),
        ));

        return $block + ['departures' => array_map($this->departure(...), $departures)];
    }

    /**
     * @return array<string, scalar|null>
     */
    private function departure(Departure $departure): array
    {
        $zone = new DateTimeZone($this->timezone);

        return [
            'time' => $departure->planned->setTimezone($zone)->format('H:i'),
            'planned' => $departure->planned->format(DateTimeInterface::ATOM),
            'expected' => $departure->expected?->format(DateTimeInterface::ATOM),
            'delayMin' => $departure->delayMin,
            'canceled' => $departure->canceled,
            'type' => $departure->type,
            'line' => $departure->line,
            'destination' => $departure->destination,
            'direction' => $departure->direction,
            'platform' => $departure->platform,
            // Right-hand traffic: platform 3 (east) to Augsburg, platform 1 (west) to the south; the platform from the
            // data wins, the direction is only the fallback (docs/PLAN.md 5.2)
            'track' => match ($departure->platform) {
                '3' => 'east',
                '1' => 'west',
                default => 'augsburg' === $departure->direction ? 'east' : 'west',
            },
        ];
    }

    /**
     * Stale: modules neutral, the value stays with its time (docs/PLAN.md 5.1).
     *
     * @return array<string, mixed>
     */
    private function solar(DateTimeImmutable $now): array
    {
        $block = $this->block(Sources::SOLAR, $now);
        $stale = $this->store->isStale(Sources::SOLAR, $now);
        $solar = $this->read(Sources::SOLAR, SolarNow::fromPayload(...));

        return $block
        + [
            'pvKw' => $solar?->pvKw,
            'installedKwp' => $solar?->installedKwp,
            'todayKwh' => $solar?->todayKwh,
            'glow' => $stale ? null : self::rounded($solar?->glow()),
        ];
    }

    /**
     * Only points with a known state count; the rest is named. Stale: every site grey (docs/PLAN.md 5.1 and 5.4).
     *
     * @return array<string, mixed>
     */
    private function charging(DateTimeImmutable $now): array
    {
        $block = $this->block(Sources::CHARGING, $now);
        $charging = $this->read(Sources::CHARGING, ChargingStatus::fromPayload(...));
        $stale = $this->store->isStale(Sources::CHARGING, $now);
        // The totals of Singoldstrom while its states are at most 30 minutes old, else only the number of points
        $live = $stale ? null : $charging?->live($now);

        return $block
        + [
            'chargePoints' => $stale ? null : $charging?->totals->chargePoints,
            'live' => null !== $live,
            'liveUpdatedAt' => $charging?->liveFetchedAt?->format(DateTimeInterface::ATOM),
            'available' => $live?->available,
            'occupied' => $live?->occupied,
            'outOfService' => $live?->outOfService,
            'unknown' => $live?->unknown,
            'withoutLive' => $live?->withoutLive,
            'sites' => array_map(
                static fn(ChargingSite $site): array => [
                    'id' => $site->id,
                    'name' => $site->name,
                    'lon' => $site->lon,
                    'lat' => $site->lat,
                    'state' => null === $live ? ChargingSite::UNKNOWN : $site->state(),
                    // Points of this site, for the panel of a picked site; unknown without live states like the totals above
                    'available' => null === $live ? null : $site->available,
                    'occupied' => null === $live ? null : $site->occupied,
                    'withoutStatus' => null === $live ? null : $site->withoutStatus(),
                    // From the register, not live: stays on stale data
                    'powerKw' => $site->powerKw,
                    'connectors' => $site->connectors,
                ],
                $charging->sites ?? [],
            ),
        ];
    }

    /**
     * Stale: no values ("keine aktuellen Daten"), the sky follows the sun alone (docs/PLAN.md 5.1).
     *
     * @return array<string, mixed>
     */
    private function weather(DateTimeImmutable $now): array
    {
        $block = $this->block(Sources::WEATHER, $now);
        $weather = $this->store->isStale(Sources::WEATHER, $now)
            ? null
            : $this->read(Sources::WEATHER, Weather::fromPayload(...));
        $position = SunCalculator::position($now, $this->latitude, $this->longitude);
        $times = SunCalculator::times($now, $this->latitude, $this->longitude, $this->timezone) ?? [
            'sunrise' => null,
            'sunset' => null,
        ];

        return $block
        + [
            'temperature' => $weather?->temperature,
            'weatherCode' => $weather?->weatherCode,
            'cloudCover' => $weather?->cloudCover,
            'precipitation' => $weather?->precipitation,
            'snowfall' => $weather?->snowfall,
            'snowing' => $weather?->isSnowing(),
            'snowDepth' => $weather?->snowDepth,
            'windSpeed' => $weather?->windSpeed,
            'windDirection' => $weather?->windDirection,
            'visibility' => $weather?->visibility,
            'evening' => array_map(
                static fn(WeatherHour $hour): array => $hour->toPayload(),
                $weather?->evening($now, new DateTimeZone($this->timezone)) ?? [],
            ),
            'sun' => [
                'elevation' => round($position['elevation'], 2),
                'azimuth' => round($position['azimuth'], 2),
                'sunrise' => $times['sunrise']?->format(DateTimeInterface::ATOM),
                'sunset' => $times['sunset']?->format(DateTimeInterface::ATOM),
            ],
        ];
    }

    /**
     * The outlook of the radar for the town (docs/PLAN.md 5.8): small, the grid itself comes from GET /api/radar.
     * Stale or without an image for now: state null, and everything follows the weather block as before. "kind" comes
     * from Open-Meteo, the radar cannot tell rain from snow.
     *
     * @return array<string, mixed>
     */
    private function rain(DateTimeImmutable $now): array
    {
        $state = $this->store->state($now);
        $rain = $state->rain;
        $kind = $state->precipitation()?->kind;

        return (
            $this->block(Sources::RADAR, $now)
            + [
                'state' => $rain?->state,
                'kind' => null === $rain ? null : $kind,
                'startsAt' => $rain?->startsAt?->format(DateTimeInterface::ATOM),
                'endsAt' => $rain?->endsAt?->format(DateTimeInterface::ATOM),
                'mmH' => $rain?->nowMmH,
                'peakMmH' => $rain?->peakMmH,
                'text' => null === $rain ? null : RainTexts::sentence($rain, $kind, $now, $this->timezone),
            ]
        );
    }

    private static function rounded(?float $value): ?float
    {
        return null === $value ? null : round($value, 3);
    }

    /**
     * @template T
     *
     * @param callable(array<array-key, mixed>): T $reader
     *
     * @return T|null
     */
    private function read(string $source, callable $reader): mixed
    {
        $snapshot = $this->store->snapshot($source);
        if (!$snapshot instanceof LiveSnapshot) {
            return null;
        }
        try {
            return $reader($snapshot->payload);
        } catch (SourceException) {
            return null;
        }
    }
}
