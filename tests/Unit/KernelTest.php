<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Kernel;
use PHPUnit\Framework\TestCase;

final class KernelTest extends TestCase
{
    public function testJsonWritesShortestFloats(): void
    {
        // all-inkl runs PHP with serialize_precision = 17: 10.754 would come out as 10.7539999999999995…
        $before = ini_get('serialize_precision');
        // @mago-expect lint:no-ini-set — the test recreates the host setting
        ini_set('serialize_precision', '17');
        try {
            $kernel = new Kernel('test', false);
            $kernel->boot();

            static::assertSame('[10.754,48.194]', json_encode([10.754, 48.194]));
            $kernel->shutdown();
        } finally {
            // @mago-expect lint:no-ini-set — restores the setting for the next tests
            ini_set('serialize_precision', (string) $before);
        }
    }
}
