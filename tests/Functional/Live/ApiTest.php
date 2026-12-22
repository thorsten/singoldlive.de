<?php

declare(strict_types=1);

namespace App\Tests\Functional\Live;

use App\Entity\Event;
use App\Entity\FetchLog;
use App\Entity\LiveMetric;
use App\Tests\Support\SourceResponses;
use DateTimeImmutable;
use Symfony\Component\HttpClient\Response\MockResponse;

final class ApiTest extends LiveTestCase
{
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
        // The sun is computed, it needs no source
        static::assertLessThan(0, $live['weather']['sun']['elevation']);
    }

    public function testLiveAfterTheCron(): void
    {
        $this->boot();
        $this->cron('live');
        $live = $this->json('/api/live');

        // No train is pulling in at 19:15 local time, nothing is canceled, but the (synthetic) weather has snow: rule 3
        static::assertSame(3, $live['headline']['rule']);
        static::assertSame('Es schneit in Schwabmünchen.', $live['headline']['text']);
        static::assertSame(
            [
                ['19:26',        'RE nach Kempten, sieben Minuten später'],
                ['0 kW',         'Solarstrom, geschätzt, 0 % der Leistung'],
                ['1 von 4 frei', '4 Ladepunkte melden keinen Status'],
                ['−1,4 °C',      'Schneefall, Wind 11 km/h'],
            ],
            array_map(static fn(array $value): array => [$value['value'], $value['detail']], $live['values']),
        );
        static::assertSame('Singoldtakt (DB InfraGO AG, OpenBoards)', $live['trains']['source']);
        static::assertFalse($live['trains']['stale']);
        static::assertSame('2026-12-21T18:13:00+00:00', $live['trains']['updatedAt']);
        static::assertCount(4, $live['trains']['departures']);
        static::assertSame(['19:26', 'west', 7, 'Kempten(Allgäu)Hbf'], [
            $live['trains']['departures'][0]['time'],
            $live['trains']['departures'][0]['track'],
            $live['trains']['departures'][0]['delayMin'],
            $live['trains']['departures'][0]['destination'],
        ]);
        static::assertSame('east', $live['trains']['departures'][1]['track']);

        static::assertSame(0.0, $live['solar']['glow']);
        static::assertSame(1, $live['charging']['available']);
        static::assertSame(3, $live['charging']['occupied']);
        static::assertSame(4, $live['charging']['withoutStatus']);
        static::assertSame(
            ['free', 'occupied', 'unknown', 'unknown'],
            array_column($live['charging']['sites'], 'state'),
        );
        static::assertSame(-1.4, $live['weather']['temperature']);
        static::assertTrue($live['weather']['snowing']);

        $response = $this->browser->getResponse();
        static::assertStringContainsString('max-age=30', (string) $response->headers->get('Cache-Control'));
        static::assertStringContainsString('public', (string) $response->headers->get('Cache-Control'));
        $etag = (string) $response->getEtag();
        static::assertNotSame('', $etag);

        $this->browser->request('GET', '/api/live', server: ['HTTP_IF_NONE_MATCH' => $etag]);
        static::assertResponseStatusCodeSame(304);
    }

    public function testStaleSourcesAfterPlan51(): void
    {
        $this->boot();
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
        static::assertSame(
            ['unknown', 'unknown', 'unknown', 'unknown'],
            array_column($live['charging']['sites'], 'state'),
        );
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
        static::assertSame(2, $status['sources']['trains']['ageMinutes']);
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

        static::assertTrue($this->json('/api/status')['ok']);
    }

    public function testEventsNewestFirst(): void
    {
        $this->boot();
        $this->cron('live');

        $events = $this->json('/api/events')['events'];
        static::assertSame(
            [
                'Der RE 19:26 nach Kempten ist sieben Minuten zu spät.',
                'Sonnenuntergang um 16:25 Uhr.',
                'Sonnenaufgang um 08:04 Uhr.',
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
        static::assertSame('2026-12-21T18:15:00+00:00', $plants['updatedAt']);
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

        static::assertSame('Singoldlive', $meta['name']);
        $attributions = array_column($meta['sources'], 'attribution');
        static::assertContains('Quelle: DB InfraGO AG, OpenBoards', $attributions);
        static::assertContains('© OpenStreetMap-Mitwirkende', $attributions);
        // The generated city data is versioned in public/city
        static::assertSame(1, $meta['city']['format']);
        static::assertMatchesRegularExpression('/^[0-9a-f]{16}$/', $meta['city']['version']);
        static::assertMatchesRegularExpression('/^\d{4}-\d{2}-\d{2}$/', $meta['city']['date']);
    }
}
