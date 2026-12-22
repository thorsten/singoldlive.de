<?php

declare(strict_types=1);

namespace App\Controller\Api;

use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\EventDispatcher\Attribute\AsEventListener;
use Symfony\Component\HttpKernel\Event\ResponseEvent;
use Symfony\Component\HttpKernel\KernelEvents;

/**
 * In development, API responses must not be cached by the browser, otherwise freshly imported
 * data only shows up after the max-age has passed. Production keeps the #[Cache] headers.
 */
final readonly class DevNoCacheListener
{
    public function __construct(
        #[Autowire('%kernel.environment%')]
        private string $environment,
    ) {}

    #[AsEventListener(event: KernelEvents::RESPONSE, priority: -10)]
    public function onResponse(ResponseEvent $event): void
    {
        if ('dev' === $this->environment && str_starts_with($event->getRequest()->getPathInfo(), '/api/')) {
            $event->getResponse()->headers->set('Cache-Control', 'no-store');
        }
    }
}
