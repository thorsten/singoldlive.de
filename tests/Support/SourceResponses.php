<?php

declare(strict_types=1);

namespace App\Tests\Support;

use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;

/**
 * Mocked sources: answers from tests/Fixtures/sources by URL path. Overrides replace single answers (body or status).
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
    ];

    /** @var list<string> */
    public array $requested = [];

    /**
     * @param array<string, MockResponse> $overrides by URL without query
     */
    public function __construct(
        private readonly array $overrides = [],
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

    /** The real board with its first train (RE 18:26 to Kempten) seven minutes late */
    public static function lateTrain(): MockResponse
    {
        return self::altered('real-singoldtakt-board.json', static function (array $data): array {
            $data['departures'][0]['expected'] = '2026-12-22T17:33:00+00:00';
            $data['departures'][0]['delayMin'] = 7;

            return $data;
        });
    }

    public function client(): MockHttpClient
    {
        return new MockHttpClient(function (string $_method, string $url): MockResponse {
            $path = explode('?', $url, 2)[0];
            $this->requested[] = $path;
            if (array_key_exists($path, $this->overrides)) {
                return $this->overrides[$path];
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
