<?php

declare(strict_types=1);

namespace App\Tests\Functional\Live;

use App\Live\Source\JsonFetcher;
use App\Tests\Support\SourceResponses;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Clock\MockClock;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;

/**
 * Functional tests of the live backend with mocked sources and a fixed clock: 22.12.2026, 17:17 UTC, the minute after
 * the real answers in tests/Fixtures/sources were fetched.
 */
abstract class LiveTestCase extends WebTestCase
{
    use ClockSensitiveTrait;

    protected KernelBrowser $browser;
    protected MockClock $clock;
    protected SourceResponses $responses;

    protected function boot(SourceResponses $responses = new SourceResponses()): void
    {
        $this->browser = static::createClient();
        $clock = self::mockTime(new DateTimeImmutable('2026-12-22 17:17:00', new DateTimeZone('UTC')));
        static::assertInstanceOf(MockClock::class, $clock);
        $this->clock = $clock;
        $this->responses = $responses;
        static::getContainer()->set(
            JsonFetcher::class,
            new JsonFetcher($responses->client(), 'Singoldlive-Test (+https://singoldlive.test)', 5.0),
        );
    }

    protected function entityManager(): EntityManagerInterface
    {
        $entityManager = static::getContainer()->get('doctrine.orm.entity_manager');
        static::assertInstanceOf(EntityManagerInterface::class, $entityManager);

        return $entityManager;
    }

    /**
     * @return array<array-key, mixed>
     */
    protected function json(string $path, int $status = 200): array
    {
        $this->browser->request('GET', $path);
        static::assertResponseStatusCodeSame($status);
        $data = json_decode((string) $this->browser->getResponse()->getContent(), true);
        static::assertIsArray($data);

        return $data;
    }

    protected function cron(string $job): void
    {
        $this->browser->request('GET', '/api/internal/cron/' . $job . '?token=test-cron-token');
        static::assertResponseIsSuccessful();
    }
}
