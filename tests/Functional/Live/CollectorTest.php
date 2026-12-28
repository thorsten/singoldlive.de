<?php

declare(strict_types=1);

namespace App\Tests\Functional\Live;

use App\Entity\Event;
use App\Entity\FetchLog;
use App\Entity\LiveMetric;
use App\Entity\LiveSnapshot;
use App\Live\Collector\LiveCollector;
use App\Tests\Support\SourceResponses;
use Symfony\Component\HttpClient\Response\MockResponse;
use Symfony\Component\Lock\LockFactory;

final class CollectorTest extends LiveTestCase
{
    private function collector(): LiveCollector
    {
        $collector = static::getContainer()->get(LiveCollector::class);
        static::assertInstanceOf(LiveCollector::class, $collector);

        return $collector;
    }

    public function testFetchesEverySourceOnceItsIntervalIsOver(): void
    {
        $this->boot();

        $first = $this->collector()->collect();
        static::assertFalse($first['locked']);
        static::assertSame(
            [
                'trains' => 'ok',
                'solar' => 'ok',
                'charging' => 'ok',
                'weather' => 'ok',
                'radar' => 'ok',
                'warnings' => 'ok',
            ],
            $first['sources'],
        );

        $snapshots = $this->entityManager()->getRepository(LiveSnapshot::class)->findAll();
        static::assertCount(6, $snapshots);
        $metrics = $this->entityManager()->getRepository(LiveMetric::class)->count([]);
        static::assertSame(11, $metrics);

        // Right after: nothing is due
        $again = $this->collector()->collect();
        static::assertSame(
            [
                'trains' => 'skipped',
                'solar' => 'skipped',
                'charging' => 'skipped',
                'weather' => 'skipped',
                'radar' => 'skipped',
                'warnings' => 'skipped',
            ],
            $again['sources'],
        );

        // Five minutes later (cron drift of a few seconds allowed): trains, solar, radar and warnings, charging after ten, weather after 15
        $this->clock->modify('+4 minutes 45 seconds');
        static::assertSame(
            [
                'trains' => 'ok',
                'solar' => 'ok',
                'charging' => 'skipped',
                'weather' => 'skipped',
                'radar' => 'ok',
                'warnings' => 'ok',
            ],
            $this->collector()->collect()['sources'],
        );
        $this->clock->modify('+10 minutes 15 seconds');
        static::assertSame(
            [
                'trains' => 'ok',
                'solar' => 'ok',
                'charging' => 'ok',
                'weather' => 'ok',
                'radar' => 'ok',
                'warnings' => 'ok',
            ],
            $this->collector()->collect()['sources'],
        );

        // Same source times give no duplicates; charging has no source time, so its three series grow per fetch. The
        // radar writes no series at all: only its last answer is kept
        static::assertSame(14, $this->entityManager()->getRepository(LiveMetric::class)->count([]));
        static::assertSame(16, $this->entityManager()->getRepository(FetchLog::class)->count([]));
        static::assertNotContains(
            'https://singoldtakt.de/api/board',
            $this->responses->requested,
            'Tests must never reach a real source',
        );
    }

    public function testOneFailingSourceDoesNotStopTheOthers(): void
    {
        $this->boot(new SourceResponses([
            'https://singoldstrom.test/api/now' => new MockResponse('down', ['http_code' => 502]),
        ]));

        $result = $this->collector()->collect();

        static::assertSame('ok', $result['sources']['trains']);
        static::assertSame('error: https://singoldstrom.test/api/now: HTTP 502', $result['sources']['solar']);
        static::assertSame('ok', $result['sources']['charging']);
        static::assertSame('ok', $result['sources']['weather']);
        $log = $this->entityManager()->getRepository(FetchLog::class)->findOneBy(['source' => 'solar']);
        static::assertInstanceOf(FetchLog::class, $log);
        static::assertFalse($log->isOk());
        static::assertNull(
            $this->entityManager()->getRepository(LiveSnapshot::class)->findOneBy(['source' => 'solar']),
        );
    }

    public function testDetectsEventsOnce(): void
    {
        $this->boot(new SourceResponses(['https://singoldtakt.test/api/board' => SourceResponses::lateTrain()]));

        $this->collector()->collect();
        $keys = array_map(
            static fn(Event $event): string => $event->dedupeKey,
            $this->entityManager()->getRepository(Event::class)->findBy([], ['dedupeKey' => 'ASC']),
        );
        // The RE 18:26 to Kempten is seven minutes late (changed by the test); at 18:17 local time sunrise and sunset are past
        static::assertSame(['sunrise:2026-12-22', 'sunset:2026-12-22', 'train-delayed:RE-57426-202612221726'], $keys);

        $this->clock->modify('+5 minutes');
        static::assertSame(0, $this->collector()->collectAll()['events']);
    }

    public function testParallelRunIsLocked(): void
    {
        $this->boot();
        $locks = static::getContainer()->get('lock.factory');
        static::assertInstanceOf(LockFactory::class, $locks);
        $lock = $locks->createLock('live-collector');
        static::assertTrue($lock->acquire());

        try {
            static::assertSame(['locked' => true, 'sources' => [], 'events' => 0], $this->collector()->collect());
        } finally {
            $lock->release();
        }
    }
}
