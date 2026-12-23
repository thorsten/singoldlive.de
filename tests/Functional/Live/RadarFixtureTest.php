<?php

declare(strict_types=1);

namespace App\Tests\Functional\Live;

use App\Tests\Support\BuiltRadar;
use App\Tests\Support\SourceResponses;

/**
 * The answers of GET /api/radar that Vitest and Playwright use (frontend/e2e/fixtures) are what this backend delivers,
 * not hand-made: this test fails as soon as they differ. Write them anew with UPDATE_FIXTURES=1 vendor/bin/phpunit
 * --filter RadarFixtureTest. The radar answer behind them is self-made (BuiltRadar::frontFromWest).
 */
final class RadarFixtureTest extends LiveTestCase
{
    /** The clock of the frontend fixtures: 21.12.2026, 19:15 local time (frontend/e2e/support.ts) */
    private const string RUN = '2026-12-21T18:15:00+00:00';

    private static function compare(string $file, string $body): void
    {
        $path = dirname(__DIR__, 3) . '/frontend/e2e/fixtures/' . $file;
        if ('1' === getenv('UPDATE_FIXTURES')) {
            file_put_contents($path, $body . "\n");
        }
        static::assertFileExists($path);
        static::assertSame($body . "\n", file_get_contents($path), $file . ' is not what GET /api/radar delivers');
    }

    public function testFrontFromTheWest(): void
    {
        $this->boot(new SourceResponses([
            SourceResponses::RADAR => BuiltRadar::response(BuiltRadar::frontFromWest(self::RUN)),
        ]));
        $this->clock->modify('2026-12-21 18:15:00');
        $this->cron('live');

        $this->browser->request('GET', '/api/radar');
        static::assertResponseIsSuccessful();
        self::compare('radar-front.json', (string) $this->browser->getResponse()->getContent());
    }

    public function testWithoutRadar(): void
    {
        $this->boot();

        $this->browser->request('GET', '/api/radar');
        static::assertResponseIsSuccessful();
        self::compare('radar-none.json', (string) $this->browser->getResponse()->getContent());
    }
}
