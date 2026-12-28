<?php

declare(strict_types=1);

namespace App\Live\Rule;

use App\Entity\Event;
use DateTimeInterface;

/**
 * German lines for "Gerade passiert" (docs/PLAN.md 5.6), built only from the data stored with the event.
 */
final class EventText
{
    public static function text(Event $event): string
    {
        $data = $event->data;
        $train = sprintf(
            'Der %s %s nach %s',
            (string) ($data['type'] ?? ''),
            (string) ($data['time'] ?? ''),
            (string) ($data['destination'] ?? ''),
        );

        return match ($event->type) {
            EventDetector::TRAIN_CANCELED => $train . ' fällt aus.',
            EventDetector::TRAIN_DELAYED => sprintf(
                '%s ist %s zu spät.',
                $train,
                Wording::minutes(is_int($data['delayMin'] ?? null) ? $data['delayMin'] : 0),
            ),
            EventDetector::SOLAR_FIRST => 'Die ersten Solardächer liefern Strom.',
            EventDetector::SOLAR_PEAK => sprintf(
                'Höchstwert des Tages: %s kW Solarstrom um %s Uhr.',
                number_format((float) ($data['kw'] ?? 0), 0, ',', '.'),
                (string) ($data['time'] ?? ''),
            ),
            EventDetector::CHARGING_FULL => 'Alle gemeldeten Ladepunkte sind belegt.',
            EventDetector::SNOW_START => 'Es beginnt zu schneien.',
            EventDetector::SNOW_END => 'Es hat aufgehört zu schneien.',
            EventDetector::SUNRISE => sprintf('Sonnenaufgang um %s Uhr.', (string) ($data['time'] ?? '')),
            EventDetector::SUNSET => sprintf('Sonnenuntergang um %s Uhr.', (string) ($data['time'] ?? '')),
            EventDetector::WARNING_START => sprintf(
                'Neu: %s, %s.',
                (string) ($data['headline'] ?? ''),
                (string) ($data['period'] ?? ''),
            ),
            EventDetector::WARNING_END => sprintf('Nicht mehr gültig: %s.', (string) ($data['headline'] ?? '')),
            default => $event->type,
        };
    }

    /**
     * @return array{type: string, occurredAt: string, text: string}
     */
    public static function view(Event $event): array
    {
        return [
            'type' => $event->type,
            'occurredAt' => $event->occurredAt->format(DateTimeInterface::ATOM),
            'text' => self::text($event),
        ];
    }
}
