<?php

declare(strict_types=1);

namespace App\Tests\Unit\Live\Source;

use App\Live\Model\ChargingSite;
use App\Live\Source\JsonFetcher;
use App\Live\Source\OpenMeteoClient;
use App\Live\Source\SingoldstromClient;
use App\Live\Source\SingoldtaktClient;
use App\Live\Source\SourceException;
use App\Tests\Support\SourceResponses;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Symfony\Component\HttpClient\Exception\TransportException;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;

final class ClientsTest extends TestCase
{
    private function fetcher(SourceResponses $responses): JsonFetcher
    {
        return new JsonFetcher($responses->client(), 'Singoldlive-Test (+https://singoldlive.test)', 5.0);
    }

    public function testReadsTheRealSingoldtaktBoard(): void
    {
        $responses = new SourceResponses();
        $board = new SingoldtaktClient($this->fetcher($responses), 'https://singoldtakt.test')->board();

        static::assertCount(4, $board->departures);
        $first = $board->departures[0];
        static::assertSame('2026-12-21T18:26:00+00:00', $first->planned->format(DATE_ATOM));
        static::assertSame('2026-12-21T18:33:00+00:00', $first->time()->format(DATE_ATOM));
        static::assertSame(7, $first->delayMin);
        static::assertSame('RE', $first->type);
        static::assertSame('Kempten(Allgäu)Hbf', $first->destination);
        static::assertSame('sued', $first->direction);
        static::assertSame('1', $first->platform);
        static::assertFalse($first->canceled);
        static::assertSame('2026-12-21T18:13:00+00:00', $board->collectorLastSuccess?->format(DATE_ATOM));
        static::assertFalse($board->collectorStale);
        static::assertSame(
            ['https://singoldtakt.test/api/board', 'https://singoldtakt.test/api/meta'],
            $responses->requested,
        );
    }

    public function testBoardWithoutCollectorStateIsRejected(): void
    {
        $responses = new SourceResponses([
            'https://singoldtakt.test/api/meta' => new MockResponse('{"name":"Singoldtakt"}'),
        ]);

        $this->expectException(SourceException::class);
        new SingoldtaktClient($this->fetcher($responses), 'https://singoldtakt.test')->board();
    }

    public function testReadsSolarChargingAndPlants(): void
    {
        $client = new SingoldstromClient($this->fetcher(new SourceResponses()), 'https://singoldstrom.test');

        $solar = $client->now();
        static::assertSame(0.0, $solar->pvKw);
        static::assertSame('2026-12-21T18:10:00+00:00', $solar->timestamp->format(DATE_ATOM));
        static::assertSame(21480.0, $solar->installedKwp);
        static::assertSame(0.0, $solar->glow());
        static::assertSame(0.0, $solar->selfSufficiencyNow);

        $charging = $client->chargingStations();
        static::assertSame(
            ['900001', '900002', '900003', 'live-L1'],
            array_map(static fn(ChargingSite $site): string => $site->id, $charging->sites),
        );
        static::assertSame(1, $charging->available());
        static::assertSame(3, $charging->occupied());
        // 900003 reports nothing (live: null), so both its points count; live-L1: one out of service, one unknown
        static::assertSame(4, $charging->withoutStatus());
        static::assertSame('Musterstraße 1', $charging->sites[0]->name);
        static::assertSame(
            [ChargingSite::FREE, ChargingSite::OCCUPIED, ChargingSite::UNKNOWN, ChargingSite::UNKNOWN],
            array_map(static fn(ChargingSite $site): string => $site->state(), $charging->sites),
        );
        static::assertSame(10.7689, $charging->sites[0]->lon);

        static::assertSame('FeatureCollection', $client->plants()['type']);
    }

    public function testPlantsMustBeAListOrCollection(): void
    {
        $responses = new SourceResponses([
            'https://singoldstrom.test/api/plants' => new MockResponse('{"error":"maintenance"}'),
        ]);

        $this->expectException(SourceException::class);
        new SingoldstromClient($this->fetcher($responses), 'https://singoldstrom.test')->plants();
    }

    public function testReadsOpenMeteoAndAsksForTheTownCentre(): void
    {
        $captured = ['url' => '', 'headers' => []];
        $client = new MockHttpClient(static function (string $_method, string $url, array $options) use (
            &$captured,
        ): MockResponse {
            $captured = ['url' => $url, 'headers' => $options['headers'] ?? []];

            return new MockResponse(SourceResponses::fixture('synthetic-open-meteo-current.json'));
        });

        $weather = new OpenMeteoClient(
            new JsonFetcher($client, 'Singoldlive-Test (+https://singoldlive.test)', 5.0),
            'https://open-meteo.test',
            48.1785,
            10.7625,
        )->current();

        static::assertSame('2026-12-21T18:00:00+00:00', $weather->time->format(DATE_ATOM));
        static::assertSame(-1.4, $weather->temperature);
        static::assertSame(73, $weather->weatherCode);
        static::assertTrue($weather->isSnowing());
        static::assertFalse($weather->isDay);
        static::assertSame(0.04, $weather->snowDepth);
        static::assertStringStartsWith('https://open-meteo.test/v1/forecast?', $captured['url']);
        static::assertStringContainsString('latitude=48.1785', $captured['url']);
        static::assertStringContainsString('longitude=10.7625', $captured['url']);
        static::assertStringContainsString('timezone=UTC', $captured['url']);
        static::assertContains('User-Agent: Singoldlive-Test (+https://singoldlive.test)', $captured['headers']);
    }

    /**
     * @return iterable<string, array{MockResponse|callable}>
     */
    public static function brokenAnswers(): iterable
    {
        yield 'server error' => [new MockResponse('oops', ['http_code' => 503])];
        yield 'not json' => [new MockResponse('<html>')];
        yield 'json scalar' => [new MockResponse('"text"')];
        yield 'missing field' => [new MockResponse('{"current":{"time":"2026-12-22T11:45"}}')];
        yield 'no current block' => [new MockResponse('{"latitude":48.18}')];
        yield 'timeout' => [static fn(): never => throw new TransportException('Idle timeout reached')];
    }

    #[DataProvider('brokenAnswers')]
    public function testBrokenAnswersBecomeSourceExceptions(MockResponse|callable $answer): void
    {
        $client = new MockHttpClient($answer);
        $this->expectException(SourceException::class);

        new OpenMeteoClient(
            new JsonFetcher($client, 'Singoldlive-Test', 5.0),
            'https://open-meteo.test',
            48.1785,
            10.7625,
        )->current();
    }
}
