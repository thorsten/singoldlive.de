<?php

declare(strict_types=1);

namespace App\Live\View;

use App\Live\Model\Precipitation;
use App\Live\Radar\RainOutlook;
use App\Live\Rule\Wording;
use DateTimeImmutable;
use DateTimeZone;

/**
 * The outlook of the radar as one German sentence for the view "Himmel". Times are on the five-minute grid of the
 * images and always said with "etwa": the forecast only moves the measured rain onwards.
 */
final class RainTexts
{
    public static function sentence(RainOutlook $rain, ?string $kind, DateTimeImmutable $now, string $timezone): string
    {
        $what = Wording::precipitation($kind);
        $clock = static fn(DateTimeImmutable $time): string => $time->setTimezone(new DateTimeZone($timezone))->format(
            'H:i',
        );

        if (RainOutlook::FALLING === $rain->state) {
            $falls = match ($kind) {
                Precipitation::RAIN => 'Es regnet',
                Precipitation::SNOW => 'Es schneit',
                default => 'Es fällt Niederschlag',
            };

            return null === $rain->endsAt
                ? sprintf('%s in Schwabmünchen, laut Radar auch noch um %s Uhr.', $falls, $clock($rain->horizon))
                : sprintf('%s in Schwabmünchen, laut Radar bis etwa %s Uhr.', $falls, $clock($rain->endsAt));
        }
        if (RainOutlook::COMING === $rain->state) {
            $start = sprintf('%s in etwa %d Minuten', $what, $rain->minutesUntilStart($now) ?? 5);

            return null === $rain->endsAt
                ? $start . '.'
                : sprintf('%s, laut Radar bis etwa %s Uhr.', $start, $clock($rain->endsAt));
        }
        // Dry: said only as far as the images reach and at most for the hour a start would be named for
        $hour = $now->modify('+55 minutes');

        return $rain->horizon >= $hour
            ? 'Laut Radar kein Niederschlag in der nächsten Stunde.'
            : sprintf('Laut Radar kein Niederschlag bis etwa %s Uhr.', $clock($rain->horizon));
    }
}
