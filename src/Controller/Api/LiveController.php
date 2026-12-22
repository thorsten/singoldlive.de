<?php

declare(strict_types=1);

namespace App\Controller\Api;

use App\Live\View\LiveView;
use Symfony\Component\Clock\ClockInterface;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

/**
 * Everything the page shows live (docs/PLAN.md section 4). With ETag and 30 seconds public cache; the browser asks
 * once a minute.
 */
final readonly class LiveController
{
    public function __construct(
        private LiveView $view,
        private ClockInterface $clock,
    ) {}

    #[Route('/api/live', name: 'api_live', methods: ['GET'])]
    public function __invoke(Request $request): Response
    {
        $response = new JsonResponse();
        // Measured values stay numbers with fraction (0.0, not 0), so the frontend types hold
        $response->setEncodingOptions($response->getEncodingOptions() | JSON_PRESERVE_ZERO_FRACTION);
        $response->setData($this->view->build($this->clock->now()));
        $response->setEtag(hash('xxh128', (string) $response->getContent()));
        $response->setPublic();
        $response->setMaxAge(30);
        $response->isNotModified($request);

        return $response;
    }
}
