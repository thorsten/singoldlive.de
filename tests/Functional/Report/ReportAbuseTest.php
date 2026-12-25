<?php

declare(strict_types=1);

namespace App\Tests\Functional\Report;

use App\Tests\Support\FakeMailer;
use PHPUnit\Framework\Attributes\DataProvider;

/**
 * Abuse and failures: trap, too fast, old form, rate limit, foreign origin, unreachable mail server, no configuration.
 */
final class ReportAbuseTest extends ReportTestCase
{
    public function testTrapLooksLikeSuccess(): void
    {
        $data = $this->report(['message' => 'Billige Uhren hier kaufen!', 'website' => 'https://spam.example']);

        static::assertSame(['ok' => true], $data);
        static::assertSame([], $this->mailer->sent);
    }

    public function testTooFastLooksLikeSuccess(): void
    {
        $data = $this->report(['message' => 'Billige Uhren hier kaufen!'], wait: 2);

        static::assertSame(['ok' => true], $data);
        static::assertSame([], $this->mailer->sent);
    }

    public function testExpiredOrForgedFormAsksAgainWithNewToken(): void
    {
        $old = $this->report(['message' => 'Hier stimmt etwas nicht.'], status: 400, wait: 86_401);
        static::assertSame('Das Formular war zu lange offen. Bitte noch einmal senden.', $old['error']);
        static::assertIsString($old['token']);

        $forged = $this->post(['message' => 'Hier stimmt etwas nicht.', 'token' => self::FORGED]);
        static::assertResponseStatusCodeSame(400);
        static::assertArrayHasKey('token', $forged);

        // With the new token it goes through
        $this->clock->sleep(5);
        $this->post(['message' => 'Hier stimmt etwas nicht.', 'token' => $old['token']]);
        static::assertResponseIsSuccessful();
        static::assertCount(1, $this->mailer->sent);
    }

    public function testThreeReportsPerHour(): void
    {
        for ($i = 1; $i <= 3; ++$i) {
            $this->report(['message' => 'Meldung Nummer ' . $i . '.']);
        }
        $data = $this->report(['message' => 'Meldung Nummer 4.'], status: 429);

        static::assertSame(
            'Gerade kamen zu viele Meldungen. Bitte später noch einmal oder per E-Mail.',
            $data['error'],
        );
        static::assertCount(3, $this->mailer->sent);

        // Another sender is not affected
        $this->report(['message' => 'Meldung von nebenan.'], server: ['REMOTE_ADDR' => '192.0.2.7']);
        static::assertCount(4, $this->mailer->sent);
    }

    public function testInvalidReportsDoNotCountAgainstTheLimit(): void
    {
        for ($i = 1; $i <= 4; ++$i) {
            $this->report(['message' => 'kurz'], status: 422);
        }
        $this->report(['message' => 'Jetzt aber richtig.']);
        static::assertCount(1, $this->mailer->sent);
    }

    /**
     * @return iterable<string, array{array<string, string>}>
     */
    public static function foreignRequests(): iterable
    {
        yield 'no Origin' => [[]];
        yield 'other Origin' => [['HTTP_ORIGIN' => 'https://evil.example']];
        yield 'same Origin, but cross-site' => [['HTTP_ORIGIN' => self::ORIGIN, 'HTTP_SEC_FETCH_SITE' => 'cross-site']];
        yield 'same Origin, but same-site' => [['HTTP_ORIGIN' => self::ORIGIN, 'HTTP_SEC_FETCH_SITE' => 'same-site']];
    }

    /**
     * @param array<string, string> $headers
     */
    #[DataProvider('foreignRequests')]
    public function testForeignOriginIsRefused(array $headers): void
    {
        $token = $this->token();
        $this->clock->sleep(10);
        $this->install();
        $this->browser->request(
            'POST',
            '/api/report',
            ['message' => 'Hier stimmt etwas nicht.', 'token' => $token],
            [],
            ['HTTP_ACCEPT' => 'application/json', ...$headers],
        );

        static::assertResponseStatusCodeSame(403);
        static::assertSame([], $this->mailer->sent);
    }

    public function testSameOriginWithoutFetchMetadataIsAccepted(): void
    {
        $this->report(['message' => 'Ein älterer Browser ohne Sec-Fetch-Site.'], server: [
            'HTTP_SEC_FETCH_SITE' => null,
        ]);

        static::assertCount(1, $this->mailer->sent);
    }

    public function testMailServerUnreachable(): void
    {
        $this->useMailer(new FakeMailer(down: true));

        $data = $this->report(['message' => 'Hier stimmt etwas nicht.'], status: 502);

        static::assertSame(
            'Die Meldung ließ sich gerade nicht verschicken. Bitte noch einmal oder per E-Mail.',
            $data['error'],
        );
        static::assertResponseHeaderSame('Cache-Control', 'no-store, private');
    }

    public function testWithoutConfigurationOnlyMailto(): void
    {
        $this->useMailer(new FakeMailer(), dsn: 'null://null');

        $meta = $this->getJson('/api/meta');
        static::assertFalse($meta['report']['available']);
        $data = $this->report(['message' => 'Hier stimmt etwas nicht.'], status: 503);
        static::assertSame('Der Versand ist gerade nicht eingerichtet. Bitte per E-Mail schreiben.', $data['error']);
    }

    public function testMetaSaysSendingWorks(): void
    {
        $meta = $this->getJson('/api/meta');

        static::assertTrue($meta['report']['available']);
        static::assertMatchesRegularExpression('/^\d+\.[0-9a-f]{64}$/', $meta['report']['token']);
    }

    public function testBodyOverPostMaxSize(): void
    {
        // PHP drops the whole body beyond post_max_size; only the length is left
        $this->install();
        $this->browser->request(
            'POST',
            '/api/report',
            [],
            [],
            [
                'HTTP_ORIGIN' => self::ORIGIN,
                'CONTENT_LENGTH' => '9000000',
            ],
        );

        static::assertResponseStatusCodeSame(413);
        static::assertSame(
            ['errors' => ['image' => 'Das Bild ist zu groß, höchstens 5 MB.']],
            json_decode((string) $this->browser->getResponse()->getContent(), true),
        );
    }

    public function testOnlyPost(): void
    {
        $this->browser->request('GET', '/api/report');

        static::assertResponseStatusCodeSame(405);
    }
}
