<?php

declare(strict_types=1);

namespace App\Tests\Functional\Live;

use App\Entity\FetchLog;
use App\Tests\Support\BuiltRadar;
use App\Tests\Support\SourceResponses;
use Symfony\Component\HttpClient\Response\MockResponse;

/**
 * The radar through cron, /api/live and /api/radar. Radar answers are self-made (BuiltRadar); the clock stands at
 * 17:17 UTC, two minutes after the newest radar run.
 */
final class RadarTest extends LiveTestCase
{
    private const string WEATHER = 'https://open-meteo.test/v1/forecast';

    /** The real weather (fog, −0.6 °C), changed by the test to 4 °C, overcast and dry */
    private static function mild(): MockResponse
    {
        return SourceResponses::altered('real-open-meteo-current.json', static function (array $data): array {
            $data['current']['temperature_2m'] = 4.0;
            $data['current']['weather_code'] = 3;
            $data['current']['precipitation'] = 0.0;
            $data['current']['snowfall'] = 0.0;

            return $data;
        });
    }

    /**
     * @param array<string, mixed> $radar
     */
    private function bootWith(array $radar, ?MockResponse $weather = null): void
    {
        $this->boot(new SourceResponses([
            SourceResponses::RADAR => BuiltRadar::response($radar),
            ...(null === $weather ? [] : [self::WEATHER => $weather]),
        ]));
        $this->cron('live');
    }

    public function testDryRadarGivesASmallBlockInLive(): void
    {
        $this->boot();
        $this->cron('live');
        $rain = $this->json('/api/live')['rain'];

        static::assertSame(
            [
                'updatedAt' => '2026-12-22T17:15:00+00:00',
                'stale' => false,
                'source' => 'Deutscher Wetterdienst (Radar), über Bright Sky',
                'state' => 'dry',
                // The real weather: −0.6 °C, so anything that fell would be snow
                'kind' => 'snow',
                'startsAt' => null,
                'endsAt' => null,
                'mmH' => 0.0,
                'peakMmH' => null,
                'text' => 'Laut Radar kein Niederschlag in der nächsten Stunde.',
            ],
            $rain,
        );
    }

    public function testFrontFromTheWestIsAnnounced(): void
    {
        $this->bootWith(BuiltRadar::frontFromWest(SourceResponses::RADAR_RUN, 35), self::mild());
        $live = $this->json('/api/live');

        static::assertSame('coming', $live['rain']['state']);
        static::assertSame('rain', $live['rain']['kind']);
        static::assertSame('2026-12-22T17:35:00+00:00', $live['rain']['startsAt']);
        static::assertNull($live['rain']['endsAt']);
        static::assertSame(0.0, $live['rain']['mmH']);
        static::assertSame(12.0, $live['rain']['peakMmH']);
        static::assertSame('Regen in etwa 20 Minuten.', $live['rain']['text']);
        static::assertSame(4, $live['headline']['rule']);
        static::assertSame('Regen in etwa 20 Minuten.', $live['headline']['text']);
        // It does not fall yet: the value still names the clouds
        static::assertSame('Bedeckt, Wind 0 km/h', $live['values'][3]['detail']);
    }

    /** Trap 5: with the real weather of −0.6 °C the same front is snow */
    public function testTheSameFrontIsSnowWhenItIsFreezing(): void
    {
        $this->bootWith(BuiltRadar::frontFromWest(SourceResponses::RADAR_RUN, 35));
        $live = $this->json('/api/live');

        static::assertSame('snow', $live['rain']['kind']);
        static::assertSame('Schnee in etwa 20 Minuten.', $live['headline']['text']);
    }

    public function testTheClockMovesTheFrontOverTheTown(): void
    {
        // Edge at column 37: the cells around the town are wet from 17:25 on
        $this->bootWith(BuiltRadar::frontFromWest(SourceResponses::RADAR_RUN, 37), self::mild());
        static::assertSame('Regen in etwa 10 Minuten.', $this->json('/api/live')['headline']['text']);

        // 17:23: the next cron has not run, the stored images still tell what is now
        $this->clock->modify('+6 minutes');
        static::assertSame('Regen in etwa 5 Minuten.', $this->json('/api/live')['headline']['text']);

        // 17:27: the forecast image of 17:25 stands for now
        $this->clock->modify('+4 minutes');
        $live = $this->json('/api/live');
        static::assertSame('falling', $live['rain']['state']);
        static::assertSame(1.0, $live['rain']['mmH']);
        static::assertSame('Es regnet in Schwabmünchen, laut Radar auch noch um 20:15 Uhr.', $live['rain']['text']);
        static::assertSame('Leichter Regen, Wind 0 km/h', $live['values'][3]['detail']);
        static::assertFalse($live['rain']['stale']);
    }

    public function testRainThatStopsAndTheRadarDecidingOverOpenMeteo(): void
    {
        // Open-Meteo: overcast and dry. Radar: 2.4 mm per hour until 17:35
        $this->bootWith(BuiltRadar::rainEnding(SourceResponses::RADAR_RUN), self::mild());
        $live = $this->json('/api/live');

        static::assertSame('falling', $live['rain']['state']);
        static::assertSame('2026-12-22T17:35:00+00:00', $live['rain']['endsAt']);
        static::assertSame(2.4, $live['rain']['mmH']);
        static::assertSame('Es regnet in Schwabmünchen, laut Radar bis etwa 18:35 Uhr.', $live['rain']['text']);
        static::assertSame('Leichter Regen, Wind 0 km/h', $live['values'][3]['detail']);
        // The weather block stays what Open-Meteo said; the page takes rain from the block "rain"
        static::assertSame(0.0, $live['weather']['precipitation']);
        static::assertSame(3, $live['weather']['weatherCode']);
    }

    public function testADryRadarOverrulesSnowfallOfTheWeatherModel(): void
    {
        $this->boot(new SourceResponses([self::WEATHER => SourceResponses::snowfall()]));
        $this->cron('live');
        $live = $this->json('/api/live');

        static::assertSame('dry', $live['rain']['state']);
        static::assertSame(7, $live['headline']['rule'], 'No "Es schneit" while the radar shows nothing');
        static::assertSame('Bedeckt, Wind 0 km/h', $live['values'][3]['detail']);
    }

    /** Fallback: the radar fails, everything else goes on as before the radar */
    public function testWithoutRadarOpenMeteoDecidesAndTheWatchdogStaysQuiet(): void
    {
        $this->boot(SourceResponses::withoutRadar([self::WEATHER => SourceResponses::snowfall()]));
        $this->browser->request('GET', '/api/internal/cron/live?token=test-cron-token');
        $cron = json_decode((string) $this->browser->getResponse()->getContent(), true);
        static::assertIsArray($cron);
        static::assertSame(
            [
                'trains' => 'ok',
                'solar' => 'ok',
                'charging' => 'ok',
                'weather' => 'ok',
                'radar' => 'error: https://brightsky.test/radar: HTTP 503',
                'warnings' => 'ok',
            ],
            $cron['sources'],
        );

        $live = $this->json('/api/live');
        static::assertSame(
            [
                'updatedAt' => null,
                'stale' => true,
                'source' => 'Deutscher Wetterdienst (Radar), über Bright Sky',
                'state' => null,
                'kind' => null,
                'startsAt' => null,
                'endsAt' => null,
                'mmH' => null,
                'peakMmH' => null,
                'text' => null,
            ],
            $live['rain'],
        );
        static::assertSame('Es schneit in Schwabmünchen.', $live['headline']['text']);
        static::assertSame('Schneefall, Wind 0 km/h', $live['values'][3]['detail']);
        static::assertFalse($live['weather']['stale']);
        static::assertTrue($live['weather']['snowing']);

        // Not a required source: /api/status stays 200, the watchdog does not ring
        $status = $this->json('/api/status');
        static::assertTrue($status['ok']);
        static::assertFalse($status['sources']['radar']['required']);
        static::assertTrue($status['sources']['radar']['stale']);
        static::assertSame(20, $status['sources']['radar']['staleAfterMinutes']);
        static::assertSame(
            'https://brightsky.test/radar: HTTP 503',
            $status['sources']['radar']['lastError']['message'],
        );

        $radar = $this->json('/api/radar');
        static::assertTrue($radar['stale']);
        static::assertSame([], $radar['frames']);
        static::assertNull($radar['town']);
    }

    public function testAnAnswerThatCannotBeReadIsLoggedAndTheOldImagesStay(): void
    {
        $this->boot(new SourceResponses([
            SourceResponses::RADAR => BuiltRadar::response(BuiltRadar::frontFromWest(SourceResponses::RADAR_RUN, 35)),
            self::WEATHER => self::mild(),
        ]));
        // Two cron calls in one test: without this the kernel would boot anew and forget the mocked sources
        $this->browser->disableReboot();
        $this->cron('live');

        // Five minutes later Bright Sky answers with a grid the corners do not explain
        $broken = BuiltRadar::dry('2026-12-22T17:20:00+00:00');
        $broken['latlon_position'] = ['x' => 12.0, 'y' => 40.2];
        $this->responses->overrides[SourceResponses::RADAR] = BuiltRadar::response($broken);
        $this->clock->modify('+5 minutes');
        $this->cron('live');

        $log = $this
            ->entityManager()
            ->getRepository(FetchLog::class)
            ->findOneBy(['source' => 'radar'], ['id' => 'DESC']);
        static::assertInstanceOf(FetchLog::class, $log);
        static::assertFalse($log->isOk());
        static::assertStringContainsString('latlon_position', (string) $log->error);
        static::assertSame(
            [SourceResponses::RADAR, SourceResponses::RADAR],
            array_values(array_filter(
                $this->responses->requested,
                static fn(string $url): bool => SourceResponses::RADAR === $url,
            )),
            'Both fetches went to the mocked source',
        );
        // The images of 17:15 are seven minutes old and still fresh
        static::assertSame('Regen in etwa 15 Minuten.', $this->json('/api/live')['rain']['text']);
    }

    public function testTheRadarGetsStaleAfterTwentyMinutes(): void
    {
        $this->bootWith(BuiltRadar::rainEnding(SourceResponses::RADAR_RUN, 60), self::mild());
        static::assertSame('falling', $this->json('/api/live')['rain']['state']);

        // 17:36 without a new fetch: the run of 17:15 is 21 minutes old
        $this->clock->modify('+19 minutes');
        $live = $this->json('/api/live');
        static::assertTrue($live['rain']['stale']);
        static::assertNull($live['rain']['state']);
        static::assertNull($live['rain']['text']);
        static::assertSame('2026-12-22T17:15:00+00:00', $live['rain']['updatedAt']);
        // Open-Meteo again: overcast, dry
        static::assertSame('Bedeckt, Wind 0 km/h', $live['values'][3]['detail']);

        $radar = $this->json('/api/radar');
        static::assertTrue($radar['stale']);
        static::assertSame([], $radar['frames']);
        static::assertSame('2026-12-22T17:15:00+00:00', $radar['updatedAt']);
    }

    public function testRadarEndpointDeliversLevelsTimesAndCorners(): void
    {
        $this->bootWith(BuiltRadar::frontFromWest(SourceResponses::RADAR_RUN, 35));
        $radar = $this->json('/api/radar');

        static::assertFalse($radar['stale']);
        static::assertSame('2026-12-22T17:15:00+00:00', $radar['updatedAt']);
        static::assertSame('2026-12-22T17:15:00+00:00', $radar['run']);
        static::assertSame('Deutscher Wetterdienst (Radar), über Bright Sky', $radar['source']);
        static::assertSame([0.25, 1.0, 2.5, 5.0, 10.0, 25.0, 50.0], $radar['levelsMmH']);
        static::assertSame([81, 81, 5], [$radar['width'], $radar['height'], $radar['stepMinutes']]);
        static::assertSame(BuiltRadar::CORNERS, $radar['corners']);
        static::assertSame(['x' => 39.82, 'y' => 40.16], $radar['town']);

        static::assertCount(31, $radar['frames']);
        static::assertSame(
            ['time' => '2026-12-22T16:45:00+00:00', 'forecast' => false],
            array_diff_key($radar['frames'][0], ['levels' => true]),
        );
        static::assertFalse($radar['frames'][6]['forecast']);
        static::assertSame('2026-12-22T17:20:00+00:00', $radar['frames'][7]['time']);
        static::assertTrue($radar['frames'][7]['forecast']);

        // One byte per cell, row by row from the north-west: at the run the columns 0 to 34 are wet
        $levels = base64_decode($radar['frames'][6]['levels'], true);
        static::assertIsString($levels);
        static::assertSame(81 * 81, strlen($levels));
        $row = array_map(ord(...), str_split(substr($levels, 40 * 81, 81)));
        static::assertSame([5, 5, 4, 4, 3, 3, 0, 0], [
            $row[0],
            $row[24],
            $row[25],
            $row[32],
            $row[33],
            $row[34],
            $row[35],
            $row[80],
        ]);

        $response = $this->browser->getResponse();
        static::assertSame('application/json', $response->headers->get('Content-Type'));
        static::assertStringContainsString('public', (string) $response->headers->get('Cache-Control'));
        static::assertStringContainsString('max-age=60', (string) $response->headers->get('Cache-Control'));
        static::assertLessThan(60_000, strlen((string) gzencode((string) $response->getContent())));
        $etag = (string) $response->getEtag();
        static::assertNotSame('', $etag);
        $this->browser->request('GET', '/api/radar', server: ['HTTP_IF_NONE_MATCH' => $etag]);
        static::assertResponseStatusCodeSame(304);
    }

    public function testRadarEndpointBeforeAnyFetch(): void
    {
        $this->boot();
        $radar = $this->json('/api/radar');

        static::assertTrue($radar['stale']);
        static::assertNull($radar['updatedAt']);
        static::assertNull($radar['run']);
        static::assertSame([], $radar['frames']);
        static::assertSame([0, 0], [$radar['width'], $radar['height']]);
    }

    public function testATooLargeAnswerSendsOnlyEverySecondImage(): void
    {
        // Every cell different in every image: all 31 images would be more than 60 kB after gzip
        $this->bootWith(BuiltRadar::noise(SourceResponses::RADAR_RUN));
        $radar = $this->json('/api/radar');

        static::assertSame(10, $radar['stepMinutes']);
        static::assertCount(15, $radar['frames']);
        static::assertSame(
            ['16:50', '17:00', '17:10', '17:20'],
            array_map(
                static fn(array $frame): string => substr($frame['time'], 11, 5),
                array_slice($radar['frames'], 0, 4),
            ),
        );
        static::assertLessThan(60_000, strlen((string) gzencode((string) $this->browser->getResponse()->getContent())));
    }

    public function testOnlyTheLastAnswerIsKept(): void
    {
        $this->bootWith(BuiltRadar::frontFromWest(SourceResponses::RADAR_RUN, 35));
        $connection = $this->entityManager()->getConnection();

        static::assertSame(1, (int) $connection->fetchOne("SELECT COUNT(*) FROM live_snapshot WHERE source = 'radar'"));
        static::assertSame(
            0,
            (int) $connection->fetchOne("SELECT COUNT(*) FROM live_metric WHERE metric LIKE 'radar%'"),
        );
        // 31 images of 6561 cells each: stored compressed, a few kilobytes
        $size = (int) $connection->fetchOne("SELECT LENGTH(payload) FROM live_snapshot WHERE source = 'radar'");
        static::assertLessThan(20_000, $size);
    }
}
