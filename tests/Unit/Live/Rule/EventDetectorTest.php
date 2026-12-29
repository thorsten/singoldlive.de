<?php

declare(strict_types=1);

namespace App\Tests\Unit\Live\Rule;

use App\Entity\Event;
use App\Live\Model\LiveState;
use App\Live\Rule\EventDetector;
use App\Live\Rule\EventText;
use App\Tests\Support\States;
use PHPUnit\Framework\TestCase;

final class EventDetectorTest extends TestCase
{
    private function detector(): EventDetector
    {
        return new EventDetector(['delay_minutes' => 5, 'evening_hour' => 18], 'Europe/Berlin', 48.1785, 10.7625);
    }

    /**
     * @param list<Event> $events
     *
     * @return list<string>
     */
    private static function keys(array $events, string ...$skip): array
    {
        return array_values(array_map(
            static fn(Event $event): string => $event->dedupeKey,
            array_filter($events, static fn(Event $event): bool => !in_array($event->type, $skip, true)),
        ));
    }

    public function testDelayedAndCanceledTrains(): void
    {
        $now = States::at('2026-12-22 06:00');
        $current = new LiveState($now, States::board(
            States::departure('2026-12-22 06:30', delayMin: 4),
            States::departure('2026-12-22 06:40', delayMin: 5, number: '1'),
            States::departure('2026-12-22 06:50', canceled: true, number: '2'),
        ));

        $events = $this->detector()->detect(new LiveState($now), $current);

        static::assertSame(
            ['train-delayed:RE-1-202612220540', 'train-canceled:RE-2-202612220550'],
            self::keys($events, EventDetector::SUNRISE, EventDetector::SUNSET),
        );
        static::assertSame('Der RE 06:40 nach Augsburg ist fünf Minuten zu spät.', EventText::text($events[0]));
        static::assertSame('Der RE 06:50 nach Augsburg fällt aus.', EventText::text($events[1]));
    }

    public function testFirstSolarPowerOnlyOnTheChange(): void
    {
        $detector = $this->detector();
        $now = States::at('2026-12-22 08:30');
        $dark = new LiveState($now, solar: States::solar(0.0, at: '2026-12-22 08:25'));
        $light = new LiveState($now, solar: States::solar(12.0, at: '2026-12-22 08:30'));

        $first = $detector->detect($dark, $light);
        static::assertSame(
            ['solar-first:2026-12-22'],
            self::keys($first, EventDetector::SUNRISE, EventDetector::SUNSET),
        );
        static::assertSame('Die ersten Solardächer liefern Strom.', EventText::text($first[0]));

        // Collector starts at noon: no "first power"
        static::assertSame([], self::keys($detector->detect(new LiveState($now), $light), EventDetector::SUNRISE));
    }

    public function testDailyPeakInTheEvening(): void
    {
        $detector = $this->detector();
        $peak = ['kw' => 8123.4, 'at' => States::at('2026-12-22 12:35')];
        $solar = States::solar(0.0, at: '2026-12-22 18:00');

        $afternoon = $detector->detect(
            new LiveState(States::at('2026-12-22 17:59')),
            new LiveState(States::at('2026-12-22 17:59'), solar: $solar),
            $peak,
        );
        static::assertSame([], self::keys($afternoon, EventDetector::SUNRISE, EventDetector::SUNSET));

        $evening = $detector->detect(
            new LiveState(States::at('2026-12-22 18:05')),
            new LiveState(States::at('2026-12-22 18:05'), solar: $solar),
            $peak,
        );
        static::assertSame(
            ['solar-peak:2026-12-22'],
            self::keys($evening, EventDetector::SUNRISE, EventDetector::SUNSET),
        );
        static::assertSame('Höchstwert des Tages: 8.123 kW Solarstrom um 12:35 Uhr.', EventText::text($evening[0]));
    }

    public function testChargingFullOnTheChange(): void
    {
        $detector = $this->detector();
        $now = States::at('2026-12-22 10:00');
        $full = new LiveState($now, charging: States::charging(0, 3, liveAt: $now));

        $events = $detector->detect(new LiveState($now, charging: States::charging(1, 2, liveAt: $now)), $full);
        static::assertSame(['charging-full:202612220900'], self::keys($events, EventDetector::SUNRISE));
        static::assertSame('Alle gemeldeten Ladepunkte sind belegt.', EventText::text($events[0]));

        static::assertSame([], self::keys($detector->detect($full, $full), EventDetector::SUNRISE));

        // Without a live state of at most 30 minutes nothing is known, so nothing happened
        $old = new LiveState($now, charging: States::charging(0, 3, liveAt: $now->modify('-31 minutes')));
        static::assertSame([], self::keys($detector->detect(new LiveState($now), $old), EventDetector::SUNRISE));
    }

    public function testSnowStartsAndEnds(): void
    {
        $detector = $this->detector();
        $now = States::at('2026-12-22 10:00');
        $dry = new LiveState($now, weather: States::weather(at: '2026-12-22 09:45'));
        $snow = new LiveState($now, weather: States::weather(snowfall: 0.3, at: '2026-12-22 10:00'));

        $start = $detector->detect($dry, $snow);
        static::assertSame(['snow_start:202612220900'], self::keys($start, EventDetector::SUNRISE));
        static::assertSame('Es beginnt zu schneien.', EventText::text($start[0]));

        $end = $detector->detect($snow, new LiveState($now, weather: States::weather(at: '2026-12-22 10:15')));
        static::assertSame(['snow_end:202612220915'], self::keys($end, EventDetector::SUNRISE));
        static::assertSame('Es hat aufgehört zu schneien.', EventText::text($end[0]));

        static::assertSame([], self::keys($detector->detect(new LiveState($now), $snow), EventDetector::SUNRISE));
    }

    public function testSunriseAndSunsetOnceTheyHappened(): void
    {
        $detector = $this->detector();

        static::assertSame(
            [],
            $detector->detect(
                new LiveState(States::at('2026-12-22 07:00')),
                new LiveState(States::at('2026-12-22 07:00')),
            ),
        );

        $noon = $detector->detect(
            new LiveState(States::at('2026-12-22 12:00')),
            new LiveState(States::at('2026-12-22 12:00')),
        );
        static::assertSame(['sunrise:2026-12-22'], self::keys($noon));
        static::assertMatchesRegularExpression('/^Sonnenaufgang um 08:0\d Uhr\.$/', EventText::text($noon[0]));

        $night = $detector->detect(
            new LiveState(States::at('2026-12-22 22:00')),
            new LiveState(States::at('2026-12-22 22:00')),
        );
        static::assertSame(['sunrise:2026-12-22', 'sunset:2026-12-22'], self::keys($night));
        static::assertMatchesRegularExpression('/^Sonnenuntergang um 16:2\d Uhr\.$/', EventText::text($night[1]));
        static::assertSame('sunset', EventText::view($night[1])['type']);
    }

    public function testUnknownTypeFallsBackToItsName(): void
    {
        static::assertSame('mystery', EventText::text(new Event('mystery', States::at('2026-12-22 12:00'), 'k', [])));
    }
}
