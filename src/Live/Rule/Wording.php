<?php

declare(strict_types=1);

namespace App\Live\Rule;

use App\Live\Model\Departure;
use DateTimeZone;

/**
 * German wording shared by headlines and events: train names, destinations, numbers.
 */
final class Wording
{
    private const array NUMBERS = [
        2 => 'zwei',
        3 => 'drei',
        4 => 'vier',
        5 => 'fünf',
        6 => 'sechs',
        7 => 'sieben',
        8 => 'acht',
        9 => 'neun',
        10 => 'zehn',
        11 => 'elf',
        12 => 'zwölf',
    ];

    /** "Augsburg Hbf" → "Augsburg", "Kempten(Allgäu)Hbf" → "Kempten" */
    public static function place(string $destination): string
    {
        $short = preg_replace('/\s*(\([^)]*\))?\s*Hbf$/u', '', $destination);

        return null === $short || '' === $short ? $destination : $short;
    }

    /** "der 07:00 nach Augsburg", by planned local time; the train type is left out like in the plan's examples */
    public static function train(Departure $departure, string $timezone): string
    {
        return sprintf(
            '%s nach %s',
            $departure->planned->setTimezone(new DateTimeZone($timezone))->format('H:i'),
            self::place($departure->destination),
        );
    }

    /** "eine Minute", "sechs Minuten", "23 Minuten" */
    public static function minutes(int $minutes): string
    {
        return match (true) {
            1 === $minutes => 'eine Minute',
            array_key_exists($minutes, self::NUMBERS) => self::NUMBERS[$minutes] . ' Minuten',
            default => $minutes . ' Minuten',
        };
    }

    /** After "in": "in einer Minute", "in sechs Minuten" */
    public static function inMinutes(int $minutes): string
    {
        return 'in ' . (1 === $minutes ? 'einer Minute' : self::minutes($minutes));
    }

    /** "Regen", "Schnee" or, when no fresh weather names the kind, "Niederschlag" (Precipitation::RAIN, SNOW) */
    public static function precipitation(?string $kind): string
    {
        return match ($kind) {
            'rain' => 'Regen',
            'snow' => 'Schnee',
            default => 'Niederschlag',
        };
    }

    /** First letter upper case, for the start of a sentence */
    public static function capitalized(string $text): string
    {
        return mb_strtoupper(mb_substr($text, 0, 1)) . mb_substr($text, 1);
    }
}
