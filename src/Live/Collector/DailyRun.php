<?php

declare(strict_types=1);

namespace App\Live\Collector;

use App\Entity\FetchLog;
use App\Live\Source\SingoldstromClient;
use App\Live\Source\SourceException;
use App\Repository\EventRepository;
use App\Repository\FetchLogRepository;
use App\Repository\LiveMetricRepository;
use App\Repository\LiveSnapshotRepository;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\Clock\ClockInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * Once a day: fetch the plants that may be shown one by one and delete what is past its retention
 * (docs/PLAN.md section 4). Called by app:daily and /api/internal/cron/daily.
 */
class DailyRun
{
    /**
     * @param array{event: int, fetch_log: int, live_metric: int} $retention days
     */
    public function __construct(
        private readonly SingoldstromClient $singoldstrom,
        private readonly LiveSnapshotRepository $snapshots,
        private readonly EventRepository $events,
        private readonly FetchLogRepository $logs,
        private readonly LiveMetricRepository $metrics,
        private readonly EntityManagerInterface $entityManager,
        private readonly ClockInterface $clock,
        #[Autowire('%app.retention%')]
        private readonly array $retention,
    ) {}

    /**
     * @return array{plants: string, deleted: array{event: int, fetch_log: int, live_metric: int}}
     */
    public function run(): array
    {
        $now = $this->clock->now();
        $timer = hrtime(true);
        try {
            $plants = $this->singoldstrom->plants();
            $this->snapshots->store(Sources::PLANTS, $now, null, $plants);
            $status = FetchLog::OK;
            $error = null;
        } catch (SourceException $exception) {
            $status = FetchLog::ERROR;
            $error = mb_substr($exception->getMessage(), 0, 500);
        }
        $this->entityManager->persist(
            new FetchLog(Sources::PLANTS, $now, $status, (int) ((hrtime(true) - $timer) / 1_000_000), $error),
        );
        $this->entityManager->flush();

        $before = static fn(int $days) => $now->modify(sprintf('-%d days', $days));

        return [
            'plants' => null === $error ? $status : 'error: ' . $error,
            'deleted' => [
                'event' => $this->events->deleteBefore($before($this->retention['event'])),
                'fetch_log' => $this->logs->deleteBefore($before($this->retention['fetch_log'])),
                'live_metric' => $this->metrics->deleteBefore($before($this->retention['live_metric'])),
            ],
        ];
    }
}
