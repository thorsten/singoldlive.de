<?php

declare(strict_types=1);

namespace App\Tests\Unit\Live\Rule;

use App\Entity\Event;
use App\Live\Model\LiveState;
use App\Live\Model\Warning;
use App\Live\Model\WarningSet;
use App\Live\Rule\EventDetector;
use App\Live\Rule\EventText;
use App\Live\Rule\HeadlineRules;
use App\Live\Rule\HeadlineSelector;
use App\Live\Rule\TrainHeadlines;
use App\Live\Rule\WarningWording;
use App\Tests\Support\BuiltWarnings;
use App\Tests\Support\States;
use PHPUnit\Framework\TestCase;

/**
 * Headline rule 1, the events and the wording around weather warnings. The warnings are self-made (BuiltWarnings).
 */
final class WarningRulesTest extends TestCase
{
    private const string ZONE = 'Europe/Berlin';

    /**
     * @param array<array-key, mixed> ...$warnings
     */
    private static function set(array ...$warnings): WarningSet
    {
        return WarningSet::fromAnswer(BuiltWarnings::answer(...$warnings));
    }

    private function selector(string $threshold = 'Severe'): HeadlineSelector
    {
        return new HeadlineSelector(
            new TrainHeadlines([
                'cancel_window_minutes' => 20,
                'arrival_seconds' => 90,
                'delay_minutes' => 5,
                'morning_until_hour' => 12,
            ], self::ZONE),
            new HeadlineRules(
                ['heavy_rain_mm' => 2.5, 'rain_soon_minutes' => 30, 'solar_full_share' => 1.0],
                $threshold,
                self::ZONE,
            ),
            120,
        );
    }

    private function detector(): EventDetector
    {
        return new EventDetector(['delay_minutes' => 5, 'evening_hour' => 18], self::ZONE, 48.1785, 10.7625);
    }

    /**
     * @param list<Event> $events
     *
     * @return list<string>
     */
    private static function texts(array $events): array
    {
        return array_values(array_map(
            EventText::text(...),
            array_filter($events, static fn(Event $event): bool => in_array(
                $event->type,
                [EventDetector::WARNING_START, EventDetector::WARNING_END],
                true,
            )),
        ));
    }

    public function testASevereWarningLeadsBeforeACanceledTrain(): void
    {
        // 18:17 local time on Tuesday, 22.12.2026
        $state = new LiveState(
            States::at('2026-12-22 18:17'),
            States::board(States::departure('2026-12-22 18:26', canceled: true)),
            warnings: self::set(BuiltWarnings::warning(), BuiltWarnings::severe()),
        );

        $headline = $this->selector()->select($state);

        static::assertSame(HeadlineSelector::WARNING, $headline->rule);
        static::assertSame(1, $headline->rule);
        static::assertSame('Amtliche UNWETTERWARNUNG vor ORKANARTIGEN BÖEN, bis Mittwoch 04:00 Uhr.', $headline->text);
        static::assertSame('Amtliche UNWETTERWARNUNG vor ORKANARTIGEN BÖEN, bis Mittwoch 04:00 Uhr', $headline->short);
        static::assertSame('warning:2.49.0.0.276.0.DWD.PVW.1798562400000.built-storm-1', $headline->key);
    }

    public function testBelowTheThresholdTheHeadlineStaysAsItIs(): void
    {
        $state = new LiveState(
            States::at('2026-12-22 18:17'),
            States::board(States::departure('2026-12-22 18:26', canceled: true)),
            warnings: self::set(BuiltWarnings::warning(), BuiltWarnings::warning([
                'IDENTIFIER' => 'snow',
                'SEVERITY' => 'Moderate',
            ])),
        );

        static::assertSame(HeadlineSelector::CANCELED, $this->selector()->select($state)->rule);
        // The threshold comes from the config
        static::assertSame(HeadlineSelector::WARNING, $this->selector('Moderate')->select($state)->rule);
    }

    public function testASevereWarningThatBeginsLaterSaysFromWhen(): void
    {
        $state = new LiveState(
            States::at('2026-12-22 18:17'),
            warnings: self::set(BuiltWarnings::severe(['ONSET' => '2026-12-22T23:00:00Z'])),
        );

        static::assertSame(
            'Amtliche UNWETTERWARNUNG vor ORKANARTIGEN BÖEN, ab Mittwoch 00:00 Uhr.',
            $this->selector()->select($state)->text,
        );
    }

    public function testExpiredOrUnknownWarningsNeverMakeTheHeadline(): void
    {
        $expired = new LiveState(States::at('2026-12-23 04:00'), warnings: self::set(BuiltWarnings::severe()));
        $unknown = new LiveState(States::at('2026-12-22 18:17'));

        static::assertSame(HeadlineSelector::TIME_OF_DAY, $this->selector()->select($expired)->rule);
        static::assertSame(HeadlineSelector::TIME_OF_DAY, $this->selector()->select($unknown)->rule);
    }

    public function testPeriodWording(): void
    {
        $warning = self::set(BuiltWarnings::warning())->warnings[0];
        $at = States::at(...);

        static::assertSame('bis Mittwoch 04:00 Uhr', WarningWording::period(
            $warning,
            $at('2026-12-22 18:17'),
            self::ZONE,
        ));
        static::assertSame('bis 04:00 Uhr', WarningWording::period($warning, $at('2026-12-23 00:30'), self::ZONE));
        static::assertSame('ab 18:00 Uhr', WarningWording::period($warning, $at('2026-12-22 12:00'), self::ZONE));
        static::assertSame('ab Dienstag 18:00 Uhr', WarningWording::period(
            $warning,
            $at('2026-12-21 12:00'),
            self::ZONE,
        ));
        static::assertSame('ab 22.12. 18:00 Uhr', WarningWording::period(
            $warning,
            $at('2026-12-10 12:00'),
            self::ZONE,
        ));
        static::assertSame('Gültig von Dienstag, 22.12.2026, 18:00 Uhr bis Mittwoch, 23.12.2026, 04:00 Uhr.', WarningWording::validity(
            $warning,
            self::ZONE,
        ));

        $open = self::set(BuiltWarnings::warning(['EXPIRES' => null]))->warnings[0];
        static::assertSame('ohne genanntes Ende', WarningWording::period($open, $at('2026-12-22 18:17'), self::ZONE));
        static::assertSame('Gültig ab Dienstag, 22.12.2026, 18:00 Uhr, ohne genanntes Ende.', WarningWording::validity(
            $open,
            self::ZONE,
        ));
        $noStart = new Warning('x', 'Actual', 'Alert', 'Minor', 'H', expires: $at('2026-12-23 04:00'));
        static::assertSame('Gültig bis Mittwoch, 23.12.2026, 04:00 Uhr.', WarningWording::validity(
            $noStart,
            self::ZONE,
        ));
        static::assertSame('Ohne genannte Gültigkeit.', WarningWording::validity(
            new Warning('x', 'Actual', 'Alert', 'Minor', 'H'),
            self::ZONE,
        ));
    }

    /** The state the store builds: a fresh fetch is both "warnings" and "knownWarnings", a stale one only the latter */
    private static function state(string $local, ?WarningSet $set, bool $fresh = true): LiveState
    {
        return new LiveState(States::at($local), warnings: $fresh ? $set : null, knownWarnings: $set);
    }

    /**
     * @param list<Event> $events
     *
     * @return list<Event>
     */
    private static function ofType(array $events, string $type): array
    {
        return array_values(array_filter($events, static fn(Event $event): bool => $type === $event->type));
    }

    public function testOneEntryAtTheBeginningAndOneAtTheEnd(): void
    {
        $detector = $this->detector();
        $set = self::set(BuiltWarnings::warning());

        // Announced, not yet in force: no entry
        static::assertSame(
            [],
            self::texts($detector->detect(
                self::state('2026-12-22 17:55', $set),
                self::state('2026-12-22 17:55', $set),
            )),
        );

        // In force from 18:00. The cron builds "before" seconds ahead of the fetch: both states are at 18:00
        $start = $detector->detect(self::state('2026-12-22 18:00', $set), self::state('2026-12-22 18:00', $set));
        static::assertSame(['Neu: Amtliche WARNUNG vor WINDBÖEN, bis Mittwoch 04:00 Uhr.'], self::texts($start));
        $event = self::ofType($start, EventDetector::WARNING_START)[0];
        static::assertSame('2026-12-22T17:00:00+00:00', $event->occurredAt->format(DATE_ATOM));
        static::assertLessThanOrEqual(120, strlen($event->dedupeKey));

        // While it holds: the same case with the same key, stored once
        $later = $detector->detect(self::state('2026-12-22 20:00', $set), self::state('2026-12-22 20:00', $set));
        static::assertSame(
            [$event->dedupeKey],
            array_map(
                static fn(Event $again): string => $again->dedupeKey,
                self::ofType($later, EventDetector::WARNING_START),
            ),
        );
        static::assertSame([], self::ofType($later, EventDetector::WARNING_END));

        // Run out at 04:00; the fetch at 04:00 no longer lists it, the state before still knows it
        $end = $detector->detect(self::state('2026-12-23 04:00', $set), self::state('2026-12-23 04:00', self::set()));
        static::assertSame(['Nicht mehr gültig: Amtliche WARNUNG vor WINDBÖEN.'], self::texts($end));
        $ended = self::ofType($end, EventDetector::WARNING_END)[0];
        static::assertSame('2026-12-23T03:00:00+00:00', $ended->occurredAt->format(DATE_ATOM));
        static::assertSame(
            'warning-end:' . sha1('2.49.0.0.276.0.DWD.PVW.1798562400000.built-wind-1'),
            $ended->dedupeKey,
        );

        // The same if the source still lists it
        static::assertSame(
            ['Nicht mehr gültig: Amtliche WARNUNG vor WINDBÖEN.'],
            self::texts($detector->detect(
                self::state('2026-12-23 04:00', $set),
                self::state('2026-12-23 04:00', $set),
            )),
        );
    }

    public function testAWithdrawnWarningEndsWhenItIsGone(): void
    {
        $events = $this->detector()->detect(
            self::state('2026-12-22 20:00', self::set(BuiltWarnings::warning())),
            self::state('2026-12-22 20:00', self::set()),
        );

        static::assertSame(['Nicht mehr gültig: Amtliche WARNUNG vor WINDBÖEN.'], self::texts($events));
        static::assertEquals(
            States::at('2026-12-22 20:00'),
            self::ofType($events, EventDetector::WARNING_END)[0]->occurredAt,
        );
    }

    public function testAnUpdateIsNeitherAnEndNorABeginning(): void
    {
        $detector = $this->detector();
        $update = BuiltWarnings::warning([
            'IDENTIFIER' => 'wind-update',
            'MSGTYPE' => 'Update',
            'SENT' => '2026-12-22T18:50:00Z',
            'EXPIRES' => '2026-12-23T06:00:00Z',
        ]);
        $first = self::set(BuiltWarnings::warning());
        // The cleaned set of the next fetch holds only the update
        $second = self::set(BuiltWarnings::warning(), $update);

        $before = $detector->detect(self::state('2026-12-22 19:55', $first), self::state('2026-12-22 19:55', $first));
        $after = $detector->detect(self::state('2026-12-22 20:00', $first), self::state('2026-12-22 20:00', $second));

        static::assertSame(
            [],
            self::ofType($after, EventDetector::WARNING_END),
            'The predecessor is carried on, not over',
        );
        static::assertSame(
            self::ofType($before, EventDetector::WARNING_START)[0]->dedupeKey,
            self::ofType($after, EventDetector::WARNING_START)[0]->dedupeKey,
            'Same event, same start: the same case, stored once',
        );
    }

    public function testAHangingSourceEndsNothingButAWarningRunsOutByItself(): void
    {
        $detector = $this->detector();
        $set = self::set(BuiltWarnings::warning());

        // The source hangs: the warning is not "over", we just do not know. And nothing begins
        static::assertSame(
            [],
            self::texts($detector->detect(
                self::state('2026-12-22 20:20', $set, fresh: false),
                self::state('2026-12-22 20:20', $set, fresh: false),
            )),
        );
        // But it has run out by its own time, although the source still hangs
        static::assertSame(
            ['Nicht mehr gültig: Amtliche WARNUNG vor WINDBÖEN.'],
            self::texts($detector->detect(
                self::state('2026-12-23 04:20', $set, fresh: false),
                self::state('2026-12-23 04:20', $set, fresh: false),
            )),
        );
        // Nothing known at all
        static::assertSame(
            [],
            self::texts($detector->detect(
                self::state('2026-12-22 20:00', null),
                self::state('2026-12-22 20:00', null),
            )),
        );
    }
}
