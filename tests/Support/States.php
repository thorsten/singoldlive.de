<?php

declare(strict_types=1);

namespace App\Tests\Support;

use App\Live\Model\ChargingSite;
use App\Live\Model\ChargingStatus;
use App\Live\Model\Departure;
use App\Live\Model\SolarNow;
use App\Live\Model\TrainBoard;
use App\Live\Model\Weather;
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

    public static function solar(float $pvKw, ?float $selfSufficiency = 20.0, string $at = '2026-12-22 12:00'): SolarNow
    {
        return new SolarNow(self::at($at), $pvKw, null, null, 21_480.0, $selfSufficiency);
    }

    public static function charging(int $available, int $occupied, int $unknown = 0): ChargingStatus
    {
        return new ChargingStatus([new ChargingSite(
            'ls-1',
            'Bahnhof',
            10.7689,
            48.1786,
            $available,
            $occupied,
            0,
            $unknown,
        )]);
    }

    public static function weather(
        float $precipitation = 0.0,
        float $snowfall = 0.0,
        int $code = 3,
        string $at = '2026-12-22 12:00',
    ): Weather {
        return new Weather(
            self::at($at),
            1.0,
            $code,
            90.0,
            $precipitation,
            $snowfall,
            null,
            10.0,
            250.0,
            10_000.0,
            true,
        );
    }
}
