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
        'https://singoldstrom.test/api/now' => 'synthetic-singoldstrom-now.json',
        'https://singoldstrom.test/api/charging-stations' => 'synthetic-singoldstrom-charging-stations.json',
        'https://singoldstrom.test/api/plants' => 'synthetic-singoldstrom-plants.json',
        'https://open-meteo.test/v1/forecast' => 'synthetic-open-meteo-current.json',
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
