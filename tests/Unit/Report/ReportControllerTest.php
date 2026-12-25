<?php

declare(strict_types=1);

namespace App\Tests\Unit\Report;

use App\Controller\Api\ReportController;
use App\Report\FormStamp;
use App\Report\ReportMailer;
use App\Report\SenderKey;
use App\Tests\Support\FakeMailer;
use Override;
use PHPUnit\Framework\TestCase;
use Psr\Log\AbstractLogger;
use Stringable;
use Symfony\Component\Cache\Adapter\ArrayAdapter;
use Symfony\Component\Clock\MockClock;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\RateLimiter\RateLimiterFactory;
use Symfony\Component\RateLimiter\Storage\InMemoryStorage;
use Symfony\Component\Validator\Validation;

/**
 * The daily limits (10 per sender, 100 in total) and the log, with the controller built by hand: the rate limiter
 * counts in real time, so an hour cannot pass in a functional test. The hourly limit is set high here to reach the
 * daily ones.
 */
final class ReportControllerTest extends TestCase
{
    private MockClock $clock;
    private FakeMailer $mailer;

    /** @var list<string> */
    private array $log = [];

    public function testTenReportsPerDayAndSender(): void
    {
        $controller = $this->controller(hour: 1000);

        for ($i = 1; $i <= 10; ++$i) {
            static::assertSame(200, $controller($this->request('Meldung Nummer ' . $i . '.'))->getStatusCode());
        }
        static::assertSame(429, $controller($this->request('Meldung Nummer 11.'))->getStatusCode());
        static::assertCount(10, $this->mailer->sent);
    }

    public function testHundredReportsPerDayInTotal(): void
    {
        $controller = $this->controller(hour: 1000);

        for ($i = 1; $i <= 100; ++$i) {
            $response = $controller($this->request('Meldung Nummer ' . $i . '.', '198.51.100.' . $i));
            static::assertSame(200, $response->getStatusCode());
        }
        static::assertSame(429, $controller($this->request('Meldung 101.', '203.0.113.1'))->getStatusCode());
        static::assertCount(100, $this->mailer->sent);
    }

    public function testLogHoldsOnlyTheResult(): void
    {
        $controller = $this->controller();

        $controller($this->request('Geheimer Inhalt der Meldung', email: 'erika@example.org'));
        $controller($this->request('kurz'));
        $this->mailer->down = true;
        $controller($this->request('Geheimer Inhalt, Mailserver weg', email: 'erika@example.org'));

        static::assertSame(['Report: sent', 'Report: invalid', 'Report: mail failed'], $this->log);
    }

    private function controller(int $hour = 3): ReportController
    {
        $this->clock = new MockClock('2026-12-25 10:00:00');
        $this->mailer = new FakeMailer();
        $logger = new class($this->log) extends AbstractLogger {
            /** @param list<string> $log */
            public function __construct(
                private array &$log,
            ) {}

            #[Override]
            public function log(mixed $level, string|Stringable $message, array $context = []): void
            {
                $this->log[] = (string) $message . ([] === $context ? '' : ' ' . (string) json_encode($context));
            }
        };
        $limiter = static fn(string $id, int $limit, string $interval): RateLimiterFactory => new RateLimiterFactory([
            'id' => $id,
            'policy' => 'sliding_window',
            'limit' => $limit,
            'interval' => $interval,
        ], new InMemoryStorage());

        return new ReportController(
            new ReportMailer($this->mailer, $this->clock, 'smtp://mail.test', 'admin@test', 'noreply@test', 'UTC'),
            new FormStamp('secret', $this->clock),
            new SenderKey(new ArrayAdapter(), $this->clock, 'Europe/Berlin'),
            Validation::createValidatorBuilder()->enableAttributeMapping()->getValidator(),
            $logger,
            $limiter('hour', $hour, '1 hour'),
            $limiter('day', 10, '1 day'),
            $limiter('total', 100, '1 day'),
        );
    }

    private function request(string $message, string $ip = '192.0.2.1', string $email = ''): Request
    {
        $token = new FormStamp('secret', $this->clock)->issue();
        $this->clock->sleep(5);

        return Request::create(
            'http://singoldlive.test/api/report',
            'POST',
            ['message' => $message, 'email' => $email, 'token' => $token],
            [],
            [],
            ['HTTP_ORIGIN' => 'http://singoldlive.test', 'REMOTE_ADDR' => $ip],
        );
    }
}
