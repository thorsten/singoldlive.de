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
    /** Two minutes before the clock of the frontend fixtures, which is that of LiveTestCase (frontend/e2e/support.ts) */
    private const string RUN = SourceResponses::RADAR_RUN;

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
