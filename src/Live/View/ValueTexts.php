<?php

declare(strict_types=1);

namespace App\Live\View;

use App\Live\Model\ChargingStatus;
use App\Live\Model\Departure;
use App\Live\Model\SolarNow;
use App\Live\Model\Weather;
use App\Live\Rule\Wording;
use DateTimeImmutable;
use DateTimeZone;

/**
 * The four values at the bottom of the page (docs/PLAN.md section 1 and 7) as finished German text, so the Twig shell
 * and React print the same and never compute anything themselves. Missing or stale data says so instead of showing an
 * old number as current (docs/PLAN.md 5.1).
 */
final class ValueTexts
{
    public const string NO_DATA = 'keine aktuellen Daten';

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
     * Bahnhof: the next departure that is not gone yet.
     *
     * @param list<Departure>|null $departures null when the trains are stale
     *
     * @return array{label: string, value: string, detail: string}
     */
    public static function station(?array $departures, DateTimeImmutable $now, string $timezone): array
    {
        if (null === $departures) {
            return [
                'label' => 'Bahnhof',
                'value' => self::NO_DATA,
                'detail' => 'Züge erscheinen wieder mit neuen Daten',
            ];
        }
        foreach ($departures as $departure) {
            if ($departure->time() < $now) {
                continue;
            }
            $time = $departure->planned->setTimezone(new DateTimeZone($timezone))->format('H:i');
            $train = sprintf('%s nach %s', $departure->type, Wording::place($departure->destination));
            $detail = match (true) {
                $departure->canceled => $train . ', fällt aus',
                $departure->delayMin > 0 => sprintf('%s, %s später', $train, Wording::minutes($departure->delayMin)),
                default => $train . ', pünktlich',
            };

            return ['label' => 'Bahnhof', 'value' => $time, 'detail' => $detail];
        }

        return ['label' => 'Bahnhof', 'value' => 'kein Zug', 'detail' => 'in den nächsten Stunden'];
    }

    /**
     * Dächer: estimated solar power of the town; when stale, the last value with its time.
     *
     * @return array{label: string, value: string, detail: string}
     */
    public static function roofs(?SolarNow $solar, bool $stale, string $timezone): array
    {
        if (null === $solar || null === $solar->pvKw) {
            return [
                'label' => 'Dächer',
                'value' => null === $solar ? self::NO_DATA : '–',
                'detail' => 'Solarstrom, geschätzt',
            ];
        }
        $glow = $solar->glow();
        $detail = match (true) {
            $stale => sprintf(
                'Stand %s Uhr, geschätzt',
                $solar->timestamp->setTimezone(new DateTimeZone($timezone))->format('H:i'),
            ),
            null === $glow => 'Solarstrom, geschätzt',
            default => sprintf('Solarstrom, geschätzt, %d %% der Leistung', (int) round($glow * 100)),
        };

        return ['label' => 'Dächer', 'value' => self::number($solar->pvKw) . ' kW', 'detail' => $detail];
    }

    /**
     * Ladesäulen: free points among those that report a state, and how many report nothing (docs/PLAN.md 5.4).
     *
     * @return array{label: string, value: string, detail: string}
     */
    public static function charging(?ChargingStatus $charging): array
    {
        if (null === $charging) {
            return ['label' => 'Ladesäulen', 'value' => self::NO_DATA, 'detail' => 'alle Säulen grau'];
        }
        $known = $charging->available() + $charging->occupied();
        $value = 0 === $known ? 'kein Status' : sprintf('%d von %d frei', $charging->available(), $known);
        $silent = $charging->withoutStatus();
        $detail = match ($silent) {
            0 => 'alle Ladepunkte melden ihren Status',
            1 => 'ein Ladepunkt meldet keinen Status',
            default => sprintf('%d Ladepunkte melden keinen Status', $silent),
        };

        return ['label' => 'Ladesäulen', 'value' => $value, 'detail' => $detail];
    }

    /**
     * Himmel: temperature and weather; without fresh data the sun times, which are computed.
     *
     * @return array{label: string, value: string, detail: string}
     */
    public static function sky(
        ?Weather $weather,
        ?DateTimeImmutable $sunrise,
        ?DateTimeImmutable $sunset,
        string $timezone,
    ): array {
        if (null === $weather) {
            $sun =
                null === $sunrise || null === $sunset
                    ? ''
                    : sprintf(
                        'Sonne %s bis %s Uhr',
                        $sunrise->setTimezone(new DateTimeZone($timezone))->format('H:i'),
                        $sunset->setTimezone(new DateTimeZone($timezone))->format('H:i'),
                    );

            return ['label' => 'Himmel', 'value' => self::NO_DATA, 'detail' => $sun];
        }
        $temperature = str_replace('-', '−', number_format($weather->temperature, 1, ',', '.'));
        $words = self::WEATHER[$weather->weatherCode] ?? 'Wetter unbekannt';

        return [
            'label' => 'Himmel',
            'value' => $temperature . ' °C',
            'detail' => sprintf('%s, Wind %s km/h', Wording::capitalized($words), self::number($weather->windSpeed)),
        ];
    }

    private static function number(float $value): string
    {
        return number_format($value, 0, ',', '.');
    }
}
