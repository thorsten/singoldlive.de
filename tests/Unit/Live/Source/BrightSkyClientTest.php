<?php

declare(strict_types=1);

namespace App\Tests\Unit\Live\Source;

use App\Live\Radar\RadarGrid;
use App\Live\Source\BrightSkyClient;
use App\Live\Source\JsonFetcher;
use App\Live\Source\SourceException;
use App\Tests\Support\BuiltRadar;
use App\Tests\Support\SourceResponses;
use DateTimeImmutable;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/**
 * The radar of Bright Sky and its traps (data/raw/regen/AUFTRAG.md). The answers are self-made (BuiltRadar), except
 * in the tests that name the real answer of 29.12.2026 (tests/Fixtures/sources/real-brightsky-radar.json).
 */
final class BrightSkyClientTest extends TestCase
{
    private const string RUN = '2026-12-22T17:15:00+00:00';

    private function client(SourceResponses $responses = new SourceResponses()): BrightSkyClient
    {
        return new BrightSkyClient(
            new JsonFetcher($responses->client(), 'Singoldlive-Test (+https://singoldlive.test)', 5.0),
            'https://brightsky.test',
            48.1785,
            10.7625,
            40_000,
        );
    }

    /** Trap 1: without "date" the answer reaches only one hour ahead */
    public function testAsksFromHalfAnHourAgoToTwoHoursAhead(): void
    {
        $responses = new SourceResponses();
        $now = new DateTimeImmutable('2026-12-23T04:52:30+00:00');

        static::assertSame(
            [
                'lat' => '48.1785',
                'lon' => '10.7625',
                'distance' => '40000',
                // 04:22:30 rounded down to five minutes
                'date' => '2026-12-23T04:20:00+00:00',
                'last_date' => '2026-12-23T06:52:30+00:00',
            ],
            $this->client()->query($now),
        );

        $this->client($responses)->radar($now);
        $sent = [];
        parse_str((string) parse_url($responses->urls[0], PHP_URL_QUERY), $sent);
        static::assertSame('2026-12-23T04:20:00+00:00', $sent['date']);
        static::assertSame('2026-12-23T06:52:30+00:00', $sent['last_date']);
        static::assertSame('40000', $sent['distance']);
    }

    /** The query is in UTC whatever the zone of the clock */
    public function testAsksInUtc(): void
    {
        $query = $this->client()->query(new DateTimeImmutable('2026-12-23T05:59:59+01:00'));

        static::assertSame('2026-12-23T04:25:00+00:00', $query['date']);
        static::assertSame('2026-12-23T06:59:59+00:00', $query['last_date']);
    }

    /** Trap 2: measurement and forecast stand in one list; images after the newest run are forecast */
    public function testImagesAfterTheNewestRunAreForecast(): void
    {
        $radar = $this->client()->read(BuiltRadar::frontFromWest(self::RUN));

        static::assertSame(self::RUN, $radar->run->format(DATE_ATOM));
        static::assertCount(31, $radar->frames);
        static::assertSame('2026-12-22T16:45:00+00:00', $radar->frames[0]->time->format(DATE_ATOM));
        static::assertSame('2026-12-22T19:15:00+00:00', $radar->frames[30]->time->format(DATE_ATOM));
        $forecast = array_map(static fn($frame): bool => $frame->forecast, $radar->frames);
        // Seven measured images up to the run at 17:15, then 24 of the forecast
        static::assertSame([...array_fill(0, 7, false), ...array_fill(0, 24, true)], $forecast);
    }

    /** The run is the newest one named, also when the list is not in order */
    public function testTheNewestRunCountsInAnyOrder(): void
    {
        $answer = BuiltRadar::frontFromWest(self::RUN);
        $answer['radar'] = array_reverse($answer['radar']);
        $radar = $this->client()->read($answer);

        static::assertSame(self::RUN, $radar->run->format(DATE_ATOM));
        static::assertSame('2026-12-22T16:45:00+00:00', $radar->frames[0]->time->format(DATE_ATOM));
        static::assertFalse($radar->frames[6]->forecast);
        static::assertTrue($radar->frames[7]->forecast);
    }

    /** Trap 3: values are 0.01 mm per 5 minutes; times 0.12 gives mm per hour */
    public function testValuesBecomeMillimetresPerHour(): void
    {
        // Everywhere 100, that is 1 mm in five minutes or 12 mm per hour
        $radar = $this->client()->read(BuiltRadar::answer(self::RUN, static fn(): int => 100, [0]));
        static::assertSame(12.0, $radar->frames[0]->townMmH);
        static::assertSame(12.0, $radar->frames[0]->maxMmH);
        // 12 mm per hour is level 5 (10 to 25)
        static::assertSame(str_repeat(chr(5), 81 * 81), $radar->frames[0]->bytes());

        // 2 is 0.24 mm per hour: below the first level; 3 is 0.36: level 1
        $weak = $this->client()->read(BuiltRadar::answer(
            self::RUN,
            static fn(int $_minute, int $column): int => 0 === $column ? 3 : 2,
            [0],
        ));
        static::assertSame(0.24, $weak->frames[0]->townMmH);
        static::assertSame(0.36, $weak->frames[0]->maxMmH);
        static::assertSame(chr(1) . str_repeat(chr(0), 80), substr($weak->frames[0]->bytes(), 0, 81));
    }

    /** The front: levels per cell, row by row from the north-west, and the mean of 3 × 3 cells around the town */
    public function testLevelsAndTheMeanAroundTheTown(): void
    {
        // Edge at column 35 at the run: columns 0 to 34 are wet
        $radar = $this->client()->read(BuiltRadar::frontFromWest(self::RUN, 35));
        $now = $radar->frames[6];
        $row = substr($now->bytes(), 40 * 81, 81);
        // 12 mm/h (level 5) far behind the edge, 6 (level 4), 3 (level 3) right behind it, dry from column 35 on
        static::assertSame(5, ord($row[0]));
        static::assertSame(4, ord($row[32]));
        static::assertSame(3, ord($row[34]));
        static::assertSame(0, ord($row[35]));
        static::assertSame(0.0, $now->townMmH);
        static::assertSame(12.0, $now->maxMmH);

        // 20 minutes later the edge is at column 39: of the columns 38 to 40 around the town only 38 is wet with
        // 3 mm/h, the mean is 1 mm/h
        static::assertSame(1.0, $radar->frames[10]->townMmH);
        static::assertSame(2.0, $radar->frames[11]->townMmH);
    }

    /** Trap 4: the grid is polar stereographic; the place comes from the four corners */
    public function testTheTownLiesWhereTheAnswerSaysItDoes(): void
    {
        $radar = $this->client()->read(BuiltRadar::dry(self::RUN));

        static::assertSame(81, $radar->width);
        static::assertSame(81, $radar->height);
        static::assertSame(BuiltRadar::CORNERS, $radar->corners);
        // "latlon_position" of the real answer: column 39.8, row 40.2. Bilinear in longitude and latitude instead of
        // in the plane of the projection would give row 40.0
        static::assertSame(39.8, round($radar->townX, 1));
        static::assertSame(40.2, round($radar->townY, 1));
    }

    /** The real answer of 29.12.2026, 13:44 UTC, unchanged: light rain west of the town, none in it */
    public function testReadsTheRealAnswer(): void
    {
        $answer = SourceResponses::decoded(SourceResponses::RADAR_REAL);
        $radar = $this->client()->read($answer);

        static::assertSame('2026-12-29T13:40:00+00:00', $radar->run->format(DATE_ATOM));
        static::assertSame([81, 81], [$radar->width, $radar->height]);
        // "geometry.coordinates" is a flat list of four corners, not a GeoJSON ring
        static::assertSame($answer['geometry']['coordinates'], $radar->corners);
        static::assertSame(40.32, $radar->townX);
        static::assertSame(40.66, $radar->townY);

        // Seven measured images from 13:10 to 13:40, then two hours of forecast
        static::assertCount(31, $radar->frames);
        static::assertSame('2026-12-29T13:10:00+00:00', $radar->frames[0]->time->format(DATE_ATOM));
        static::assertSame('2026-12-29T15:40:00+00:00', $radar->frames[30]->time->format(DATE_ATOM));
        static::assertFalse($radar->frames[6]->forecast);
        static::assertTrue($radar->frames[7]->forecast);
        static::assertSame(0.0, $radar->frames[6]->townMmH);
        static::assertSame(2.76, $radar->frames[4]->maxMmH);
        // 14:50: the forecast sees 0.01 mm in five minutes over the town
        static::assertSame(0.12, $radar->frames[20]->townMmH);
    }

    /** Bright Sky counts "latlon_position" from the middle of the first cell, the corners span the outer edges */
    public function testThePlaceInTheRealAnswerIsHalfACellLessThanByTheCorners(): void
    {
        $answer = SourceResponses::decoded(SourceResponses::RADAR_REAL);
        $town = RadarGrid::position($answer['geometry']['coordinates'], 81, 81, 10.7625, 48.1785);

        static::assertSame(['x' => 39.816, 'y' => 40.167], $answer['latlon_position']);
        static::assertEqualsWithDelta(39.816, $town['x'] - 0.5, 0.005);
        static::assertEqualsWithDelta(40.167, $town['y'] - 0.5, 0.005);

        // 0.4 cells off is still the same place, 0.6 cells is not (without the half cell 0.6 to the east passed)
        $answer['latlon_position']['x'] = 39.816 + 0.4;
        static::assertSame(40.32, $this->client()->read($answer)->townX);
        $answer['latlon_position']['x'] = 39.816 + 0.6;
        try {
            $this->client()->read($answer);
            static::fail('The grid was accepted');
        } catch (SourceException $exception) {
            static::assertStringContainsString(
                'the town lies at 39.8/40.2 by the corners, but at 40.4/40.2',
                $exception->getMessage(),
            );
        }
    }

    /** Trap 4: a cell is about 0.935 km wide, not 1 km, and the grid is slightly turned */
    public function testACellIsNarrowerThanAKilometreAndTheGridIsTurned(): void
    {
        $town = RadarGrid::position(BuiltRadar::CORNERS, 81, 81, 10.7625, 48.1785);
        // 0.1 degrees east are 7.42 km here: 7.95 cells, not 7.42
        $east = RadarGrid::position(BuiltRadar::CORNERS, 81, 81, 10.8625, 48.1785);
        static::assertEqualsWithDelta(7.95, $east['x'] - $town['x'], 0.01);
        static::assertEqualsWithDelta(0.935, 7.423 / ($east['x'] - $town['x']), 0.003);
        // 0.1 degrees north are 11.06 km: 11.88 rows up, and a little to the west because the grid is turned
        $north = RadarGrid::position(BuiltRadar::CORNERS, 81, 81, 10.7625, 48.2785);
        static::assertEqualsWithDelta(-11.88, $north['y'] - $town['y'], 0.01);
        static::assertEqualsWithDelta(-0.16, $north['x'] - $town['x'], 0.01);
        // The corners themselves
        $southEast = RadarGrid::position(BuiltRadar::CORNERS, 81, 81, 11.26903, 47.8293);
        static::assertEqualsWithDelta(81.0, $southEast['x'], 0.001);
        static::assertEqualsWithDelta(81.0, $southEast['y'], 0.001);
    }

    /** Trap 4: if the corners lead somewhere else than the answer says, nothing is drawn from it */
    public function testRejectsAGridItDoesNotUnderstand(): void
    {
        $answer = BuiltRadar::dry(self::RUN);
        $answer['latlon_position'] = ['x' => 41.0, 'y' => 39.7];

        try {
            $this->client()->read($answer);
            static::fail('The grid was accepted');
        } catch (SourceException $exception) {
            static::assertStringContainsString(
                'the town lies at 39.3/39.7 by the corners, but at 41.0/39.7',
                $exception->getMessage(),
            );
        }
    }

    public function testReadsTheCornersAsGeoJsonRingAndTheSizeWithoutBbox(): void
    {
        $answer = BuiltRadar::dry(self::RUN);
        $answer['geometry']['coordinates'] = [[...BuiltRadar::CORNERS, BuiltRadar::CORNERS[0]]];
        unset($answer['bbox'], $answer['latlon_position']);
        $radar = $this->client()->read($answer);

        static::assertSame(BuiltRadar::CORNERS, $radar->corners);
        static::assertSame([81, 81], [$radar->width, $radar->height]);
        static::assertSame(39.82, $radar->townX);
    }

    /** Gaps: missing images are simply not there, an image that cannot be read is left out */
    public function testImagesThatAreMissingOrBrokenAreGaps(): void
    {
        $radar = $this->client()->read(BuiltRadar::withGaps(self::RUN));
        $times = array_map(static fn($frame): string => $frame->time->format('H:i'), $radar->frames);

        // 31 images minus three missing (17:10, 17:25, 17:30) and one broken (17:35)
        static::assertCount(27, $times);
        static::assertSame(['17:05', '17:15', '17:20', '17:40'], array_slice($times, 4, 4));
        static::assertSame(self::RUN, $radar->run->format(DATE_ATOM));
    }

    public function testAnImageOfAnotherSizeIsAGap(): void
    {
        $answer = BuiltRadar::dry(self::RUN);
        $answer['radar'][3]['precipitation_5'] = base64_encode((string) gzcompress(str_repeat("\0\0", 80 * 80)));

        static::assertCount(30, $this->client()->read($answer)->frames);
    }

    /**
     * @param callable(array<array-key, mixed>): array<array-key, mixed> $break
     */
    #[DataProvider('brokenAnswers')]
    public function testRejectsAnswersItCannotRead(callable $break, string $message): void
    {
        try {
            $this->client()->read($break(BuiltRadar::dry(self::RUN)));
            static::fail('The answer was accepted');
        } catch (SourceException $exception) {
            static::assertStringContainsString($message, $exception->getMessage());
        }
    }

    /**
     * @return iterable<string, array{callable(array<array-key, mixed>): array<array-key, mixed>, string}>
     */
    public static function brokenAnswers(): iterable
    {
        yield 'no images' => [
            static fn(array $answer): array => ['radar' => []] + $answer,
            'no readable radar image',
        ];
        yield 'no list of images' => [
            static fn(array $answer): array => ['radar' => 'x'] + $answer,
            'Field "radar" is missing',
        ];
        yield 'only broken images' => [
            static fn(array $answer): array => [
                'radar' => [
                    ['timestamp' => self::RUN, 'source' => 'RADARCOMP::RV::' . self::RUN, 'precipitation_5' => '%%'],
                    ['timestamp' => self::RUN, 'source' => 'RADARCOMP::RV::' . self::RUN, 'precipitation_5' => 'AAAA'],
                    ['timestamp' => self::RUN, 'source' => 'RADARCOMP::RV::soon', 'precipitation_5' => 'AAAA'],
                    ['timestamp' => self::RUN],
                    'x',
                ],
            ] + $answer,
            'no readable radar image',
        ];
        yield 'no geometry' => [
            static fn(array $answer): array => array_diff_key($answer, ['geometry' => true]),
            'does not name four corners',
        ];
        yield 'corners not from the north-west' => [
            static fn(array $answer): array => [
                'geometry' => ['coordinates' => array_reverse(BuiltRadar::CORNERS)],
            ] + $answer,
            'does not name four corners',
        ];
        yield 'a corner without numbers' => [
            static fn(array $answer): array => [
                'geometry' => ['coordinates' => [['a', 'b'], ...array_slice(BuiltRadar::CORNERS, 1)]],
            ] + $answer,
            'does not name four corners',
        ];
        yield 'neither bbox nor a square' => [
            static fn(array $answer): array => [
                'bbox' => [0, 0, 1],
                'radar' => [[
                    'timestamp' => self::RUN,
                    'source' => 'RADARCOMP::RV::' . self::RUN,
                    'precipitation_5' => base64_encode((string) gzcompress(str_repeat("\0\0", 6))),
                ]],
            ] + $answer,
            'size of the radar grid is unknown',
        ];
    }

    public function testAFailingSourceIsASourceException(): void
    {
        $this->expectException(SourceException::class);
        $this->client(SourceResponses::withoutRadar())->radar(new DateTimeImmutable(self::RUN));
    }
}
