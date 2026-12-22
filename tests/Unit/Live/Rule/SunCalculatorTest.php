<?php

declare(strict_types=1);

namespace App\Tests\Unit\Live\Rule;

use App\Live\Rule\SunCalculator;
use DateTimeImmutable;
use DateTimeZone;
use PHPUnit\Framework\TestCase;

final class SunCalculatorTest extends TestCase
{
    private const float LAT = 48.1785;
    private const float LON = 10.7625;

    /**
     * Plausibility against the times commonly published for nearby Augsburg (rounded to the minute), ±2 minutes.
     */
    public function testSunriseAndSunsetInWinterAndSummer(): void
    {
        $zone = new DateTimeZone('Europe/Berlin');
        $winter = SunCalculator::times(
            new DateTimeImmutable('2026-12-22 15:00', $zone),
            self::LAT,
            self::LON,
            'Europe/Berlin',
        );
        static::assertNotNull($winter);
        $this->assertNear('08:04', $winter['sunrise']->setTimezone($zone));
        $this->assertNear('16:25', $winter['sunset']->setTimezone($zone));

        $summer = SunCalculator::times(
            new DateTimeImmutable('2026-06-21 01:00', $zone),
            self::LAT,
            self::LON,
            'Europe/Berlin',
        );
        static::assertNotNull($summer);
        $this->assertNear('05:15', $summer['sunrise']->setTimezone($zone));
        $this->assertNear('21:18', $summer['sunset']->setTimezone($zone));
    }

    public function testPolarNightHasNoSunrise(): void
    {
        static::assertNull(SunCalculator::times(new DateTimeImmutable('2026-12-22 12:00'), 80.0, 15.0, 'UTC'));
    }

    public function testNoonElevationFollowsTheSeasons(): void
    {
        $winter = SunCalculator::position(new DateTimeImmutable('2026-12-22T11:15:00+00:00'), self::LAT, self::LON);
        $summer = SunCalculator::position(new DateTimeImmutable('2026-06-21T11:15:00+00:00'), self::LAT, self::LON);
        $night = SunCalculator::position(new DateTimeImmutable('2026-12-22T23:15:00+00:00'), self::LAT, self::LON);

        // 90° − latitude ∓ axial tilt
        static::assertEqualsWithDelta(18.4, $winter['elevation'], 0.3);
        static::assertEqualsWithDelta(65.3, $summer['elevation'], 0.3);
        static::assertEqualsWithDelta(180.0, $winter['azimuth'], 3.0);
        static::assertLessThan(-50.0, $night['elevation']);
    }

    private function assertNear(string $expected, DateTimeImmutable $actual): void
    {
        $expectedMinutes = ((int) substr($expected, 0, 2) * 60) + (int) substr($expected, 3, 2);
        $actualMinutes = ((int) $actual->format('G') * 60) + (int) $actual->format('i');
        static::assertEqualsWithDelta($expectedMinutes, $actualMinutes, 2, $actual->format('H:i'));
    }
}
