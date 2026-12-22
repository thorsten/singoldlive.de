<?php

declare(strict_types=1);

namespace App\Controller\Api;

use App\Live\Rule\EventText;
use App\Repository\EventRepository;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpKernel\Attribute\Cache;
use Symfony\Component\Routing\Attribute\Route;

/**
 * "Gerade passiert": the latest events, newest first (docs/PLAN.md 5.6).
 */
#[Cache(maxage: 60, public: true)]
final readonly class EventsController
{
    public function __construct(
        private EventRepository $events,
        #[Autowire('%app.live.events_limit%')]
        private int $limit,
    ) {}

    #[Route('/api/events', name: 'api_events', methods: ['GET'])]
    public function __invoke(): JsonResponse
    {
        return new JsonResponse([
            'events' => array_map(EventText::view(...), $this->events->latest($this->limit)),
        ]);
    }
}
