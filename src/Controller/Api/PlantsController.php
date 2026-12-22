<?php

declare(strict_types=1);

namespace App\Controller\Api;

use App\Live\Collector\LiveStore;
use App\Live\Collector\Sources;
use DateTimeInterface;
use Symfony\Component\Clock\ClockInterface;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpKernel\Attribute\Cache;
use Symfony\Component\Routing\Attribute\Route;

/**
 * Plants that may be shown one by one, as Singoldstrom delivers them, updated daily (docs/PLAN.md 3.2 and 5.3).
 */
#[Cache(maxage: 3600, public: true)]
final readonly class PlantsController
{
    public function __construct(
        private LiveStore $store,
        private Sources $sources,
        private ClockInterface $clock,
    ) {}

    #[Route('/api/plants', name: 'api_plants', methods: ['GET'])]
    public function __invoke(): JsonResponse
    {
        $snapshot = $this->store->snapshot(Sources::PLANTS);

        return new JsonResponse([
            'updatedAt' => $snapshot?->fetchedAt->format(DateTimeInterface::ATOM),
            'stale' => $this->store->isStale(Sources::PLANTS, $this->clock->now()),
            'source' => $this->sources->label(Sources::PLANTS),
            'plants' => $snapshot?->payload,
        ]);
    }
}
