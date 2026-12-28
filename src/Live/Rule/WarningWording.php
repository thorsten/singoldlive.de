<?php

declare(strict_types=1);

namespace App\Live\Rule;

use App\Live\Model\Warning;
use DateTimeImmutable;
use DateTimeZone;

/**
 * German wording around a weather warning: until when it holds or from when. Only our own words; the texts of the
 * Deutscher Wetterdienst stay as they are.
 */
final class WarningWording
{
    private const array WEEKDAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];

    /** "bis 18:00 Uhr", "bis Dienstag 04:00 Uhr", or for a warning that has not begun "ab 00:00 Uhr" */
    public static function period(Warning $warning, DateTimeImmutable $now, string $timezone): string
    {
        $start = $warning->start();
        if (null !== $start && !$warning->hasStarted($now)) {
            return 'ab ' . self::moment($start, $now, $timezone);
        }

        return null === $warning->expires
            ? 'ohne genanntes Ende'
            : 'bis ' . self::moment($warning->expires, $now, $timezone);
    }

    /** "Gültig von Montag, 28.12.2026, 18:00 Uhr bis Dienstag, 29.12.2026, 04:00 Uhr." */
    public static function validity(Warning $warning, string $timezone): string
    {
        $start = $warning->start();
        $end = $warning->expires;

        return match (true) {
            null !== $start && null !== $end => sprintf(
                'Gültig von %s bis %s.',
                self::full($start, $timezone),
                self::full($end, $timezone),
            ),
            null !== $start => sprintf('Gültig ab %s, ohne genanntes Ende.', self::full($start, $timezone)),
            null !== $end => sprintf('Gültig bis %s.', self::full($end, $timezone)),
            default => 'Ohne genannte Gültigkeit.',
        };
    }

    /** "18:00 Uhr" on the day of $now, "Dienstag 04:00 Uhr" within six days, else "05.01. 04:00 Uhr" */
    private static function moment(DateTimeImmutable $time, DateTimeImmutable $now, string $timezone): string
    {
        $zone = new DateTimeZone($timezone);
        $local = $time->setTimezone($zone);
        $today = $now->setTimezone($zone);
        $clock = $local->format('H:i') . ' Uhr';
        if ($local->format('Y-m-d') === $today->format('Y-m-d')) {
            return $clock;
        }
        $days = (int) $today->setTime(0, 0)->diff($local->setTime(0, 0))->format('%r%a');

        return $days >= -6 && $days <= 6
            ? self::WEEKDAYS[(int) $local->format('w')] . ' ' . $clock
            : $local->format('d.m.') . ' ' . $clock;
    }

    private static function full(DateTimeImmutable $time, string $timezone): string
    {
        $local = $time->setTimezone(new DateTimeZone($timezone));

        return sprintf('%s, %s Uhr', self::WEEKDAYS[(int) $local->format('w')], $local->format('d.m.Y, H:i'));
    }
}
