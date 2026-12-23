<?php

declare(strict_types=1);

namespace App\Controller\Api;

use App\Live\View\RadarView;
use Symfony\Component\Clock\ClockInterface;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

/**
 * The radar images around the town (docs/PLAN.md section 4). The page asks only when something falls or is coming, or
 * when someone opens the view "Himmel". With ETag and one minute public cache: new images come every five minutes.
 */
final readonly class RadarController
{
    public function __construct(
        private RadarView $view,
        private ClockInterface $clock,
    ) {}

    #[Route('/api/radar', name: 'api_radar', methods: ['GET'])]
    public function __invoke(Request $request): Response
    {
        $response = new Response($this->view->build($this->clock->now()), 200, ['Content-Type' => 'application/json']);
        $response->setEtag(hash('xxh128', (string) $response->getContent()));
        $response->setPublic();
        $response->setMaxAge(60);
        $response->isNotModified($request);

        return $response;
    }
}
