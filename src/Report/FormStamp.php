<?php

declare(strict_types=1);

namespace App\Report;

use SensitiveParameter;
use Symfony\Component\Clock\ClockInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * Time stamp of the moment the form was opened, signed with the app secret, without a cookie or a session. /api/meta
 * hands it out, POST /api/report sends it back. Who sends less than three seconds after opening is a machine.
 */
final readonly class FormStamp
{
    public const int MIN_SECONDS = 3;

    /** A form left open for a day must be opened again */
    public const int MAX_SECONDS = 86_400;

    public function __construct(
        #[Autowire('%kernel.secret%')]
        #[SensitiveParameter]
        private string $secret,
        private ClockInterface $clock,
    ) {}

    public function issue(): string
    {
        $time = (string) $this->clock->now()->getTimestamp();

        return $time . '.' . $this->sign($time);
    }

    /**
     * 'ok', 'fast' (sent too soon after opening) or 'invalid' (forged, broken or older than a day).
     */
    public function check(string $stamp): string
    {
        $parts = explode('.', $stamp, 2);
        if (2 !== count($parts) || 1 !== preg_match('/^\d{1,12}$/', $parts[0])) {
            return 'invalid';
        }
        if (!hash_equals($this->sign($parts[0]), $parts[1])) {
            return 'invalid';
        }
        $age = $this->clock->now()->getTimestamp() - (int) $parts[0];
        if ($age < 0 || $age > self::MAX_SECONDS) {
            return 'invalid';
        }

        return $age < self::MIN_SECONDS ? 'fast' : 'ok';
    }

    private function sign(string $time): string
    {
        return hash_hmac('sha256', 'report-form|' . $time, $this->secret);
    }
}
