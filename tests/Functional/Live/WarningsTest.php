<?php

declare(strict_types=1);

namespace App\Tests\Functional\Live;

use App\Entity\Event;
use App\Entity\FetchLog;
use App\Live\Rule\EventText;
use App\Tests\Support\BuiltWarnings;
use App\Tests\Support\SourceResponses;
use Symfony\Component\HttpClient\Response\MockResponse;

/**
 * Official weather warnings from the fetch to /api/live, /api/status, the events and the first HTML. The clock stands
 * at Tuesday, 22.12.2026, 18:17 local time. Without a warning the answer is the real one for the town of 29.12.2026;
 * the warnings themselves are self-made (BuiltWarnings), except in the test with the real frost warning.
 */
final class WarningsTest extends LiveTestCase
{
    private const string NONE = 'Keine amtliche Wetterwarnung';

    /** One kernel for the whole test: the mocked sources and the clock stay over several cron runs */
    private function bootWith(?MockResponse $answer = null): void
    {
        $this->boot(new SourceResponses(null === $answer ? [] : [BuiltWarnings::URL => $answer]));
        $this->browser->disableReboot();
    }

    /** Lets the source answer differently from the next fetch on */
    private function answerNow(MockResponse $answer): void
    {
        $this->responses->overrides[BuiltWarnings::URL] = $answer;
    }

    public function testAsksOnlyForTheTownWithoutGeometryAndWithAShortTimeLimit(): void
    {
        $this->bootWith();
        $this->cron('live');

        $asked = array_values(array_filter($this->responses->urls, static fn(string $url): bool => str_starts_with(
            $url,
            BuiltWarnings::URL . '?',
        )));
        static::assertCount(1, $asked);
        $query = [];
        parse_str((string) parse_url($asked[0], PHP_URL_QUERY), $query);
        static::assertSame('WARNCELLID=809772200', $query['CQL_FILTER']);
        static::assertSame('dwd:Warnungen_Gemeinden', $query['typeName']);
        static::assertSame('application/json', $query['outputFormat']);
        static::assertStringNotContainsStringIgnoringCase('geom', $query['propertyName']);
        static::assertSame(5.0, $this->responses->options[$asked[0]]['timeout']);
        static::assertSame(10.0, $this->responses->options[$asked[0]]['max_duration']);
        static::assertContains(
            'User-Agent: Singoldlive-Test (+https://singoldlive.test)',
            $this->responses->options[$asked[0]]['headers'],
        );
    }

    public function testNoWarningSaysSoWithTheTimeOfTheFetch(): void
    {
        $this->bootWith();
        $this->cron('live');
        $warnings = $this->json('/api/live')['warnings'];

        static::assertSame('none', $warnings['state']);
        static::assertFalse($warnings['stale']);
        static::assertSame([], $warnings['items']);
        static::assertSame('Keine amtliche Wetterwarnung für Schwabmünchen. Stand 18:17 Uhr.', $warnings['text']);
        static::assertNull($warnings['staleNote']);
        static::assertSame('2026-12-22T17:17:00+00:00', $warnings['updatedAt']);
        static::assertSame('Deutscher Wetterdienst (Wetterwarnungen)', $warnings['source']);
        static::assertSame('Wetterwarnungen: Deutscher Wetterdienst, CC BY 4.0', $warnings['attribution']);
        static::assertSame('https://www.dwd.de/warnungen', $warnings['url']);
        static::assertSame(3, $warnings['prominentLevel']);

        // Nothing new in the first HTML
        $crawler = $this->browser->request('GET', '/');
        static::assertCount(0, $crawler->filter('#app [data-block="warning"]'));
        static::assertCount(0, $crawler->filter('#app [role="alert"]'));
    }

    /** A real warning as the Deutscher Wetterdienst sent it on 29.12.2026, at the time it was fetched (14:45 local) */
    public function testARealFrostWarningThatBeginsInTheNight(): void
    {
        $this->bootWith(SourceResponses::frostForOneMunicipality());
        $this->clock->modify('2026-12-29 13:45:00');
        $this->cron('live');
        $warnings = $this->json('/api/live')['warnings'];

        static::assertSame('active', $warnings['state']);
        static::assertSame(
            [
                'id' => '2.49.0.0.276.0.DWD.PVW.1798545900000.08359c07-972d-41e5-8e82-85a5922875c6.DEU',
                'level' => 1,
                'severity' => 'Minor',
                'levelText' => 'Stufe 1 von 4',
                'event' => 'FROST',
                'headline' => 'Amtliche WARNUNG vor FROST',
                'description' => 'Es tritt leichter Frost bis -3 °C auf.',
                'instruction' => "Hinweis auf: mögliche Frostschäden. \nHandlungsempfehlungen: \nggf. Frostschutzmaßnahmen ergreifen",
                'sender' => 'Deutscher Wetterdienst',
                'sent' => '2026-12-29T12:05:00+00:00',
                'start' => '2026-12-29T23:00:00+00:00',
                'expires' => '2026-12-30T08:00:00+00:00',
                'upcoming' => true,
                'period' => 'ab Mittwoch 00:00 Uhr',
                'validity' => 'Gültig von Mittwoch, 30.12.2026, 00:00 Uhr bis Mittwoch, 30.12.2026, 09:00 Uhr.',
                'url' => 'https://dwd.de/warnungen',
            ],
            $warnings['items'][0],
        );
        static::assertSame([], $this->warningEvents(), 'Not in force yet: no entry');
    }

    public function testOneWarning(): void
    {
        $this->bootWith(BuiltWarnings::response(BuiltWarnings::warning()));
        $this->cron('live');
        $live = $this->json('/api/live');
        $warnings = $live['warnings'];

        static::assertSame('active', $warnings['state']);
        static::assertSame('Eine amtliche Wetterwarnung für Schwabmünchen. Stand 18:17 Uhr.', $warnings['text']);
        static::assertCount(1, $warnings['items']);
        static::assertSame(
            [
                'id' => '2.49.0.0.276.0.DWD.PVW.1798562400000.built-wind-1',
                'level' => 1,
                'severity' => 'Minor',
                'levelText' => 'Stufe 1 von 4',
                'event' => 'WINDBÖEN',
                'headline' => 'Amtliche WARNUNG vor WINDBÖEN',
                'description' => 'Es treten Windböen mit Geschwindigkeiten um 55 km/h (15 m/s, 30 kn, Bft 7) aus westlicher Richtung auf.',
                'instruction' => null,
                'sender' => 'DWD / Nationales Warnzentrum Offenbach',
                'sent' => '2026-12-22T16:40:00+00:00',
                'start' => '2026-12-22T17:00:00+00:00',
                'expires' => '2026-12-23T03:00:00+00:00',
                'upcoming' => false,
                'period' => 'bis Mittwoch 04:00 Uhr',
                'validity' => 'Gültig von Dienstag, 22.12.2026, 18:00 Uhr bis Mittwoch, 23.12.2026, 04:00 Uhr.',
                'url' => 'https://www.wettergefahren.de',
            ],
            $warnings['items'][0],
        );
        // Lowest level: the headline stays as it is
        static::assertSame(8, $live['headline']['rule']);

        // The first HTML carries the band, as a status
        $crawler = $this->browser->request('GET', '/');
        $band = $crawler->filter('#app button[data-block="warning"]');
        static::assertCount(1, $band);
        static::assertSame('1', $band->attr('data-level'));
        static::assertStringContainsString('Amtliche WARNUNG vor WINDBÖEN', $band->text());
        static::assertStringContainsString('Stufe 1 von 4 · bis Mittwoch 04:00 Uhr', $band->text());
        static::assertStringContainsString('group-data-[pure=true]:hidden', (string) $band->attr('class'));
        static::assertSame('Amtliche WARNUNG vor WINDBÖEN', $crawler->filter('#app [role="status"]')->text());
        static::assertCount(0, $crawler->filter('#app [role="alert"]'));
    }

    public function testSeveralWarningsTheHighestLeads(): void
    {
        $this->bootWith(BuiltWarnings::response(
            BuiltWarnings::warning(),
            BuiltWarnings::severe(),
            BuiltWarnings::warning([
                'IDENTIFIER' => 'frost',
                'EVENT' => 'FROST',
                'EC_II' => '22',
                'HEADLINE' => 'Amtliche WARNUNG vor FROST',
            ]),
        ));
        $this->cron('live');
        $live = $this->json('/api/live');

        static::assertSame('3 amtliche Wetterwarnungen für Schwabmünchen. Stand 18:17 Uhr.', $live['warnings']['text']);
        static::assertSame([3, 1, 1], array_column($live['warnings']['items'], 'level'));
        static::assertSame('Amtliche UNWETTERWARNUNG vor ORKANARTIGEN BÖEN', $live['warnings']['items'][0]['headline']);
        // Line breaks of the texts stay
        static::assertStringContainsString("auf.\n\nIn Schauernähe", $live['warnings']['items'][0]['description']);
        static::assertStringContainsString("werden.\nSchließen", $live['warnings']['items'][0]['instruction']);
        // From "Severe" on the warning is rule 1 of the headline
        static::assertSame(1, $live['headline']['rule']);
        static::assertSame(
            'Amtliche UNWETTERWARNUNG vor ORKANARTIGEN BÖEN, bis Mittwoch 04:00 Uhr.',
            $live['headline']['text'],
        );

        $crawler = $this->browser->request('GET', '/');
        $band = $crawler->filter('#app button[data-block="warning"]');
        static::assertStringContainsString('Stufe 3 von 4 · bis Mittwoch 04:00 Uhr · und 2 weitere', $band->text());
        static::assertStringNotContainsString(
            'group-data-[pure=true]:hidden',
            (string) $band->attr('class'),
            'Stays in "Nur Stadt"',
        );
        static::assertSame(
            'Amtliche UNWETTERWARNUNG vor ORKANARTIGEN BÖEN und 2 weitere',
            $crawler->filter('#app [role="alert"]')->text(),
        );
    }

    public function testAWarningThatBeginsLaterSaysFromWhen(): void
    {
        $this->bootWith(BuiltWarnings::response(BuiltWarnings::warning(['ONSET' => '2026-12-22T23:00:00Z'])));
        $this->cron('live');
        $item = $this->json('/api/live')['warnings']['items'][0];

        static::assertTrue($item['upcoming']);
        static::assertSame('ab Mittwoch 00:00 Uhr', $item['period']);
        static::assertSame([], $this->warningEvents(), 'Not in force yet: no entry');
    }

    public function testAnUpdateReplacesItsPredecessor(): void
    {
        $this->bootWith(BuiltWarnings::response(BuiltWarnings::warning(), BuiltWarnings::warning([
            'IDENTIFIER' => 'wind-update',
            'MSGTYPE' => 'Update',
            'SENT' => '2026-12-22T17:10:00Z',
            'EXPIRES' => '2026-12-23T06:00:00Z',
        ])));
        $this->cron('live');
        $warnings = $this->json('/api/live')['warnings'];

        static::assertSame(['wind-update'], array_column($warnings['items'], 'id'));
        static::assertSame('bis Mittwoch 07:00 Uhr', $warnings['items'][0]['period']);
    }

    public function testATestMessageIsNeverShown(): void
    {
        $this->bootWith(BuiltWarnings::response(
            BuiltWarnings::severe(['STATUS' => 'Test']),
            BuiltWarnings::severe(['IDENTIFIER' => 'exercise', 'STATUS' => 'Exercise']),
            BuiltWarnings::severe(['IDENTIFIER' => 'cancel', 'MSGTYPE' => 'Cancel']),
        ));
        $this->cron('live');
        $live = $this->json('/api/live');

        static::assertSame('none', $live['warnings']['state']);
        static::assertSame([], $live['warnings']['items']);
        static::assertSame(8, $live['headline']['rule']);
        static::assertSame([], $this->warningEvents());
    }

    public function testAnExpiredWarningIsGoneAlthoughTheSourceHangs(): void
    {
        $this->bootWith(BuiltWarnings::response(BuiltWarnings::severe()));
        $this->cron('live');
        static::assertSame('active', $this->json('/api/live')['warnings']['state']);

        // From now on the source does not answer any more
        $this->answerNow(new MockResponse('', ['http_code' => 504]));

        // 30 minutes later: stale, but the warning holds by its own time and stays listed with the note
        $this->clock->modify('+30 minutes');
        $this->cron('live');
        $live = $this->json('/api/live');
        static::assertSame('unknown', $live['warnings']['state']);
        static::assertTrue($live['warnings']['stale']);
        static::assertCount(1, $live['warnings']['items']);
        static::assertSame('Wetterwarnungen gerade nicht abrufbar.', $live['warnings']['text']);
        static::assertSame('Gerade nicht abrufbar, letzter Stand 18:17 Uhr.', $live['warnings']['staleNote']);
        static::assertNotSame(1, $live['headline']['rule'], 'The headline never builds on a stale source');

        // 04:01 on Wednesday: run out by its own time, although the last answer still lists it
        $this->clock->modify('2026-12-23 03:01:00 UTC');
        $this->cron('live');
        $live = $this->json('/api/live');
        static::assertSame([], $live['warnings']['items']);
        static::assertSame('unknown', $live['warnings']['state']);
        static::assertNull($live['warnings']['staleNote']);
        static::assertStringNotContainsStringIgnoringCase('keine amtliche', json_encode(
            $live,
            JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR,
        ));

        $crawler = $this->browser->request('GET', '/');
        static::assertCount(0, $crawler->filter('#app [data-block="warning"]'));
        static::assertContains(
            'Nicht mehr gültig: Amtliche UNWETTERWARNUNG vor ORKANARTIGEN BÖEN.',
            $this->warningEvents(),
        );
    }

    public function testAStaleSourceNeverSaysThatThereIsNoWarning(): void
    {
        // Fresh and empty first: "Keine amtliche Wetterwarnung" is said
        $this->bootWith();
        $this->cron('live');
        static::assertStringContainsString(self::NONE, $this->json('/api/live')['warnings']['text']);

        // 14 minutes without a fetch: still fresh. 16 minutes: stale
        $this->clock->modify('+14 minutes');
        static::assertSame('none', $this->json('/api/live')['warnings']['state']);
        $this->clock->modify('+2 minutes');

        $live = $this->json('/api/live');
        static::assertSame('unknown', $live['warnings']['state']);
        static::assertTrue($live['warnings']['stale']);
        static::assertSame('Wetterwarnungen gerade nicht abrufbar.', $live['warnings']['text']);
        $this->assertNowhereNoWarning($live);

        // The same while the source fails again and again
        $this->answerNow(new MockResponse('', ['http_code' => 503]));
        $this->cron('live');
        $this->clock->modify('+3 hours');
        $this->cron('live');
        $this->assertNowhereNoWarning($this->json('/api/live'));
    }

    public function testAnUnreachableSourceIsUnknownFromTheStart(): void
    {
        $this->bootWith(new MockResponse('', ['http_code' => 503]));
        $this->cron('live');
        $live = $this->json('/api/live');

        static::assertSame('unknown', $live['warnings']['state']);
        static::assertNull($live['warnings']['updatedAt']);
        static::assertSame('Wetterwarnungen gerade nicht abrufbar.', $live['warnings']['text']);
        static::assertSame([], $live['warnings']['items']);
        $this->assertNowhereNoWarning($live);

        $log = $this->entityManager()->getRepository(FetchLog::class)->findOneBy(['source' => 'warnings']);
        static::assertInstanceOf(FetchLog::class, $log);
        static::assertSame('error', $log->status);
        static::assertSame(BuiltWarnings::URL . ': HTTP 503', $log->error);
    }

    public function testABrokenAnswerKeepsTheLastStateAndBecomesUnknown(): void
    {
        $this->bootWith(BuiltWarnings::response(BuiltWarnings::warning()));
        $this->cron('live');

        foreach ([
            'no JSON' => new MockResponse('<ServiceExceptionReport/>'),
            'no features' => new MockResponse('{"type":"FeatureCollection"}'),
            'a warning without identifier' => BuiltWarnings::response(BuiltWarnings::warning(['IDENTIFIER' => null])),
        ] as $case => $answer) {
            $this->answerNow($answer);
            $this->clock->modify('+5 minutes');
            $this->cron('live');
            $log = $this
                ->entityManager()
                ->getRepository(FetchLog::class)
                ->findOneBy(['source' => 'warnings'], ['id' => 'DESC']);
            static::assertInstanceOf(FetchLog::class, $log);
            static::assertSame('error', $log->status, $case);
        }

        // 15 minutes after the last good answer: still fresh, the warning stays
        $live = $this->json('/api/live');
        static::assertSame('active', $live['warnings']['state']);
        static::assertSame('2026-12-22T17:17:00+00:00', $live['warnings']['updatedAt']);

        $this->clock->modify('+1 minute');
        $live = $this->json('/api/live');
        static::assertSame('unknown', $live['warnings']['state']);
        static::assertCount(1, $live['warnings']['items']);
        $this->assertNowhereNoWarning($live);
    }

    public function testTextsWithMarkupArriveAsText(): void
    {
        $description = "Böen <script>alert('x')</script> & \"Sturm\" <img src=x onerror=alert(1)>\n  zweite Zeile > 100 km/h";
        $this->bootWith(BuiltWarnings::response(BuiltWarnings::warning([
            'HEADLINE' => 'Amtliche WARNUNG vor <b>WINDBÖEN</b>',
            'DESCRIPTION' => $description,
            'INSTRUCTION' => '</script><script>alert(2)</script>',
            'WEB' => 'javascript:alert(3)',
        ])));
        $this->cron('live');

        // In the API: exactly the text of the source
        $item = $this->json('/api/live')['warnings']['items'][0];
        static::assertSame($description, $item['description']);
        static::assertSame('</script><script>alert(2)</script>', $item['instruction']);
        static::assertSame('Amtliche WARNUNG vor <b>WINDBÖEN</b>', $item['headline']);
        static::assertSame('https://www.dwd.de/warnungen', $item['url'], 'Only a plain web address becomes a link');

        // In the first HTML: text, never markup. Neither in the band nor in the embedded data
        $crawler = $this->browser->request('GET', '/');
        $html = (string) $this->browser->getResponse()->getContent();
        static::assertStringNotContainsString('<script>alert', $html);
        static::assertStringNotContainsString('<b>WINDBÖEN', $html);
        static::assertStringNotContainsString('<img src=x', $html);
        static::assertStringContainsString('Amtliche WARNUNG vor &lt;b&gt;WINDBÖEN&lt;/b&gt;', $html);
        static::assertSame(
            'Amtliche WARNUNG vor <b>WINDBÖEN</b>',
            $crawler->filter('#app button[data-block="warning"] span span.font-bold')->first()->text(),
        );
        static::assertCount(0, $crawler->filter('#app button[data-block="warning"] b'));
        // The page reads the same text back from the embedded data
        $data = json_decode((string) $crawler->filter('#live-data')->getNode(0)?->textContent, true);
        static::assertIsArray($data);
        static::assertSame($description, $data['warnings']['items'][0]['description']);
        static::assertSame('</script><script>alert(2)</script>', $data['warnings']['items'][0]['instruction']);
    }

    public function testStatusListsTheSourceAndAnswers503WhenItIsStale(): void
    {
        $this->bootWith(new MockResponse('', ['http_code' => 503]));
        $this->cron('live');

        $status = $this->json('/api/status', 503);
        static::assertFalse($status['ok']);
        static::assertTrue($status['sources']['warnings']['required']);
        static::assertTrue($status['sources']['warnings']['stale']);
        static::assertSame(15, $status['sources']['warnings']['staleAfterMinutes']);
        static::assertSame('Deutscher Wetterdienst (Wetterwarnungen)', $status['sources']['warnings']['label']);
        static::assertSame(BuiltWarnings::URL . ': HTTP 503', $status['sources']['warnings']['lastError']['message']);
        static::assertFalse($status['sources']['trains']['stale']);

        // Back again: fresh with the next fetch
        $this->answerNow(BuiltWarnings::response());
        $this->clock->modify('+5 minutes');
        $this->cron('live');
        $status = $this->json('/api/status');
        static::assertTrue($status['ok']);
        static::assertFalse($status['sources']['warnings']['stale']);
        static::assertSame(0, $status['sources']['warnings']['ageMinutes']);
    }

    public function testOneEntryAtTheBeginningAndOneAtTheEnd(): void
    {
        $this->bootWith(BuiltWarnings::response(BuiltWarnings::warning()));
        $this->cron('live');
        static::assertSame(['Neu: Amtliche WARNUNG vor WINDBÖEN, bis Mittwoch 04:00 Uhr.'], $this->warningEvents());

        // Every further run: nothing new
        $this->clock->modify('+5 minutes');
        $this->cron('live');
        $this->clock->modify('+5 minutes');
        $this->cron('live');
        static::assertCount(1, $this->warningEvents());

        // Withdrawn by the Deutscher Wetterdienst
        $this->answerNow(BuiltWarnings::response());
        $this->clock->modify('+5 minutes');
        $this->cron('live');
        static::assertSame(
            [
                'Neu: Amtliche WARNUNG vor WINDBÖEN, bis Mittwoch 04:00 Uhr.',
                'Nicht mehr gültig: Amtliche WARNUNG vor WINDBÖEN.',
            ],
            $this->warningEvents(),
        );
        $events = $this->json('/api/events')['events'];
        static::assertContains('Nicht mehr gültig: Amtliche WARNUNG vor WINDBÖEN.', array_column($events, 'text'));
    }

    /**
     * Texts of the stored warning events, oldest first.
     *
     * @return list<string>
     */
    private function warningEvents(): array
    {
        $this->entityManager()->clear();
        $events = $this
            ->entityManager()
            ->getRepository(Event::class)
            ->findBy(['type' => ['warning_start', 'warning_end']], ['id' => 'ASC']);

        return array_map(EventText::text(...), $events);
    }

    /**
     * Neither the API nor the first HTML may say that there is no warning.
     *
     * @param array<array-key, mixed> $live
     */
    private function assertNowhereNoWarning(array $live): void
    {
        static::assertNotSame('none', $live['warnings']['state']);
        static::assertStringNotContainsStringIgnoringCase(self::NONE, json_encode(
            $live,
            JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR,
        ));
        $this->browser->request('GET', '/');
        $html = (string) $this->browser->getResponse()->getContent();
        static::assertStringNotContainsStringIgnoringCase(self::NONE, $html);
        static::assertStringNotContainsStringIgnoringCase('keine Warnung', $html);
        static::assertStringNotContainsStringIgnoringCase('keine Wetterwarnung', $html);
    }
}
