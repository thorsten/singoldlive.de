<?php

declare(strict_types=1);

namespace App\Live\View;

use App\Live\Model\Precipitation;
use App\Live\Model\Weather;

/**
 * The weather in German words for the value "Himmel".
 */
final class WeatherWords
{
    /** WMO weather codes as Open-Meteo sends them */
    private const array WEATHER = [
        0 => 'klar',
        1 => 'überwiegend klar',
        2 => 'teils bewölkt',
        3 => 'bedeckt',
        45 => 'Nebel',
        48 => 'Nebel mit Reif',
        51 => 'leichter Nieselregen',
        53 => 'Nieselregen',
        55 => 'starker Nieselregen',
        56 => 'gefrierender Nieselregen',
        57 => 'gefrierender Nieselregen',
        61 => 'leichter Regen',
        63 => 'Regen',
        65 => 'starker Regen',
        66 => 'gefrierender Regen',
        67 => 'gefrierender Regen',
        71 => 'leichter Schneefall',
        73 => 'Schneefall',
        75 => 'starker Schneefall',
        77 => 'Schneegriesel',
        80 => 'Regenschauer',
        81 => 'Regenschauer',
        82 => 'heftige Regenschauer',
        85 => 'Schneeschauer',
        86 => 'starke Schneeschauer',
        95 => 'Gewitter',
        96 => 'Gewitter mit Hagel',
        99 => 'Gewitter mit Hagel',
    ];

    /**
     * The weather in words. From the radar: light below 2.5 mm per hour, heavy from 10 on (the steps the DWD uses for
     * rain). If the weather model names precipitation but the radar shows none, only the clouds are named.
     */
    public static function of(Weather $weather, ?Precipitation $precipitation): string
    {
        if (null === $precipitation || !$precipitation->fromRadar) {
            return self::WEATHER[$weather->weatherCode] ?? 'Wetter unbekannt';
        }
        if ($precipitation->falling) {
            $what = Precipitation::SNOW === $precipitation->kind ? 'Schneefall' : 'Regen';

            return match (true) {
                $precipitation->mmH < 2.5 => 'leichter ' . $what,
                $precipitation->mmH >= 10.0 => 'starker ' . $what,
                default => $what,
            };
        }
        if ($weather->isPrecipitationCode()) {
            return $weather->cloudCover >= 80.0 ? 'bedeckt' : 'bewölkt';
        }

        return self::WEATHER[$weather->weatherCode] ?? 'Wetter unbekannt';
    }
}
