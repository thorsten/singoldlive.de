<?php

declare(strict_types=1);

namespace App\Tests\Functional\Live;

use App\Tests\Support\SourceResponses;

/**
 * The answers of GET /api/live, /api/events and /api/status that Vitest and Playwright use (frontend/e2e/fixtures) are
 * what this backend delivers after one run of the cron jobs "live" and "daily", not hand-made: this test fails as soon
 * as they differ. Write them anew with UPDATE_FIXTURES=1 vendor/bin/phpunit --filter FrontendFixtureTest. The clock is
 * that of LiveTestCase (22.12.2026, 17:17 UTC); frontend/e2e/support.ts and frontend/src/test/api.ts use the same.
 */
final class FrontendFixtureTest extends LiveTestCase
{
    private const int JSON =
        JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION;

    /**
     * @param array<string, string> $files file by path of the API
     */
    private function compare(array $files): void
    {
        $this->browser->disableReboot();
        $this->cron('live');
        $this->cron('daily');

        foreach ($files as $path => $file) {
            $this->browser->request('GET', $path);
            static::assertResponseIsSuccessful();
            $data = json_decode((string) $this->browser->getResponse()->getContent(), true, 512, JSON_THROW_ON_ERROR);
            $body = json_encode($data, self::JSON | JSON_THROW_ON_ERROR) . "\n";

            $target = dirname(__DIR__, 3) . '/frontend/e2e/fixtures/' . $file;
            if ('1' === getenv('UPDATE_FIXTURES')) {
                file_put_contents($target, $body);
            }
            static::assertFileExists($target);
            static::assertSame($body, file_get_contents($target), $file . ' is not what GET ' . $path . ' delivers');
        }
    }

    /**
     * The real answers of the sources. Self-made behind them is only the dry radar (BuiltRadar::dry), because the real
     * radar answer is a week younger than the clock.
     */
    public function testRealSources(): void
    {
        $this->boot();

        $this->compare([
            '/api/live' => 'live.json',
            '/api/events' => 'events.json',
            '/api/status' => 'status.json',
        ]);
    }

    /**
     * What the real answers do not contain: snowfall, a train seven minutes late and a fully occupied charging site.
     * Single fields of the real answers are changed (SourceResponses), the radar does not answer, so that the snowfall
     * of the weather model counts. No longer real answers; the file names say so.
     */
    public function testAlteredSources(): void
    {
        $this->boot(SourceResponses::withoutRadar([
            'https://open-meteo.test/v1/forecast' => SourceResponses::snowfall(),
            'https://singoldtakt.test/api/board' => SourceResponses::lateTrain(),
            'https://singoldstrom.test/api/charging-stations' => SourceResponses::occupiedSite(),
        ]));

        $this->compare([
            '/api/live' => 'live-altered.json',
            '/api/events' => 'events-altered.json',
        ]);
    }
}
