<?php

declare(strict_types=1);

namespace App\Live\View;

use App\Live\Model\ChargingStatus;
use App\Live\Model\Departure;
use App\Live\Model\Precipitation;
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
     * Ladesäulen: free points among all points, as Singoldstrom counts them, then what the others are: taken, out of
     * service, or without a state (not current or none at all; the view "Ladesäulen" tells these two apart). Is the
     * live state of Singoldstrom older than 30 minutes, only the number of points is left (docs/PLAN.md 5.4).
     *
     * @return array{label: string, value: string, detail: string}
     */
    public static function charging(?ChargingStatus $charging, DateTimeImmutable $now): array
    {
        if (null === $charging) {
            return ['label' => 'Ladesäulen', 'value' => self::NO_DATA, 'detail' => 'alle Säulen grau'];
        }
        $points = $charging->totals->chargePoints;
        $all = 1 === $points ? '1 Ladepunkt' : sprintf('%d Ladepunkte', $points);
        $live = $charging->live($now);
        if (null === $live) {
            return ['label' => 'Ladesäulen', 'value' => $all, 'detail' => 'Status gerade nicht abrufbar'];
        }
        $silent = $live->unknown + $live->withoutLive;
        $parts = array_filter([
            0 === $live->occupied ? null : sprintf('%d belegt', $live->occupied),
            0 === $live->outOfService ? null : sprintf('%d außer Betrieb', $live->outOfService),
            0 === $silent ? null : sprintf('%d ohne Status', $silent),
        ]);

        return [
            'label' => 'Ladesäulen',
            // Without a single point that says free or taken, "0 von 27 frei" would claim more than is known
            'value' => 0 === ($live->available + $live->occupied)
                ? $all
                : sprintf('%d von %d frei', $live->available, $points),
            'detail' => [] === $parts ? 'alle Ladepunkte frei' : implode(', ', $parts),
        ];
    }

    /**
     * Himmel: temperature and weather; without fresh data the sun times, which are computed. While the radar is fresh
     * it says whether something falls ($precipitation), so the words never contradict the picture.
     *
     * @return array{label: string, value: string, detail: string}
     */
    public static function sky(
        ?Weather $weather,
        ?DateTimeImmutable $sunrise,
        ?DateTimeImmutable $sunset,
        string $timezone,
        ?Precipitation $precipitation = null,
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
        $words = WeatherWords::of($weather, $precipitation);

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
