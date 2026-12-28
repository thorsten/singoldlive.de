<?php

declare(strict_types=1);

namespace App\Live\Rule;

use App\Entity\Event;
use App\Live\Model\LiveState;
use App\Live\Model\Warning;

/**
 * The entries of "Gerade passiert" for official weather warnings (docs/PLAN.md 5.6). Pure: no database, no clock.
 */
final class WarningEvents
{
    public const string START = 'warning_start';
    public const string END = 'warning_end';

    /**
     * One entry when an official weather warning begins to hold and one when it ends. Both follow from the times of
     * the warning itself and are stored once (dedupe key), like sunrise and sunset: the cron builds the state "before"
     * seconds ahead of the fetch, so a comparison of two states would miss both.
     *
     * - Begin: a warning of a fresh fetch is in force. The key is the event and its start, so an update that carries
     *   the same warning on is not new.
     * - End: a warning of the last fetch, however old, has run out by its own time; or a fresh fetch no longer lists a
     *   warning that was in force (withdrawn). Not while another warning about the same event carries on. A source
     *   that hangs ends nothing: then we do not know.
     *
     * @return list<Event>
     */
    public static function detect(LiveState $previous, LiveState $current, string $timezone): array
    {
        return [...self::begun($current, $timezone), ...self::ended($previous, $current)];
    }

    /**
     * @return list<Event>
     */
    private static function begun(LiveState $current, string $timezone): array
    {
        $now = $current->now;
        $events = [];
        foreach ($current->warnings?->running($now) ?? [] as $warning) {
            $start = $warning->start();
            $time = $start ?? $now;
            $events[] = new Event(
                self::START,
                $time,
                'warning-start:' . sha1($warning->subject() . '|' . ($start?->format('c') ?? '')),
                [
                    'headline' => $warning->headline,
                    'period' => WarningWording::period($warning, $time, $timezone),
                ],
            );
        }

        return $events;
    }

    /**
     * @return list<Event>
     */
    private static function ended(LiveState $previous, LiveState $current): array
    {
        $now = $current->now;
        $events = [];
        $running = $current->knownWarnings?->running($now) ?? [];
        $listed = null === $current->warnings
            ? null
            : array_map(static fn(Warning $warning): string => $warning->identifier, $current->warnings->warnings);
        $seen = [];
        foreach ([
            ...($previous->knownWarnings->warnings ?? []),
            ...($current->knownWarnings->warnings ?? []),
        ] as $warning) {
            if (array_key_exists($warning->identifier, $seen) || !$warning->hasStarted($now)) {
                continue;
            }
            $seen[$warning->identifier] = true;
            $expired = $warning->isExpired($now);
            $withdrawn = !$expired && null !== $listed && !in_array($warning->identifier, $listed, true);
            $carriedOn = array_any(
                $running,
                static fn(Warning $other): bool => (
                    $other->identifier !== $warning->identifier
                    && $other->subject() === $warning->subject()
                ),
            );
            if ($carriedOn || !$expired && !$withdrawn) {
                continue;
            }
            $events[] = new Event(
                self::END,
                $expired && null !== $warning->expires ? $warning->expires : $now,
                'warning-end:' . sha1($warning->identifier),
                ['headline' => $warning->headline],
            );
        }

        return $events;
    }
}
