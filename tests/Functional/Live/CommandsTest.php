<?php

declare(strict_types=1);

namespace App\Tests\Functional\Live;

use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Component\Console\Tester\CommandTester;
use Symfony\Component\Lock\LockFactory;

final class CommandsTest extends LiveTestCase
{
    private function tester(string $name): CommandTester
    {
        $kernel = static::$kernel;
        static::assertNotNull($kernel);

        return new CommandTester(new Application($kernel)->find($name));
    }

    public function testCollectAndForce(): void
    {
        $this->boot();

        $tester = $this->tester('app:live:collect');
        static::assertSame(0, $tester->execute([]));
        static::assertMatchesRegularExpression('/trains\s+ok/', $tester->getDisplay());
        static::assertMatchesRegularExpression('/events\s+3 new/', $tester->getDisplay());

        static::assertSame(0, $tester->execute([]));
        static::assertMatchesRegularExpression('/weather\s+skipped/', $tester->getDisplay());

        static::assertSame(0, $tester->execute(['--force' => true]));
        static::assertMatchesRegularExpression('/weather\s+ok/', $tester->getDisplay());
    }

    public function testCollectWhileLocked(): void
    {
        $this->boot();
        $locks = static::getContainer()->get('lock.factory');
        static::assertInstanceOf(LockFactory::class, $locks);
        $lock = $locks->createLock('live-collector');
        $lock->acquire();

        try {
            $tester = $this->tester('app:live:collect');
            static::assertSame(0, $tester->execute([]));
            static::assertStringContainsString('Another run is still going.', $tester->getDisplay());
        } finally {
            $lock->release();
        }
    }

    public function testDaily(): void
    {
        $this->boot();

        $tester = $this->tester('app:daily');
        static::assertSame(0, $tester->execute([]));
        static::assertMatchesRegularExpression('/plants\s+ok/', $tester->getDisplay());
        static::assertStringContainsString('deleted   live_metric: 0', $tester->getDisplay());
    }
}
