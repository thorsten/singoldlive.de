<?php

declare(strict_types=1);

namespace App\Report;

use DateTimeZone;
use Psr\Cache\CacheItemPoolInterface;
use Symfony\Component\Clock\ClockInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * Key of the rate limiter for one sender: an HMAC of the IP address with a random salt that changes every day. The IP
 * address itself is never stored. The salt lives at most 24 hours in the cache; after that no key can be traced back,
 * not even by trying all addresses.
 */
final readonly class SenderKey
{
    private const int SALT_SECONDS = 86_400;

    public function __construct(
        #[Autowire(service: 'cache.report')]
        private CacheItemPoolInterface $cache,
        private ClockInterface $clock,
        #[Autowire('%app.timezone%')]
        private string $timezone,
    ) {}

    public function of(string $ip): string
    {
        return hash_hmac('sha256', $ip, $this->salt());
    }

    private function salt(): string
    {
        $day = $this->clock->now()->setTimezone(new DateTimeZone($this->timezone))->format('Ymd');
        $item = $this->cache->getItem('report-salt-' . $day);
        $salt = $item->get();
        if ($item->isHit() && is_string($salt)) {
            return $salt;
        }
        $salt = bin2hex(random_bytes(32));
        $item->set($salt);
        $item->expiresAfter(self::SALT_SECONDS);
        $this->cache->save($item);

        return $salt;
    }
}
