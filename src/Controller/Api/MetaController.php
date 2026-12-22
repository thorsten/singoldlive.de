<?php

declare(strict_types=1);

namespace App\Controller\Api;

use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\Routing\Attribute\Route;

/**
 * Basic facts about the deployment. The deploy workflow uses it as smoke test.
 */
final readonly class MetaController
{
    public function __construct(
        #[Autowire(env: 'default::APP_BUILD_ID')]
        private ?string $buildId,
    ) {}

    #[Route('/api/meta', name: 'api_meta', methods: ['GET'])]
    public function __invoke(): JsonResponse
    {
        $response = new JsonResponse([
            'name' => 'Singoldlive',
            'build' => null === $this->buildId || '' === $this->buildId ? null : $this->buildId,
        ]);
        $response->headers->set('Cache-Control', 'no-store');

        return $response;
    }
}
