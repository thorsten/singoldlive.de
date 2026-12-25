<?php

declare(strict_types=1);

namespace App\Tests\Functional\Report;

use App\Report\ReportMailer;
use App\Tests\Support\FakeMailer;
use App\Tests\Support\ReportImages;
use DateTimeImmutable;
use DateTimeZone;
use Override;
use PHPUnit\Framework\Attributes\DataProvider;
use Psr\Cache\CacheItemPoolInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Clock\ClockInterface;
use Symfony\Component\Clock\MockClock;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\HttpFoundation\File\UploadedFile;
use Symfony\Component\Mime\Email;
use Symfony\Component\Mime\Part\DataPart;

/**
 * Base of the tests of POST /api/report: a mailer double and a mocked clock, nothing is really sent. Each report first
 * opens the form (time stamp from /api/meta) and waits like a person.
 */
abstract class ReportTestCase extends WebTestCase
{
    use ClockSensitiveTrait;

    protected const string ORIGIN = 'http://localhost';

    /** Right shape, wrong signature */
    protected const string FORGED = '1766656800.abc';

    protected KernelBrowser $browser;
    protected MockClock $clock;
    protected FakeMailer $mailer;
    private string $dsn = 'smtp://mail.test:587';
    private bool $installed = false;

    #[Override]
    protected function setUp(): void
    {
        $this->browser = static::createClient();
        $this->browser->disableReboot();
        $clock = self::mockTime(new DateTimeImmutable('2026-12-25 10:00:00', new DateTimeZone('UTC')));
        static::assertInstanceOf(MockClock::class, $clock);
        $this->clock = $clock;
        $pool = static::getContainer()->get('cache.report');
        static::assertInstanceOf(CacheItemPoolInterface::class, $pool);
        $pool->clear();
        $this->mailer = new FakeMailer();
    }

    #[Override]
    protected function tearDown(): void
    {
        ReportImages::cleanUp();
        parent::tearDown();
    }

    /** Before the first request of a test: the container cannot replace a service it has already built */
    protected function useMailer(FakeMailer $mailer, string $dsn = 'smtp://mail.test:587'): void
    {
        $this->mailer = $mailer;
        $this->dsn = $dsn;
    }

    protected function install(): void
    {
        if ($this->installed) {
            return;
        }
        $this->installed = true;
        $clock = static::getContainer()->get(ClockInterface::class);
        static::assertInstanceOf(ClockInterface::class, $clock);
        static::getContainer()->set(
            ReportMailer::class,
            new ReportMailer(
                $this->mailer,
                $clock,
                $this->dsn,
                'admin@singoldlive.test',
                'noreply@singoldlive.test',
                'Europe/Berlin',
            ),
        );
    }

    protected function token(): string
    {
        $token = $this->getJson('/api/meta')['report']['token'];
        static::assertIsString($token);

        return $token;
    }

    /**
     * Opens the form (token from /api/meta), waits like a person and sends.
     *
     * @param array<string, string> $fields
     * @param array<string, string|null> $server
     *
     * @return array<array-key, mixed>
     */
    protected function report(
        array $fields,
        ?string $picture = null,
        string $name = 'foto.jpg',
        int $status = 200,
        int $wait = 20,
        array $server = [],
    ): array {
        $token = $this->token();
        $this->clock->sleep($wait);
        $data = $this->post([...$fields, 'token' => $token], $picture, $name, $server);
        static::assertResponseStatusCodeSame($status);

        return $data;
    }

    /**
     * @param array<string, string> $fields
     * @param array<string, string|null> $server
     *
     * @return array<array-key, mixed>
     */
    protected function post(
        array $fields,
        ?string $picture = null,
        string $name = 'foto.jpg',
        array $server = [],
    ): array {
        $files = null === $picture ? [] : ['image' => new UploadedFile($picture, $name, null, null, true)];
        $headers = array_filter(
            [
                'HTTP_ACCEPT' => 'application/json',
                'HTTP_ORIGIN' => self::ORIGIN,
                'HTTP_SEC_FETCH_SITE' => 'same-origin',
                ...$server,
            ],
            static fn(?string $value): bool => null !== $value,
        );
        $this->install();
        $this->browser->request('POST', '/api/report', $fields, $files, $headers);
        $data = json_decode((string) $this->browser->getResponse()->getContent(), true);
        static::assertIsArray($data);

        return $data;
    }

    /**
     * @return array<array-key, mixed>
     */
    protected function getJson(string $path): array
    {
        $this->install();
        $this->browser->request('GET', $path);
        static::assertResponseIsSuccessful();
        $data = json_decode((string) $this->browser->getResponse()->getContent(), true);
        static::assertIsArray($data);

        return $data;
    }

    protected function onlyMail(): Email
    {
        static::assertCount(1, $this->mailer->sent);

        return $this->mailer->sent[0];
    }

    protected function onlyAttachment(): DataPart
    {
        $attachments = $this->onlyMail()->getAttachments();
        static::assertCount(1, $attachments);

        return $attachments[0];
    }
}
