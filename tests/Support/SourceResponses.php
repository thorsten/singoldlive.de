<?php

declare(strict_types=1);

namespace App\Tests\Support;

use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;

/**
 * Mocked sources: answers from tests/Fixtures/sources by URL path. Overrides replace single answers (body or status).
 * The radar is by default a self-made dry one (BuiltRadar), fresh at the clock of the tests; the real answer
 * (RADAR_REAL) is a week younger than that clock. The weather warnings are by default the real answer for the town,
 * which has no warning.
 */
final class SourceResponses
{
    public const array FILES = [
        'https://singoldtakt.test/api/board' => 'real-singoldtakt-board.json',
        'https://singoldtakt.test/api/meta' => 'real-singoldtakt-meta.json',
        'https://singoldstrom.test/api/now' => 'real-singoldstrom-now.json',
        'https://singoldstrom.test/api/charging-stations' => 'real-singoldstrom-charging-stations.json',
        'https://singoldstrom.test/api/plants' => 'real-singoldstrom-plants.json',
        'https://open-meteo.test/v1/forecast' => 'real-open-meteo-current.json',
        // No warning for the town, as on 29.12.2026 at 13:44 UTC
        BuiltWarnings::URL => self::WARNINGS_TOWN,
    ];

    public const string WARNINGS_TOWN = 'real-dwd-warnings-town.json';
    /** The first four of the 40 warnings from Bavaria of 29.12.2026, 13:44 UTC: frost from 23:00 UTC on */
    public const string WARNINGS_BAVARIA = 'real-dwd-warnings-bavaria.json';
    public const string RADAR_REAL = 'real-brightsky-radar.json';

    public const string RADAR = 'https://brightsky.test/radar';
    /** Newest radar run by default: two minutes before the clock of LiveTestCase */
    public const string RADAR_RUN = '2026-12-22T17:15:00+00:00';

    /** @var list<string> */
    public array $requested = [];

    /** @var list<string> */
    public array $urls = [];

    /** @var array<string, array<array-key, mixed>> request options by full URL (timeout, headers) */
    public array $options = [];

    /**
     * @param array<string, MockResponse> $overrides by URL without query
     */
    public function __construct(
        public array $overrides = [],
    ) {}

    public static function fixture(string $file): string
    {
        return (string) file_get_contents(__DIR__ . '/../Fixtures/sources/' . $file);
    }

    /**
     * A real answer with fields changed by the test, for cases the real answers do not contain (snowfall, a late
     * train, a fully occupied site). The result is no longer a real answer; the test names what it changed.
     *
     * @param callable(array<array-key, mixed>): array<array-key, mixed> $change
     */
    public static function altered(string $file, callable $change): MockResponse
    {
        $data = json_decode(self::fixture($file), true, 512, JSON_THROW_ON_ERROR);
        assert(is_array($data), 'The fixture is a JSON object');

        return new MockResponse(json_encode($change($data), JSON_THROW_ON_ERROR));
    }

    /**
     * @return array<array-key, mixed>
     */
    public static function decoded(string $file): array
    {
        $data = json_decode(self::fixture($file), true, 512, JSON_THROW_ON_ERROR);
        assert(is_array($data), 'The fixture is a JSON object');

        return $data;
    }

    /**
     * The real warnings from Bavaria cut to one municipality, as an answer for the town would look: one frost warning
     * of type "Update" that begins at 23:00 UTC. No longer a real answer: the municipality is not Schwabmünchen.
     */
    public static function frostForOneMunicipality(): MockResponse
    {
        return self::altered(self::WARNINGS_BAVARIA, static function (array $data): array {
            $data['features'] = [$data['features'][1]];

            return $data;
        });
    }

    /** The real weather with snowfall as Open-Meteo reports it: WMO code 73, snowfall in cm, snow depth in m */
    public static function snowfall(): MockResponse
    {
        return self::altered('real-open-meteo-current.json', static function (array $data): array {
            $data['current']['weather_code'] = 73;
            $data['current']['precipitation'] = 0.3;
            $data['current']['snowfall'] = 0.21;
            $data['current']['snow_depth'] = 0.04;

            return $data;
        });
    }

    /**
     * The real weather with a block "hourly" as Open-Meteo sends it with `hourly=…&forecast_days=2`: one list per
     * field, 48 hours from 22.12.2026, 00:00 UTC. Self-made, no forecast of Open-Meteo: the real answer of 22.12.2026
     * was fetched without this block. Hour n has -n/10 °C, code 3, n % clouds, 0.1 mm and no snow, 10 km/h from 270°.
     *
     * @param callable(array<string, list<mixed>>): array<string, list<mixed>>|null $change on the block, for gaps
     */
    public static function hourlyForecast(?callable $change = null): MockResponse
    {
        return self::altered('real-open-meteo-current.json', static function (array $data) use ($change): array {
            $hours = range(0, 47);
            $hourly = [
                'time' => array_map(static fn(int $hour): string => sprintf(
                    '2026-12-%02dT%02d:00',
                    22 + intdiv($hour, 24),
                    $hour % 24,
                ), $hours),
                'temperature_2m' => array_map(static fn(int $hour): float => -$hour / 10, $hours),
                'weather_code' => array_fill(0, 48, 3),
                'cloud_cover' => $hours,
                'precipitation' => array_fill(0, 48, 0.1),
                'snowfall' => array_fill(0, 48, 0.0),
                'wind_speed_10m' => array_fill(0, 48, 10.0),
                'wind_direction_10m' => array_fill(0, 48, 270),
            ];
            $data['hourly'] = null === $change ? $hourly : $change($hourly);

            return $data;
        });
    }

    /** The real board with its first train (RE 18:26 to Kempten) seven minutes late */
    public static function lateTrain(): MockResponse
    {
        return self::altered('real-singoldtakt-board.json', static function (array $data): array {
            $data['departures'][0]['expected'] = '2026-12-22T17:33:00+00:00';
            $data['departures'][0]['delayMin'] = 7;

            return $data;
        });
    }

    /**
     * The real charging sites with every point of the site 1021611 (Augsburger Str. 82) taken; in the real answer one of
     * its two points is free
     */
    public static function occupiedSite(): MockResponse
    {
        return self::altered('real-singoldstrom-charging-stations.json', static function (array $data): array {
            $data['features'][1]['properties']['live']['available'] = 0;
            $data['features'][1]['properties']['live']['occupied'] = 2;
            $data['features'][1]['properties']['live']['points'][0]['status'] = 'occupied';

            return $data;
        });
    }

    /**
     * The real charging sites with other totals and another time of the live state, for cases the real answer of
     * 29.12.2026 does not contain. Self-made: by default the numbers are the example from the description of the field
     * (47 points), and the live state is seven minutes older than the clock of the tests (the real one is a week later
     * than that clock, because the other answers are from 22.12.2026).
     *
     * @param array<string, int>|null $totals null: the answer has no "totals"
     */
    public static function chargingTotals(
        ?array $totals = [
            'chargePoints' => 47,
            'available' => 12,
            'occupied' => 5,
            'outOfService' => 1,
            'unknown' => 2,
            'withoutLive' => 27,
        ],
        ?string $fetchedAt = '2026-12-22T18:10:02+01:00',
    ): MockResponse {
        return self::altered('real-singoldstrom-charging-stations.json', static function (array $data) use (
            $totals,
            $fetchedAt,
        ): array {
            $data['totals'] = $totals;
            if (null === $totals) {
                unset($data['totals']);
            }
            $data['liveSource']['fetchedAt'] = $fetchedAt;

            return $data;
        });
    }

    /**
     * The radar does not answer: everything follows Open-Meteo again, as before the radar.
     *
     * @param array<string, MockResponse> $others
     */
    public static function withoutRadar(array $others = []): self
    {
        return new self([self::RADAR => new MockResponse('', ['http_code' => 503])] + $others);
    }

    public function client(): MockHttpClient
    {
        return new MockHttpClient(function (string $_method, string $url, array $options = []): MockResponse {
            $path = explode('?', $url, 2)[0];
            $this->requested[] = $path;
            $this->urls[] = $url;
            $this->options[$url] = $options;
            if (array_key_exists($path, $this->overrides)) {
                return $this->overrides[$path];
            }
            if (self::RADAR === $path) {
                return BuiltRadar::response(BuiltRadar::dry(self::RADAR_RUN));
            }
            $file = self::FILES[$path] ?? null;

            return (
                null === $file
                    ? new MockResponse('{"error":"not found"}', ['http_code' => 404])
                    : new MockResponse(self::fixture($file), ['http_code' => 200])
            );
        });
    }
}
