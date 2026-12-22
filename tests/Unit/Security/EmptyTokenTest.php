<?php

declare(strict_types=1);

namespace App\Tests\Unit\Security;

use App\Security\InternalTokenSubscriber;
use PHPUnit\Framework\TestCase;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Event\RequestEvent;
use Symfony\Component\HttpKernel\HttpKernelInterface;

final class EmptyTokenTest extends TestCase
{
    public function testEmptyConfiguredTokenRejectsEverything(): void
    {
        $subscriber = new InternalTokenSubscriber('', '');

        foreach (['/api/internal/cron/live?token=', '/api/internal/migrate'] as $path) {
            $request = Request::create($path, 'POST', server: ['HTTP_AUTHORIZATION' => 'Bearer ']);
            $event = new RequestEvent(
                $this->createStub(HttpKernelInterface::class),
                $request,
                HttpKernelInterface::MAIN_REQUEST,
            );
            $subscriber->onRequest($event);

            static::assertSame(401, $event->getResponse()?->getStatusCode(), $path);
        }
    }
}
