<?php

declare(strict_types=1);

namespace App\Tests\Support;

use App\Live\Model\ChargingSite;
use App\Live\Model\ChargingStatus;
use App\Live\Model\ChargingTotals;
use App\Live\Model\Departure;
use App\Live\Model\SolarNow;
use App\Live\Model\TrainBoard;
use App\Live\Model\Weather;
use App\Live\Radar\RainOutlook;
use DateTimeImmutable;
use DateTimeZone;

/**
 * Self-made states for rule tests (synthetic, not real data). Times are local (Europe/Berlin) and stored in UTC.
 */
final class States
{
    public static function at(string $local): DateTimeImmutable
    {
        return new DateTimeImmutable($local, new DateTimeZone('Europe/Berlin'))->setTimezone(new DateTimeZone('UTC'));
    }

    public static function departure(
        string $planned,
        int $delayMin = 0,
        bool $canceled = false,
        string $destination = 'Augsburg Hbf',
        string $direction = 'augsburg',
        string $type = 'RE',
        string $number = '57431',
    ): Departure {
        $time = self::at($planned);

        return new Departure(
            $time,
            $time->modify(sprintf('+%d minutes', $delayMin)),
            $delayMin,
            'PREVIEW',
            $canceled,
            'augsburg' === $direction ? '3' : '1',
            $type,
            $number,
            null,
            $destination,
            $direction,
        );
    }

    public static function board(Departure ...$departures): TrainBoard
    {
        return new TrainBoard(array_values($departures), null, false);
    }

    public static function solar(float $pvKw, ?float $selfSufficiency = 0.2, string $at = '2026-12-22 12:00'): SolarNow
    {
        return new SolarNow(self::at($at), $pvKw, null, null, 21_480.0, $selfSufficiency);
    }

    /** One site; its live state was fetched at $liveAt (null: the source names no time, so nothing counts as live) */
    public static function charging(
        int $available,
        int $occupied,
        int $unknown = 0,
        ?DateTimeImmutable $liveAt = null,
    ): ChargingStatus {
        return new ChargingStatus(
            [new ChargingSite('ls-1', 'Bahnhof', 10.7689, 48.1786, $available, $occupied, 0, $unknown)],
            new ChargingTotals($available + $occupied + $unknown, $available, $occupied, 0, $unknown, 0),
            $liveAt,
        );
    }

    public static function weather(
        float $precipitation = 0.0,
        float $snowfall = 0.0,
        int $code = 3,
        string $at = '2026-12-22 12:00',
        float $temperature = 1.0,
        float $cloudCover = 90.0,
    ): Weather {
        return new Weather(
            self::at($at),
            $temperature,
            $code,
            $cloudCover,
            $precipitation,
            $snowfall,
            null,
            10.0,
            250.0,
            10_000.0,
            true,
        );
    }

    /**
     * What a fresh radar says at $at: dry, falling with $mmH, or coming in $startsIn minutes. The last image is two
     * hours after $at.
     */
    public static function rain(
        string $state = RainOutlook::DRY,
        float $mmH = 0.0,
        ?int $startsIn = null,
        ?int $endsIn = null,
        string $at = '2026-12-22 12:00',
    ): RainOutlook {
        $now = self::at($at);

        return new RainOutlook(
            $state,
            $now,
            null === $startsIn ? null : $now->modify(sprintf('+%d minutes', $startsIn)),
            null === $endsIn ? null : $now->modify(sprintf('+%d minutes', $endsIn)),
            RainOutlook::FALLING === $state ? $mmH : 0.0,
            RainOutlook::DRY === $state ? null : $mmH,
            $now->modify('+2 hours'),
        );
    }
}
