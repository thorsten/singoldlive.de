<?php

declare(strict_types=1);

namespace App\Live\Rule;

use DateTimeImmutable;
use DateTimeZone;

/**
 * Position of the sun and the times of sunrise and sunset, after the NOAA solar calculator (accurate to about a
 * minute between ±72° latitude). Pure functions, no WebGL; the engine uses the same formulas.
 */
final class SunCalculator
{
    /** Apparent sunrise and sunset: centre of the sun 0.833° below the horizon (refraction and radius) */
    private const float HORIZON = -0.833;

    /**
     * @return array{elevation: float, azimuth: float} degrees; azimuth from north, clockwise
     */
    public static function position(DateTimeImmutable $time, float $latitude, float $longitude): array
    {
        [$declination, $equationOfTime] = self::orbit($time);
        $utc = $time->setTimezone(new DateTimeZone('UTC'));
        $minutes = ((int) $utc->format('G') * 60) + (int) $utc->format('i') + ((int) $utc->format('s') / 60);
        $trueSolarTime = fmod($minutes + $equationOfTime + (4 * $longitude) + 1440, 1440);
        $hourAngle = ($trueSolarTime / 4) - 180;

        $lat = deg2rad($latitude);
        $dec = deg2rad($declination);
        $ha = deg2rad($hourAngle);
        $cosZenith = (sin($lat) * sin($dec)) + (cos($lat) * cos($dec) * cos($ha));
        $zenith = acos(max(-1.0, min(1.0, $cosZenith)));
        $azimuth = rad2deg(atan2(sin($ha), (cos($ha) * sin($lat)) - (tan($dec) * cos($lat)))) + 180;

        return ['elevation' => 90 - rad2deg($zenith), 'azimuth' => fmod($azimuth + 360, 360)];
    }

    /**
     * Sunrise and sunset of the local calendar day of $day. Null in polar day or night.
     *
     * @return array{sunrise: DateTimeImmutable, sunset: DateTimeImmutable}|null in UTC
     */
    public static function times(DateTimeImmutable $day, float $latitude, float $longitude, string $timezone): ?array
    {
        $zone = new DateTimeZone($timezone);
        $local = $day->setTimezone($zone);
        $midnightUtc = new DateTimeImmutable($local->format('Y-m-d') . ' 00:00:00', new DateTimeZone('UTC'));
        $noonUtc = $midnightUtc->modify('+12 hours');
        [$declination, $equationOfTime] = self::orbit($noonUtc);

        $lat = deg2rad($latitude);
        $dec = deg2rad($declination);
        $cosHourAngle = (cos(deg2rad(90 - self::HORIZON)) / (cos($lat) * cos($dec))) - (tan($lat) * tan($dec));
        if ($cosHourAngle < -1.0 || $cosHourAngle > 1.0) {
            return null;
        }
        $hourAngle = rad2deg(acos($cosHourAngle));
        $solarNoon = 720 - (4 * $longitude) - $equationOfTime;

        return [
            'sunrise' => self::at($midnightUtc, $solarNoon - (4 * $hourAngle)),
            'sunset' => self::at($midnightUtc, $solarNoon + (4 * $hourAngle)),
        ];
    }

    private static function at(DateTimeImmutable $midnightUtc, float $minutes): DateTimeImmutable
    {
        return $midnightUtc->modify(sprintf('+%d seconds', (int) round($minutes * 60)));
    }

    /**
     * Declination and equation of time (minutes) at a moment.
     *
     * @return array{float, float}
     */
    private static function orbit(DateTimeImmutable $time): array
    {
        $julianDay = ($time->getTimestamp() / 86_400) + 2_440_587.5;
        $century = ($julianDay - 2_451_545) / 36_525;

        $meanLongitude = fmod(280.46646 + ($century * (36_000.76983 + ($century * 0.0003032))), 360);
        $meanAnomaly = 357.52911 + ($century * (35_999.05029 - (0.0001537 * $century)));
        $eccentricity = 0.016708634 - ($century * (0.000042037 + (0.0000001267 * $century)));
        $anomaly = deg2rad($meanAnomaly);
        $centre =
            (sin($anomaly) * (1.914602 - ($century * (0.004817 + (0.000014 * $century)))))
            + (sin(2 * $anomaly) * (0.019993 - (0.000101 * $century)))
            + (sin(3 * $anomaly) * 0.000289);
        $omega = deg2rad(125.04 - (1934.136 * $century));
        $apparentLongitude = deg2rad($meanLongitude + $centre - 0.00569 - (0.00478 * sin($omega)));
        $obliquity = deg2rad(
            23
            + ((26 + ((21.448 - ($century * (46.815 + ($century * (0.00059 - ($century * 0.001813)))))) / 60)) / 60)
            + (0.00256 * cos($omega)),
        );
        $declination = rad2deg(asin(sin($obliquity) * sin($apparentLongitude)));

        $y = tan($obliquity / 2) ** 2;
        $longitude = deg2rad($meanLongitude);
        $equationOfTime =
            4
            * rad2deg(
                ($y * sin(2 * $longitude)) - (2 * $eccentricity * sin($anomaly))
                    + (4 * $eccentricity * $y * sin($anomaly) * cos(2 * $longitude))
                    - (0.5 * $y * $y * sin(4 * $longitude))
                - (1.25 * $eccentricity * $eccentricity * sin(2 * $anomaly)),
            );

        return [$declination, $equationOfTime];
    }
}
