<?php

declare(strict_types=1);

namespace App\Controller\Api;

use App\Live\Collector\LiveStore;
use App\Live\Collector\Sources;
use App\Repository\FetchLogRepository;
use DateTimeInterface;
use Symfony\Component\Clock\ClockInterface;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\Routing\Attribute\Route;

/**
 * Age and last error per source. HTTP 503 as soon as a required source is stale (docs/PLAN.md section 4); the watchdog
 * workflow checks exactly that.
 */
final readonly class StatusController
{
    public function __construct(
        private LiveStore $store,
        private Sources $sources,
        private FetchLogRepository $logs,
        private ClockInterface $clock,
    ) {}

    #[Route('/api/status', name: 'api_status', methods: ['GET'])]
    public function __invoke(): JsonResponse
    {
        $now = $this->clock->now();
        $sources = [];
        $ok = true;
        foreach ($this->sources->names() as $name) {
            $snapshot = $this->store->snapshot($name);
            $stale = $this->store->isStale($name, $now);
            $required = $this->sources->required($name);
            $ok = $ok && !($required && $stale);
            $attempt = $this->logs->lastAttempt($name);
            $error = $this->logs->lastError($name);
            $sources[$name] = [
                'label' => $this->sources->label($name),
                'required' => $required,
                'stale' => $stale,
                'staleAfterMinutes' => $this->sources->staleMinutes($name),
                'updatedAt' => $snapshot?->dataTime()->format(DateTimeInterface::ATOM),
                'ageMinutes' => null === $snapshot
                    ? null
                    : intdiv($now->getTimestamp() - $snapshot->dataTime()->getTimestamp(), 60),
                'lastAttempt' => null === $attempt
                    ? null
                    : ['at' => $attempt->startedAt->format(DateTimeInterface::ATOM), 'status' => $attempt->status],
                'lastError' => null === $error
                    ? null
                    : ['at' => $error->startedAt->format(DateTimeInterface::ATOM), 'message' => $error->error],
            ];
        }

        $response = new JsonResponse(
            ['generatedAt' => $now->format(DateTimeInterface::ATOM), 'ok' => $ok, 'sources' => $sources],
            $ok ? 200 : 503,
        );
        $response->headers->set('Cache-Control', 'no-store');

        return $response;
    }
}
