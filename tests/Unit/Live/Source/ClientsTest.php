<?php

declare(strict_types=1);

namespace App\Tests\Unit\Live\Source;

use App\Live\Model\ChargingSite;
use App\Live\Model\ChargingTotals;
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
        static::assertSame('2026-12-22T17:26:00+00:00', $first->planned->format(DATE_ATOM));
        static::assertSame('2026-12-22T17:26:00+00:00', $first->time()->format(DATE_ATOM));
        static::assertSame(0, $first->delayMin);
        static::assertSame(1, $board->departures[1]->delayMin);
        static::assertSame('2026-12-22T17:30:00+00:00', $board->departures[1]->time()->format(DATE_ATOM));
        static::assertSame('RE', $first->type);
        static::assertSame('Kempten(Allgäu)Hbf', $first->destination);
        static::assertSame('sued', $first->direction);
        static::assertSame('1', $first->platform);
        static::assertFalse($first->canceled);
        static::assertSame('2026-12-22T17:15:02+00:00', $board->collectorLastSuccess?->format(DATE_ATOM));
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
        static::assertSame('2026-12-22T17:15:00+00:00', $solar->timestamp->format(DATE_ATOM));
        static::assertSame(25198.4, $solar->installedKwp);
        static::assertSame(0.0, $solar->glow());
        static::assertSame(0.0, $solar->selfSufficiencyNow);

        $charging = $client->chargingStations();
        static::assertSame(
            ['1021611', '1089411', '1159362', '1169668'],
            array_map(static fn(ChargingSite $site): string => $site->id, $charging->sites),
        );
        // "totals" counts all sites of the answer, not only the four the fixture keeps: 73 points, 25 of them free
        static::assertEquals(new ChargingTotals(73, 25, 5, 1, 0, 42), $charging->totals);
        static::assertSame('2026-12-29T13:40:01+00:00', $charging->liveFetchedAt?->format(DATE_ATOM));
        // 1169668 reports nine points (the register knows two), one of them out of service; 1159362 reports nothing
        // (live: null), so both its points have no live state
        static::assertSame(
            [0, 0, 2, 1],
            array_map(static fn(ChargingSite $site): int => $site->withoutStatus(), $charging->sites),
        );
        static::assertSame('Augsburger Str. 82', $charging->sites[0]->name);
        static::assertSame(
            [ChargingSite::FREE, ChargingSite::FREE, ChargingSite::UNKNOWN, ChargingSite::FREE],
            array_map(static fn(ChargingSite $site): string => $site->state(), $charging->sites),
        );
        static::assertSame(10.758514, $charging->sites[0]->lon);
        // Power and connectors as the register names them
        static::assertSame(
            [150.0, 50.0, 50.0, 160.0],
            array_map(static fn(ChargingSite $site): ?float => $site->powerKw, $charging->sites),
        );
        static::assertSame(['DC Fahrzeugkupplung Typ Combo 2 (CCS)'], $charging->sites[0]->connectors);
        // Survives the snapshot; older snapshots have neither
        $restored = ChargingSite::fromPayload($charging->sites[0]->toPayload());
        static::assertSame(150.0, $restored->powerKw);
        static::assertSame(['DC Fahrzeugkupplung Typ Combo 2 (CCS)'], $restored->connectors);
        $old = ChargingSite::fromPayload([
            'id' => 'x',
            'lon' => 10.0,
            'lat' => 48.0,
            'connectors' => ['', null, 'Typ 2'],
        ]);
        static::assertNull($old->powerKw);
        static::assertSame(['Typ 2'], $old->connectors);

        static::assertSame('FeatureCollection', $client->plants()['type']);
    }

    public function testChargingSitesWithoutFreePoints(): void
    {
        // Not in the real answer: a site with every point taken, and one that only the live source knows (no register
        // entry, no postal code, one point out of service and one without a state)
        $responses = new SourceResponses([
            'https://singoldstrom.test/api/charging-stations' => SourceResponses::altered('real-singoldstrom-charging-stations.json', static function (
                array $data,
            ): array {
                $data['features'][1]['properties']['live']['available'] = 0;
                $data['features'][1]['properties']['live']['occupied'] = 2;
                $data['features'][1]['properties']['live']['points'][0]['status'] = 'occupied';
                $data['features'][2]['id'] = 'live-L1';
                $data['features'][2]['properties']['origin'] = 'live';
                $data['features'][2]['properties']['postalCode'] = '';
                $data['features'][2]['properties']['city'] = '';
                $data['features'][2]['properties']['live']['available'] = 0;
                $data['features'][2]['properties']['live']['occupied'] = 0;
                $data['features'][2]['properties']['live']['outOfService'] = 1;
                $data['features'][2]['properties']['live']['unknown'] = 1;
                $data['features'][2]['properties']['live']['points'][0]['status'] = 'outOfService';
                $data['features'][2]['properties']['live']['points'][1]['status'] = 'unknown';
                $data['features'][2]['properties']['live']['points'][1]['since'] = null;

                return $data;
            }),
        ]);
        $charging = new SingoldstromClient($this->fetcher($responses), 'https://singoldstrom.test')->chargingStations();

        static::assertSame(
            [ChargingSite::OCCUPIED, ChargingSite::UNKNOWN, ChargingSite::FREE, ChargingSite::UNKNOWN],
            array_map(static fn(ChargingSite $site): string => $site->state(), $charging->sites),
        );
        static::assertSame('live-L1', $charging->sites[3]->id);
        static::assertSame(
            [0, 2, 1, 2],
            array_map(static fn(ChargingSite $site): int => $site->withoutStatus(), $charging->sites),
        );
    }

    public function testChargingWithoutTotalsFailsTheFetch(): void
    {
        // Not in the real answer: "totals" is missing, as before 29.12.2026. Nothing is counted here instead
        $responses = new SourceResponses([
            'https://singoldstrom.test/api/charging-stations' => SourceResponses::chargingTotals(null),
        ]);

        $this->expectException(SourceException::class);
        new SingoldstromClient($this->fetcher($responses), 'https://singoldstrom.test')->chargingStations();
    }

    public function testChargingWithoutATimeOfTheLiveState(): void
    {
        // Not in the real answer: liveSource.fetchedAt is null
        $responses = new SourceResponses([
            'https://singoldstrom.test/api/charging-stations' => SourceResponses::chargingTotals(fetchedAt: null),
        ]);
        $charging = new SingoldstromClient($this->fetcher($responses), 'https://singoldstrom.test')->chargingStations();

        static::assertNull($charging->liveFetchedAt);
        static::assertSame(47, $charging->totals->chargePoints);
    }

    public function testRegisterPointsBeyondTheLiveOnesHaveNoLiveState(): void
    {
        // Not in the real answer: the register knows four points at 1021611, the live source reports two of them
        $responses = new SourceResponses([
            'https://singoldstrom.test/api/charging-stations' => SourceResponses::altered('real-singoldstrom-charging-stations.json', static function (
                array $data,
            ): array {
                $data['features'][1]['properties']['chargePoints'] = 4;

                return $data;
            }),
        ]);
        $charging = new SingoldstromClient($this->fetcher($responses), 'https://singoldstrom.test')->chargingStations();

        static::assertSame('1021611', $charging->sites[0]->id);
        static::assertSame(2, $charging->sites[0]->withoutLive);
        static::assertSame(73, $charging->totals->chargePoints, 'The totals stay those of the answer');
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

            return new MockResponse(SourceResponses::fixture('real-open-meteo-current.json'));
        });

        $weather = new OpenMeteoClient(
            new JsonFetcher($client, 'Singoldlive-Test (+https://singoldlive.test)', 5.0),
            'https://open-meteo.test',
            48.1785,
            10.7625,
        )->current();

        static::assertSame('2026-12-22T17:15:00+00:00', $weather->time->format(DATE_ATOM));
        static::assertSame(-0.6, $weather->temperature);
        static::assertSame(45, $weather->weatherCode);
        static::assertFalse($weather->isSnowing());
        static::assertFalse($weather->isDay);
        static::assertSame(0.0, $weather->snowDepth);
        static::assertSame(11040.0, $weather->visibility);
        static::assertStringStartsWith('https://open-meteo.test/v1/forecast?', $captured['url']);
        static::assertStringContainsString('latitude=48.1785', $captured['url']);
        static::assertStringContainsString('longitude=10.7625', $captured['url']);
        static::assertStringContainsString('timezone=UTC', $captured['url']);
        static::assertStringContainsString('hourly=temperature_2m', $captured['url']);
        static::assertStringContainsString('forecast_days=2', $captured['url']);
        static::assertSame([], $weather->hourly, 'The real answer of 22.12.2026 has no block "hourly"');
        static::assertContains('User-Agent: Singoldlive-Test (+https://singoldlive.test)', $captured['headers']);
    }

    private function openMeteo(MockResponse $response): OpenMeteoClient
    {
        return new OpenMeteoClient(
            new JsonFetcher(new MockHttpClient($response), 'Singoldlive-Test', 5.0),
            'https://open-meteo.test',
            48.1785,
            10.7625,
        );
    }

    /** Self-made block "hourly" (SourceResponses::hourlyForecast()), not a forecast of Open-Meteo */
    public function testReadsTheHoursOfOpenMeteoAsRows(): void
    {
        $weather = $this->openMeteo(SourceResponses::hourlyForecast())->current();

        static::assertCount(48, $weather->hourly);
        $hour = $weather->hourly[17];
        static::assertSame('2026-12-22T17:00:00+00:00', $hour->time->format(DATE_ATOM));
        static::assertSame(-1.7, $hour->temperature);
        static::assertSame(3, $hour->weatherCode);
        static::assertSame(17.0, $hour->cloudCover);
        static::assertSame(0.1, $hour->precipitation);
        static::assertSame(0.0, $hour->snowfall);
        static::assertSame(10.0, $hour->windSpeed);
        static::assertSame(270.0, $hour->windDirection);
        static::assertSame(-0.6, $weather->temperature, 'The current weather stays the real one');
    }

    /** Self-made gaps in the self-made block: an hour without a value and a field that is missing altogether */
    public function testHoursWithGapsAreLeftOutAndTheCurrentWeatherStays(): void
    {
        $weather = $this->openMeteo(SourceResponses::hourlyForecast(static function (array $hourly): array {
            $hourly['temperature_2m'][17] = null;

            return $hourly;
        }))->current();
        static::assertCount(47, $weather->hourly);
        static::assertSame('2026-12-22T18:00:00+00:00', $weather->hourly[17]->time->format(DATE_ATOM));

        $weather = $this->openMeteo(SourceResponses::hourlyForecast(static function (array $hourly): array {
            unset($hourly['wind_speed_10m'], $hourly['snowfall']);

            return $hourly;
        }))->current();
        static::assertSame([], $weather->hourly, 'No wind: no hour is complete');
        static::assertSame(45, $weather->weatherCode);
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
