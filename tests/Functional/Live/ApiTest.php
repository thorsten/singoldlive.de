<?php

declare(strict_types=1);

namespace App\Tests\Functional\Live;

use App\Entity\Event;
use App\Entity\FetchLog;
use App\Entity\LiveMetric;
use App\Tests\Support\SourceResponses;
use DateTimeImmutable;
use LogicException;
use PHPUnit\Framework\Attributes\TestWith;
use Symfony\Component\HttpClient\Response\MockResponse;

final class ApiTest extends LiveTestCase
{
    private const array TOTALS = ['chargePoints', 'available', 'occupied', 'outOfService', 'unknown', 'withoutLive'];

    public function testLiveBeforeAnyFetchSaysThereIsNoData(): void
    {
        $this->boot();
        $live = $this->json('/api/live');

        static::assertSame('Gerade keine aktuellen Zugdaten.', $live['headline']['text']);
        static::assertTrue($live['trains']['stale']);
        static::assertNull($live['trains']['updatedAt']);
        static::assertSame(['station', 'roofs', 'charging', 'sky'], array_column($live['values'], 'key'));
        static::assertSame(
            ['keine aktuellen Daten', 'keine aktuellen Daten', 'keine aktuellen Daten', 'keine aktuellen Daten'],
            array_column($live['values'], 'value'),
        );
        static::assertSame([], $live['trains']['departures']);
        static::assertNull($live['weather']['temperature']);
        static::assertSame([], $live['weather']['evening']);
        // The sun is computed, it needs no source
        static::assertLessThan(0, $live['weather']['sun']['elevation']);
    }

    public function testLiveAfterTheCron(): void
    {
        $this->boot();
        $this->cron('live');
        $live = $this->json('/api/live');

        static::assertSame('2026-12-22T17:17:00+00:00', $live['generatedAt']);
        // 18:17 local time: nothing is canceled or late, it is foggy and dark, the radar is dry, the next train leaves in nine minutes: rule 8
        static::assertSame(8, $live['headline']['rule']);
        static::assertSame('Der nächste Zug nach Kempten kommt in neun Minuten.', $live['headline']['text']);
        static::assertSame('Nächster Zug nach Kempten in neun Minuten', $live['headline']['short']);
        static::assertSame(
            [
                ['18:26',          'RE nach Kempten, pünktlich'],
                ['0 kW',           'Solarstrom, geschätzt, 0 % der Leistung'],
                ['25 von 73 frei', '5 belegt, 1 außer Betrieb, 42 ohne Status'],
                ['−0,6 °C',        'Nebel, Wind 0 km/h'],
            ],
            array_map(static fn(array $value): array => [$value['value'], $value['detail']], $live['values']),
        );
        static::assertSame('Singoldtakt (DB InfraGO AG, OpenBoards)', $live['trains']['source']);
        static::assertFalse($live['trains']['stale']);
        static::assertSame('2026-12-22T17:15:02+00:00', $live['trains']['updatedAt']);
        static::assertCount(4, $live['trains']['departures']);
        static::assertSame(['18:26', 'west', 0, 'Kempten(Allgäu)Hbf'], [
            $live['trains']['departures'][0]['time'],
            $live['trains']['departures'][0]['track'],
            $live['trains']['departures'][0]['delayMin'],
            $live['trains']['departures'][0]['destination'],
        ]);
        static::assertSame('east', $live['trains']['departures'][1]['track']);

        static::assertSame(0.0, $live['solar']['glow']);
        // The totals of Singoldstrom over all its sites; the fixture keeps four of them. Its live state is from
        // 29.12.2026, ahead of the clock of the tests, so it counts as current
        static::assertSame(
            [73, 25, 5, 1, 0, 42],
            array_map(static fn(string $key): mixed => $live['charging'][$key], self::TOTALS),
        );
        static::assertTrue($live['charging']['live']);
        static::assertSame('2026-12-29T13:40:01+00:00', $live['charging']['liveUpdatedAt']);
        static::assertSame('25 von 73 frei', $live['values'][2]['value']);
        static::assertSame('5 belegt, 1 außer Betrieb, 42 ohne Status', $live['values'][2]['detail']);
        static::assertSame(['free', 'free', 'unknown', 'free'], array_column($live['charging']['sites'], 'state'));
        // Points per site
        static::assertSame([1, 1, 0, 7], array_column($live['charging']['sites'], 'available'));
        static::assertSame([1, 1, 0, 1], array_column($live['charging']['sites'], 'occupied'));
        static::assertSame([0, 0, 2, 1], array_column($live['charging']['sites'], 'withoutStatus'));
        static::assertSame(-0.6, $live['weather']['temperature']);
        static::assertSame(45, $live['weather']['weatherCode']);
        static::assertFalse($live['weather']['snowing']);

        $response = $this->browser->getResponse();
        static::assertStringContainsString('max-age=30', (string) $response->headers->get('Cache-Control'));
        static::assertStringContainsString('public', (string) $response->headers->get('Cache-Control'));
        $etag = (string) $response->getEtag();
        static::assertNotSame('', $etag);

        $this->browser->request('GET', '/api/live', server: ['HTTP_IF_NONE_MATCH' => $etag]);
        static::assertResponseStatusCodeSame(304);
    }

    public function testChargingTotalsAreReadNotCounted(): void
    {
        // Self-made totals (SourceResponses::chargingTotals): 47 points, neither the real ones nor the sums of the sites
        $this->boot(new SourceResponses([
            'https://singoldstrom.test/api/charging-stations' => SourceResponses::chargingTotals(),
        ]));
        $this->cron('live');
        $live = $this->json('/api/live');

        static::assertSame(
            [47, 12, 5, 1, 2, 27],
            array_map(static fn(string $key): mixed => $live['charging'][$key], self::TOTALS),
        );
        static::assertSame('12 von 47 frei', $live['values'][2]['value']);
        static::assertSame('5 belegt, 1 außer Betrieb, 29 ohne Status', $live['values'][2]['detail']);
        $metrics = [];
        foreach ($this->entityManager()->getRepository(LiveMetric::class)->findAll() as $metric) {
            $metrics[$metric->metric] = $metric->value;
        }
        static::assertSame(12.0, $metrics['charging.available']);
        static::assertSame(5.0, $metrics['charging.occupied']);
        static::assertSame(30.0, $metrics['charging.without_status']);
    }

    public function testChargingWithoutATimeOfTheLiveStateShowsOnlyThePoints(): void
    {
        $this->boot(new SourceResponses([
            'https://singoldstrom.test/api/charging-stations' => SourceResponses::chargingTotals(fetchedAt: null),
        ]));
        $this->cron('live');

        $this->assertChargingWithoutLive($this->json('/api/live'), null);
    }

    public function testChargingOlderThanThirtyMinutesShowsOnlyThePoints(): void
    {
        $this->boot(new SourceResponses([
            'https://singoldstrom.test/api/charging-stations' => SourceResponses::chargingTotals(),
        ]));
        $this->cron('live');

        // The live state is from 17:10:02 UTC: at 17:40 it still counts, at 17:41 it is older than 30 minutes. The own
        // fetch of 17:17 is not stale yet (45 minutes)
        $this->clock->modify('+23 minutes');
        static::assertTrue($this->json('/api/live')['charging']['live']);
        $this->clock->modify('+1 minute');
        $this->assertChargingWithoutLive($this->json('/api/live'), '2026-12-22T17:10:02+00:00');
    }

    public function testChargingWithoutAnyLiveStateIsStillAnAnswer(): void
    {
        // Self-made: no source reports a state for any of the 27 points
        $this->boot(new SourceResponses([
            'https://singoldstrom.test/api/charging-stations' => SourceResponses::chargingTotals([
                'chargePoints' => 27,
                'available' => 0,
                'occupied' => 0,
                'outOfService' => 0,
                'unknown' => 0,
                'withoutLive' => 27,
            ]),
        ]));
        $this->cron('live');
        $live = $this->json('/api/live');

        static::assertTrue($live['charging']['live']);
        static::assertSame(
            [27, 0, 0, 0, 0, 27],
            array_map(static fn(string $key): mixed => $live['charging'][$key], self::TOTALS),
        );
        static::assertSame('27 Ladepunkte', $live['values'][2]['value']);
        static::assertSame('27 ohne Status', $live['values'][2]['detail']);
        static::assertNotSame(7, $live['headline']['rule'], 'Nothing is known to be taken');
    }

    /**
     * @param array<string, int>|null $totals
     */
    #[TestWith([null], 'totals missing, as before 29.12.2026')]
    #[TestWith([['chargePoints' => 47]], 'totals incomplete')]
    public function testChargingWithoutCompleteTotalsFailsTheFetch(?array $totals): void
    {
        $this->boot(new SourceResponses([
            'https://singoldstrom.test/api/charging-stations' => SourceResponses::chargingTotals($totals),
        ]));
        $this->cron('live');
        $live = $this->json('/api/live');

        static::assertSame('keine aktuellen Daten', $live['values'][2]['value']);

        static::assertTrue($live['charging']['stale']);
        static::assertNull($live['charging']['chargePoints']);
        static::assertSame([], $live['charging']['sites']);
    }

    /**
     * @param array<array-key, mixed> $live
     */
    private function assertChargingWithoutLive(array $live, ?string $liveUpdatedAt): void
    {
        static::assertFalse($live['charging']['stale'], 'The own fetch is fresh');
        static::assertFalse($live['charging']['live']);
        static::assertSame($liveUpdatedAt, $live['charging']['liveUpdatedAt']);
        static::assertSame(
            [47, null, null, null, null, null],
            array_map(static fn(string $key): mixed => $live['charging'][$key], self::TOTALS),
        );
        static::assertSame('47 Ladepunkte', $live['values'][2]['value']);
        static::assertSame('Status gerade nicht abrufbar', $live['values'][2]['detail']);
        static::assertFalse($live['values'][2]['stale']);
        static::assertSame(
            ['unknown', 'unknown', 'unknown', 'unknown'],
            array_column($live['charging']['sites'], 'state'),
        );
        static::assertSame([null, null, null, null], array_column($live['charging']['sites'], 'available'));
        static::assertSame([150.0, 50.0, 50.0, 160.0], array_column($live['charging']['sites'], 'powerKw'));
    }

    public function testSnowfallMakesTheHeadline(): void
    {
        // Without radar: whether it snows says Open-Meteo, as before the radar
        $this->boot(SourceResponses::withoutRadar([
            'https://open-meteo.test/v1/forecast' => SourceResponses::snowfall(),
        ]));
        $this->cron('live');
        $live = $this->json('/api/live');

        static::assertSame(4, $live['headline']['rule']);
        static::assertSame('Es schneit in Schwabmünchen.', $live['headline']['text']);
        static::assertSame('Es schneit', $live['headline']['short']);
        static::assertSame('Schneefall, Wind 0 km/h', $live['values'][3]['detail']);
        static::assertTrue($live['weather']['snowing']);
        static::assertSame(0.04, $live['weather']['snowDepth']);
    }

    public function testStaleSourcesAfterPlan51(): void
    {
        // With snowfall, so that a headline from the weather can outlive the trains
        $this->boot(new SourceResponses(['https://open-meteo.test/v1/forecast' => SourceResponses::snowfall()]));
        $this->cron('live');

        // 50 minutes later without any fetch: trains (15), solar and charging (45) are stale, weather (90) not yet
        $this->clock->modify('+50 minutes');
        $live = $this->json('/api/live');
        static::assertTrue($live['trains']['stale']);
        static::assertSame([], $live['trains']['departures']);
        static::assertTrue($live['solar']['stale']);
        static::assertSame(0.0, $live['solar']['pvKw'], 'Solar keeps its value with the time');
        static::assertNull($live['solar']['glow'], 'Modules neutral');
        static::assertTrue($live['charging']['stale']);
        static::assertNull($live['charging']['available']);
        static::assertNull($live['charging']['chargePoints']);
        static::assertFalse($live['charging']['live']);
        static::assertSame(
            ['unknown', 'unknown', 'unknown', 'unknown'],
            array_column($live['charging']['sites'], 'state'),
        );
        static::assertSame([null, null, null, null], array_column($live['charging']['sites'], 'available'));
        // From the register: stays on stale data
        static::assertSame([150.0, 50.0, 50.0, 160.0], array_column($live['charging']['sites'], 'powerKw'));
        static::assertFalse($live['weather']['stale']);
        static::assertSame('Es schneit in Schwabmünchen.', $live['headline']['text']);

        $this->clock->modify('+60 minutes');
        $live = $this->json('/api/live');
        static::assertTrue($live['weather']['stale']);
        static::assertNull($live['weather']['temperature']);
        static::assertSame('Gerade keine aktuellen Zugdaten.', $live['headline']['text']);
    }

    public function testTrainsAreStaleWhenSingoldtaktsCollectorIs(): void
    {
        $meta = json_decode(SourceResponses::fixture('real-singoldtakt-meta.json'), true);
        static::assertIsArray($meta);
        $meta['collector']['stale'] = true;
        $this->boot(new SourceResponses([
            'https://singoldtakt.test/api/meta' => new MockResponse((string) json_encode($meta)),
        ]));
        $this->cron('live');

        $live = $this->json('/api/live');
        static::assertTrue($live['trains']['stale']);
        static::assertSame([], $live['trains']['departures']);
    }

    public function testStatusAnswers503WhileARequiredSourceIsStale(): void
    {
        $this->boot(new SourceResponses([
            'https://open-meteo.test/v1/forecast' => new MockResponse('{}', ['http_code' => 500]),
        ]));
        $this->cron('live');

        $status = $this->json('/api/status', 503);
        static::assertFalse($status['ok']);
        static::assertFalse($status['sources']['trains']['stale']);
        static::assertSame(1, $status['sources']['trains']['ageMinutes']);
        static::assertTrue($status['sources']['weather']['stale']);
        static::assertSame(
            'https://open-meteo.test/v1/forecast: HTTP 500',
            $status['sources']['weather']['lastError']['message'],
        );
        static::assertSame('error', $status['sources']['weather']['lastAttempt']['status']);
        static::assertFalse($status['sources']['plants']['required']);
        static::assertStringContainsString(
            'no-store',
            (string) $this->browser->getResponse()->headers->get('Cache-Control'),
        );
    }

    public function testStatusIsOkWhenEveryRequiredSourceIsFresh(): void
    {
        $this->boot();
        $this->cron('live');

        $status = $this->json('/api/status');
        static::assertTrue($status['ok']);
        // The expired bus timetable is a notice, not a 503
        static::assertSame(['timetable'], array_column($status['notices'], 'key'));
        static::assertStringStartsWith('Fahrplan der Busse abgelaufen am 31.12.2025', $status['notices'][0]['text']);
    }

    public function testEventsNewestFirst(): void
    {
        $this->boot(new SourceResponses(['https://singoldtakt.test/api/board' => SourceResponses::lateTrain()]));
        $this->cron('live');

        $events = $this->json('/api/events')['events'];
        static::assertSame(
            [
                'Der RE 18:26 nach Kempten ist sieben Minuten zu spät.',
                'Sonnenuntergang um 16:25 Uhr.',
                'Sonnenaufgang um 08:05 Uhr.',
            ],
            array_column($events, 'text'),
        );
    }

    public function testDailyFetchesPlantsAndDeletesOldData(): void
    {
        $this->boot();
        $entityManager = $this->entityManager();
        $old = new DateTimeImmutable('2026-01-01 12:00:00');
        $entityManager->persist(new Event('sunrise', $old, 'sunrise:2026-01-01', []));
        $entityManager->persist(new FetchLog('trains', $old, FetchLog::OK, 10));
        $entityManager->persist(new LiveMetric('solar.pv_kw', new DateTimeImmutable('2025-11-01 12:00:00'), 1.0));
        $entityManager->persist(new LiveMetric('solar.pv_kw', $old, 2.0));
        $entityManager->flush();

        $this->browser->request('GET', '/api/internal/cron/daily?token=test-cron-token');
        static::assertResponseIsSuccessful();
        $result = json_decode((string) $this->browser->getResponse()->getContent(), true);
        static::assertIsArray($result);
        static::assertSame('ok', $result['status']);
        static::assertSame(['event' => 1, 'fetch_log' => 1, 'live_metric' => 1], $result['deleted']);

        $plants = $this->json('/api/plants');
        static::assertSame('FeatureCollection', $plants['plants']['type']);
        static::assertFalse($plants['stale']);
        static::assertSame('2026-12-22T17:17:00+00:00', $plants['updatedAt']);
    }

    public function testDailyReportsAFailingPlantsSource(): void
    {
        $this->boot(new SourceResponses([
            'https://singoldstrom.test/api/plants' => new MockResponse('', ['http_code' => 404]),
        ]));

        $this->browser->request('GET', '/api/internal/cron/daily?token=test-cron-token');
        $result = json_decode((string) $this->browser->getResponse()->getContent(), true);
        static::assertIsArray($result);
        static::assertSame('partial', $result['status']);

        $plants = $this->json('/api/plants');
        static::assertNull($plants['plants']);
        static::assertTrue($plants['stale']);
    }

    public function testCronNeedsTheToken(): void
    {
        $this->boot();
        $this->browser->request('GET', '/api/internal/cron/live');
        static::assertResponseStatusCodeSame(401);
        $this->browser->request('GET', '/api/internal/cron/daily?token=wrong');
        static::assertResponseStatusCodeSame(401);
        static::assertSame([], $this->responses->requested);
    }

    public function testCronReportsPartialFailure(): void
    {
        $this->boot(new SourceResponses([
            'https://singoldtakt.test/api/board' => new MockResponse('[]'),
        ]));
        $this->browser->request('GET', '/api/internal/cron/live?token=test-cron-token');
        $result = json_decode((string) $this->browser->getResponse()->getContent(), true);
        static::assertIsArray($result);
        static::assertSame('partial', $result['status']);
        static::assertStringStartsWith('error: ', $result['sources']['trains']);
    }

    public function testMetaNamesSourcesAndLicences(): void
    {
        $this->boot();
        $meta = $this->json('/api/meta');

        static::assertSame('SingoldLive', $meta['name']);
        $attributions = array_column($meta['sources'], 'attribution');
        static::assertContains('Quelle: DB InfraGO AG, OpenBoards', $attributions);
        static::assertContains('© OpenStreetMap-Mitwirkende', $attributions);
        static::assertContains(
            'Bayerische Vermessungsverwaltung – www.geodaten.bayern.de, CC BY 4.0, bearbeitet',
            $attributions,
        );
        // The generated city data is versioned in public/city
        static::assertSame(1, $meta['city']['format']);
        static::assertMatchesRegularExpression('/^[0-9a-f]{16}$/', $meta['city']['version']);
        static::assertMatchesRegularExpression('/^\d{4}-\d{2}-\d{2}$/', $meta['city']['date']);
        static::assertContains(
            'Augsburger Verkehrs- und Tarifverbund GmbH (AVV), CC BY 4.0, bearbeitet',
            $attributions,
        );
        // public/city/stops-avv.json holds the timetable of 2025, the test clock stands in December 2026
        static::assertSame(
            ['validFrom' => '2024-12-15', 'validTo' => '2025-12-31', 'expired' => true],
            $meta['timetable'],
        );
        static::assertSame('0800 288 2222', $meta['rufbus']['phone']);
        static::assertSame([6, 24], $meta['rufbus']['hours']['weekdays']);
        static::assertSame([7, 24], $meta['rufbus']['hours']['weekend']);
        static::assertSame('2026-12-24', $meta['rufbus']['checked']);
    }

    public function testNoTestReachesTheNet(): void
    {
        $this->boot();
        // Forgetting the mocked sources: the second cron call boots a new kernel with the plain HTTP client
        $this->cron('live');

        $this->browser->catchExceptions(false);
        $this->clock->modify('+5 minutes');
        try {
            $this->browser->request('GET', '/api/internal/cron/live?token=test-cron-token');
            static::fail('The call went out');
        } catch (LogicException $exception) {
            static::assertSame(
                'A test tried to reach the net: GET https://singoldtakt.test/api/board',
                $exception->getMessage(),
            );
        }
    }
}
