<?php

declare(strict_types=1);

namespace App\Tests\Unit\Report;

use App\Report\FormStamp;
use App\Report\ReportMailer;
use App\Report\SenderKey;
use App\Tests\Support\FakeMailer;
use PHPUnit\Framework\TestCase;
use Symfony\Component\Cache\Adapter\ArrayAdapter;
use Symfony\Component\Clock\MockClock;

final class ReportPartsTest extends TestCase
{
    public function testTokenNeedsThreeSecondsAndExpiresAfterADay(): void
    {
        $clock = new MockClock('2026-12-25 10:00:00');
        $token = new FormStamp('secret', $clock);
        $issued = $token->issue();

        static::assertSame('fast', $token->check($issued));
        $clock->sleep(2);
        static::assertSame('fast', $token->check($issued));
        $clock->sleep(1);
        static::assertSame('ok', $token->check($issued));
        $clock->sleep(86_397);
        static::assertSame('ok', $token->check($issued));
        $clock->sleep(1);
        static::assertSame('invalid', $token->check($issued));
    }

    public function testForgedOrBrokenToken(): void
    {
        $clock = new MockClock('2026-12-25 10:00:00');
        $token = new FormStamp('secret', $clock);
        $other = new FormStamp('other secret', $clock)->issue();
        $clock->sleep(10);

        static::assertSame('invalid', $token->check($other));
        static::assertSame('invalid', $token->check(''));
        static::assertSame('invalid', $token->check('abc.def'));
        static::assertSame('invalid', $token->check('1766656800'));
        // Issued in the future
        $future = new FormStamp('secret', new MockClock('2026-12-26 10:00:00'))->issue();
        static::assertSame('invalid', $token->check($future));
    }

    public function testSenderKeyIsNoIpAndChangesEveryDay(): void
    {
        $clock = new MockClock('2026-12-25 10:00:00', 'UTC');
        $cache = new ArrayAdapter();
        $keys = new SenderKey($cache, $clock, 'Europe/Berlin');

        $first = $keys->of('192.0.2.1');
        static::assertMatchesRegularExpression('/^[0-9a-f]{64}$/', $first);
        static::assertStringNotContainsString('192.0.2.1', $first);
        static::assertSame($first, $keys->of('192.0.2.1'));
        static::assertNotSame($first, $keys->of('192.0.2.2'));
        // Without the salt nobody can recompute the key from the address
        static::assertNotSame(hash('sha256', '192.0.2.1'), $first);

        // Berlin midnight (23:00 UTC) brings a new salt
        $clock->modify('2026-12-25 23:00:01');
        static::assertNotSame($first, $keys->of('192.0.2.1'));
    }

    public function testSaltLivesAtMostADay(): void
    {
        $clock = new MockClock('2026-12-25 00:30:00', 'UTC');
        $cache = new ArrayAdapter(clock: $clock);
        new SenderKey($cache, $clock, 'Europe/Berlin')->of('192.0.2.1');

        static::assertTrue($cache->hasItem('report-salt-20261225'));
        $clock->sleep(86_399);
        static::assertTrue($cache->hasItem('report-salt-20261225'));
        $clock->sleep(1);
        static::assertFalse($cache->hasItem('report-salt-20261225'));
    }

    public function testAvailableOnlyWithFullConfiguration(): void
    {
        $clock = new MockClock();
        $mailer = static fn(string $dsn, string $to, string $from): ReportMailer => new ReportMailer(
            new FakeMailer(),
            $clock,
            $dsn,
            $to,
            $from,
            'Europe/Berlin',
        );

        static::assertTrue($mailer('smtp://u:p@mail.test:587', 'a@test', 'b@test')->available());
        static::assertFalse($mailer('null://null', 'a@test', 'b@test')->available());
        static::assertFalse($mailer('smtp://mail.test', '', 'b@test')->available());
        static::assertFalse($mailer('smtp://mail.test', 'a@test', ' ')->available());
    }

    public function testSubjectTakesSixtyCharactersOnOneLine(): void
    {
        static::assertSame('[SingoldLive] Fehler: Kurz', ReportMailer::subject("  Kurz\n"));
        static::assertSame('[SingoldLive] Fehler: ' . str_repeat('ü', 60), ReportMailer::subject(str_repeat('ü', 80)));
        static::assertSame(
            '[SingoldLive] Fehler: Zeile eins Zeile zwei',
            ReportMailer::subject("Zeile eins\r\n\tZeile zwei"),
        );
    }
}
