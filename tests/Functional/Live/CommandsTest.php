<?php

declare(strict_types=1);

namespace App\Tests\Functional\Live;

use App\Tests\Support\SourceResponses;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Component\Console\Tester\CommandTester;
use Symfony\Component\Filesystem\Filesystem;
use Symfony\Component\HttpClient\Response\MockResponse;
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
        static::assertMatchesRegularExpression('/events\s+2 new/', $tester->getDisplay());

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

    public function testFetchSamplesShortensLists(): void
    {
        $this->boot(new SourceResponses([
            'https://singoldstrom.test/api/plants' => new MockResponse('', ['http_code' => 500]),
        ]));
        $directory = sys_get_temp_dir() . '/singoldlive-samples-' . bin2hex(random_bytes(4));

        try {
            $tester = $this->tester('app:live:fetch-samples');
            static::assertSame(1, $tester->execute(['--dir' => $directory]));
            static::assertStringContainsString('HTTP 500', $tester->getDisplay());

            $board = json_decode((string) file_get_contents($directory . '/real-singoldtakt-board.json'), true);
            static::assertIsArray($board);
            static::assertCount(4, $board['departures']);
            static::assertFileExists($directory . '/real-open-meteo-current.json');
            static::assertFileDoesNotExist($directory . '/real-singoldstrom-plants.json');

            // The radar keeps every image: measurement and forecast stand in one list
            $radar = json_decode((string) file_get_contents($directory . '/real-brightsky-radar.json'), true);
            static::assertIsArray($radar);
            static::assertCount(31, $radar['radar']);
            $asked = array_values(array_filter($this->responses->urls, static fn(string $url): bool => str_starts_with(
                $url,
                'https://brightsky.test/radar?',
            )));
            static::assertCount(1, $asked);
            $query = [];
            parse_str((string) parse_url($asked[0], PHP_URL_QUERY), $query);
            // 17:17 UTC: half an hour back, rounded down to five minutes, and two hours ahead
            static::assertSame('2026-12-22T16:45:00+00:00', $query['date']);
            static::assertSame('2026-12-22T19:17:00+00:00', $query['last_date']);
        } finally {
            new Filesystem()->remove($directory);
        }
    }
}
