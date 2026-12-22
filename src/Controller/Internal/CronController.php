<?php

declare(strict_types=1);

namespace App\Controller\Internal;

use App\Live\Collector\DailyRun;
use App\Live\Collector\LiveCollector;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\Routing\Attribute\Route;

/**
 * Called by the all-inkl cronjobs: /api/internal/cron/live?token=<CRON_TOKEN> every five minutes and
 * /api/internal/cron/daily?token=<CRON_TOKEN> once a night. The token is checked by InternalTokenSubscriber.
 */
final readonly class CronController
{
    public function __construct(
        private LiveCollector $collector,
        private DailyRun $daily,
    ) {}

    #[Route('/api/internal/cron/live', name: 'internal_cron_live', methods: ['GET', 'POST'])]
    public function live(): JsonResponse
    {
        $result = $this->collector->collect();
        $failed = array_filter($result['sources'], static fn(string $status): bool => str_starts_with(
            $status,
            'error',
        ));

        return new JsonResponse(['status' => [] === $failed ? 'ok' : 'partial'] + $result);
    }

    #[Route('/api/internal/cron/daily', name: 'internal_cron_daily', methods: ['GET', 'POST'])]
    public function daily(): JsonResponse
    {
        $result = $this->daily->run();

        return new JsonResponse(['status' => 'ok' === $result['plants'] ? 'ok' : 'partial'] + $result);
    }
}
