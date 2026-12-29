<?php

declare(strict_types=1);

namespace App\Tests\Support;

use DateTimeImmutable;
use DateTimeZone;
use Symfony\Component\HttpClient\Response\MockResponse;

/**
 * Self-made answers of Bright Sky's GET /radar (synthetic, not real data), for weather the real answer does not show
 * (a front from the west, rain that stops, gaps). The form is that of the real answer of 29.12.2026
 * (tests/Fixtures/sources/real-brightsky-radar.json): 81 × 81 cells every five minutes, "precipitation_5" as Base64 of
 * zlib-compressed 2-byte integers (little endian, 0.01 mm per 5 minutes), "source" with the run, "geometry" with the
 * four corners from the north-west as a flat list, "bbox" and "latlon_position".
 *
 * The corners are computed from the projection the DWD publishes for this grid (polar stereographic, WGS84, 1 km cells
 * in the plane), for the 81 × 81 cells around Schwabmünchen. With them the town lies at column 39.8 and row 40.2,
 * counted from the outer edge. The real corners lie half a cell further to the north-west (town at 40.3/40.7): this
 * grid was built before a real answer was there, from a "latlon_position" (39.8/40.2) that counts from the middle of
 * the first cell. The tests with the real answer use the real corners.
 */
final class BuiltRadar
{
    public const int SIZE = 81;

    /** [lon, lat]: north-west, south-west, south-east, north-east */
    public const array CORNERS = [
        [10.26402, 48.51977],
        [10.25936, 47.83836],
        [11.26903, 47.8293],
        [11.29179, 48.51049],
    ];

    /** Minutes relative to the run: half an hour of measurement, two hours of forecast */
    public const array MINUTES = [
        -30,
        -25,
        -20,
        -15,
        -10,
        -5,
        0,
        5,
        10,
        15,
        20,
        25,
        30,
        35,
        40,
        45,
        50,
        55,
        60,
        65,
        70,
        75,
        80,
        85,
        90,
        95,
        100,
        105,
        110,
        115,
        120,
    ];

    /**
     * @param string                        $run     newest measurement, UTC
     * @param callable(int, int, int): int $value   value of a cell from minute (relative to the run), column and row
     * @param list<int>                     $minutes images to build, relative to the run
     *
     * @return array{radar: list<array{timestamp: string, source: string, precipitation_5: string}>, geometry: array{type: string, coordinates: list<array{0: float, 1: float}>}, bbox: list<int>, latlon_position: array{x: float, y: float}}
     */
    public static function answer(string $run, callable $value, array $minutes = self::MINUTES): array
    {
        $start = new DateTimeImmutable($run, new DateTimeZone('UTC'));
        $radar = [];
        foreach ($minutes as $minute) {
            $time = $start->modify(sprintf('%+d minutes', $minute));
            $cells = '';
            for ($row = 0; $row < self::SIZE; ++$row) {
                for ($column = 0; $column < self::SIZE; ++$column) {
                    $cells .= pack('v', $value($minute, $column, $row));
                }
            }
            $radar[] = [
                'timestamp' => $time->format(DATE_ATOM),
                // Measured images carry their own run, forecast images the newest one
                'source' => 'RADARCOMP::RV::' . ($minute > 0 ? $start : $time)->format(DATE_ATOM),
                'precipitation_5' => base64_encode((string) gzcompress($cells)),
            ];
        }

        return [
            'radar' => $radar,
            'geometry' => ['type' => 'Polygon', 'coordinates' => self::CORNERS],
            'bbox' => [892, 564, 972, 644],
            // Counted from the middle of the first cell, as Bright Sky does: half a cell less than by the corners
            'latlon_position' => ['x' => 39.32, 'y' => 39.66],
        ];
    }

    /**
     * @param array<string, mixed> $answer
     */
    public static function response(array $answer): MockResponse
    {
        return new MockResponse(json_encode($answer, JSON_THROW_ON_ERROR));
    }

    /**
     * Nothing falls anywhere.
     *
     * @return array{radar: list<array{timestamp: string, source: string, precipitation_5: string}>, geometry: array{type: string, coordinates: list<array{0: float, 1: float}>}, bbox: list<int>, latlon_position: array{x: float, y: float}}
     */
    public static function dry(string $run): array
    {
        return self::answer($run, static fn(): int => 0);
    }

    /**
     * Front from the west: a band from north to south whose eastern edge moves one cell (about 0.9 km) east every
     * five minutes. At the run the edge stands at column $edge; the town centre is at column 39.8. Behind the edge it
     * falls with 3 mm per hour (25), two cells further west with 6 (50), ten cells further west with 12 (100).
     *
     * @return array{radar: list<array{timestamp: string, source: string, precipitation_5: string}>, geometry: array{type: string, coordinates: list<array{0: float, 1: float}>}, bbox: list<int>, latlon_position: array{x: float, y: float}}
     */
    public static function frontFromWest(string $run, int $edge = 36, array $minutes = self::MINUTES): array
    {
        return self::answer(
            $run,
            static function (int $minute, int $column) use ($edge): int {
                $behind = $edge + intdiv($minute, 5) - $column;

                return match (true) {
                    $behind <= 0 => 0,
                    $behind <= 2 => 25,
                    $behind <= 10 => 50,
                    default => 100,
                };
            },
            $minutes,
        );
    }

    /**
     * It rains over the whole area with 2.4 mm per hour (20) and stops everywhere $minutes after the run.
     *
     * @return array{radar: list<array{timestamp: string, source: string, precipitation_5: string}>, geometry: array{type: string, coordinates: list<array{0: float, 1: float}>}, bbox: list<int>, latlon_position: array{x: float, y: float}}
     */
    public static function rainEnding(string $run, int $minutes = 20): array
    {
        return self::answer($run, static fn(int $minute): int => $minute < $minutes ? 20 : 0);
    }

    /**
     * The front from the west, but images are missing (five minutes before the run, 10 and 15 minutes after it) and the
     * one 20 minutes after the run cannot be read.
     *
     * @return array{radar: list<array{timestamp: string, source: string, precipitation_5: string}>, geometry: array{type: string, coordinates: list<array{0: float, 1: float}>}, bbox: list<int>, latlon_position: array{x: float, y: float}}
     */
    public static function withGaps(string $run): array
    {
        $kept = array_values(array_filter(
            self::MINUTES,
            static fn(int $minute): bool => !in_array($minute, [-5, 10, 15], true),
        ));
        $answer = self::frontFromWest($run, 36, $kept);
        foreach ($answer['radar'] as $index => $image) {
            if (str_starts_with($image['timestamp'], substr(self::time($run, 20), 0, 16))) {
                $answer['radar'][$index]['precipitation_5'] = 'no radar image';
            }
        }

        return $answer;
    }

    /**
     * Every cell different in every image: compresses badly, for the size limit of GET /api/radar.
     *
     * @return array{radar: list<array{timestamp: string, source: string, precipitation_5: string}>, geometry: array{type: string, coordinates: list<array{0: float, 1: float}>}, bbox: list<int>, latlon_position: array{x: float, y: float}}
     */
    public static function noise(string $run): array
    {
        return self::answer(
            $run,
            static fn(int $minute, int $column, int $row): int => crc32($minute . ':' . $column . ':' . $row) % 601,
        );
    }

    public static function time(string $run, int $minutes): string
    {
        return new DateTimeImmutable($run, new DateTimeZone('UTC'))
            ->modify(sprintf('%+d minutes', $minutes))
            ->format(DATE_ATOM);
    }
}
