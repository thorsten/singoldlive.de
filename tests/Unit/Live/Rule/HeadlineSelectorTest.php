<?php

declare(strict_types=1);

namespace App\Tests\Unit\Live\Rule;

use App\Live\Model\LiveState;
use App\Live\Rule\Headline;
use App\Live\Rule\HeadlineRules;
use App\Live\Rule\HeadlineSelector;
use App\Live\Rule\TrainHeadlines;
use App\Tests\Support\States;
use PHPUnit\Framework\TestCase;

final class HeadlineSelectorTest extends TestCase
{
    private function selector(): HeadlineSelector
    {
        return new HeadlineSelector(
            new TrainHeadlines([
                'cancel_window_minutes' => 20,
                'arrival_seconds' => 90,
                'delay_minutes' => 5,
                'morning_until_hour' => 12,
            ], 'Europe/Berlin'),
            new HeadlineRules(['heavy_rain_mm' => 2.5, 'rain_soon_minutes' => 30, 'solar_full_share' => 1.0]),
            120,
        );
    }

    public function testCanceledTrainWinsOverEverything(): void
    {
        $state = new LiveState(
            States::at('2026-12-22 06:45'),
            States::board(
                States::departure('2026-12-22 06:50', delayMin: 6),
                States::departure('2026-12-22 07:00', canceled: true),
            ),
            States::solar(5000.0, 1.2),
            States::charging(0, 3, liveAt: States::at('2026-12-22 06:45')),
            States::weather(snowfall: 0.5),
        );

        $headline = $this->selector()->select($state);

        static::assertSame(HeadlineSelector::CANCELED, $headline->rule);
        static::assertSame('Der 07:00 nach Augsburg fällt aus.', $headline->text);
        static::assertSame('Zug 07:00 nach Augsburg fällt aus', $headline->short);
    }

    public function testCanceledTrainOutsideTheWindowDoesNotCount(): void
    {
        $state = new LiveState(
            States::at('2026-12-22 06:30'),
            States::board(States::departure('2026-12-22 07:00', canceled: true)),
        );

        static::assertSame(HeadlineSelector::TIME_OF_DAY, $this->selector()->select($state)->rule);
    }

    public function testLateTrainPullingIn(): void
    {
        // Planned 07:00, six minutes late: expected 07:06, so at 07:05 it pulls in
        $state = new LiveState(
            States::at('2026-12-22 07:05'),
            States::board(States::departure('2026-12-22 07:00', delayMin: 6)),
        );

        $headline = $this->selector()->select($state);

        static::assertSame(HeadlineSelector::ARRIVING_LATE, $headline->rule);
        static::assertSame('Der 07:00 nach Augsburg rollt ein. Sechs Minuten zu spät.', $headline->text);
        static::assertSame('Zug 07:00 nach Augsburg rollt ein, sechs Minuten zu spät', $headline->short);
    }

    public function testLateTrainStillAwayIsNoArrival(): void
    {
        $state = new LiveState(
            States::at('2026-12-22 07:00'),
            States::board(States::departure('2026-12-22 07:00', delayMin: 6)),
        );

        $headline = $this->selector()->select($state);

        static::assertSame(HeadlineSelector::TIME_OF_DAY, $headline->rule);
        static::assertSame('Der nächste Zug nach Augsburg kommt in sechs Minuten.', $headline->text);
        static::assertSame('Nächster Zug nach Augsburg in sechs Minuten', $headline->short);
    }

    public function testSnowAndHeavyRain(): void
    {
        $now = States::at('2026-12-22 12:00');

        static::assertSame(
            'Es schneit in Schwabmünchen.',
            $this->selector()->select(new LiveState($now, weather: States::weather(code: 73)))->text,
        );
        static::assertSame(
            'Es regnet kräftig in Schwabmünchen.',
            $this->selector()->select(new LiveState($now, weather: States::weather(precipitation: 3.0)))->text,
        );
        static::assertSame(
            HeadlineSelector::TIME_OF_DAY,
            $this->selector()->select(new LiveState($now, weather: States::weather(precipitation: 0.4)))->rule,
        );
    }

    public function testSolarCoversTheTown(): void
    {
        $now = States::at('2026-12-22 12:00');

        $full = $this->selector()->select(new LiveState($now, solar: States::solar(9000.0, 1.04)));
        static::assertSame('Die Sonne versorgt gerade die ganze Stadt.', $full->text);
        static::assertSame('Sonne versorgt gerade die ganze Stadt', $full->short);

        static::assertSame(
            HeadlineSelector::TIME_OF_DAY,
            $this->selector()->select(new LiveState($now, solar: States::solar(9000.0, 0.999)))->rule,
        );
        static::assertSame(
            HeadlineSelector::TIME_OF_DAY,
            $this->selector()->select(new LiveState($now, solar: States::solar(9000.0, null)))->rule,
        );
    }

    public function testAllChargingPointsTaken(): void
    {
        $now = States::at('2026-12-22 12:00');

        static::assertSame(
            'Alle gemeldeten Ladepunkte sind belegt.',
            $this->selector()->select(new LiveState($now, charging: States::charging(0, 2, 4, $now)))->text,
        );
        // Nothing reports a state: no claim about occupation
        static::assertSame(
            HeadlineSelector::TIME_OF_DAY,
            $this->selector()->select(new LiveState($now, charging: States::charging(0, 0, 4, $now)))->rule,
        );
        // The live state is older than 30 minutes, or the source names no time for it: no claim either
        $old = States::charging(0, 2, 4, $now->modify('-31 minutes'));
        static::assertSame(
            HeadlineSelector::TIME_OF_DAY,
            $this->selector()->select(new LiveState($now, charging: $old))->rule,
        );
        static::assertSame(
            HeadlineSelector::TIME_OF_DAY,
            $this->selector()->select(new LiveState($now, charging: States::charging(0, 2, 4)))->rule,
        );
    }

    public function testMorningPrefersAugsburgEveningTakesTheNextTrain(): void
    {
        $board = States::board(
            States::departure('2026-12-22 07:10', destination: 'Kempten(Allgäu)Hbf', direction: 'sued'),
            States::departure('2026-12-22 07:12'),
            States::departure('2026-12-22 19:10', destination: 'Buchloe', direction: 'sued', type: 'BRB'),
            States::departure('2026-12-22 19:20'),
        );

        static::assertSame(
            'Der nächste Zug nach Augsburg kommt in zwölf Minuten.',
            $this->selector()->select(new LiveState(States::at('2026-12-22 07:00'), $board))->text,
        );
        static::assertSame(
            'Der nächste Zug nach Buchloe kommt in einer Minute.',
            $this->selector()->select(new LiveState(States::at('2026-12-22 19:09'), $board))->text,
        );
        static::assertSame(
            'Der nächste Zug nach Augsburg kommt in 70 Minuten.',
            $this->selector()->select(
                new LiveState(States::at('2026-12-22 18:10'), States::board(States::departure('2026-12-22 19:20'))),
            )->text,
        );
    }

    public function testWithoutTrains(): void
    {
        $now = States::at('2026-12-22 23:50');

        static::assertSame('Gerade keine aktuellen Zugdaten.', $this->selector()->select(new LiveState($now))->text);
        static::assertSame(
            'In den nächsten Stunden fährt kein Zug ab Schwabmünchen.',
            $this->selector()->select(new LiveState($now, States::board()))->text,
        );
        static::assertSame(
            'Der Zug nach Augsburg steht am Bahnsteig.',
            $this->selector()->select(
                new LiveState(States::at('2026-12-22 07:12'), States::board(States::departure('2026-12-22 07:12'))),
            )->text,
        );
    }

    public function testHeadlineStaysTwoMinutesWhileItsBasisHolds(): void
    {
        $selector = $this->selector();
        $board = States::board(States::departure('2026-12-22 12:30'));
        $first = $selector->select(
            new LiveState(States::at('2026-12-22 12:00'), $board, solar: States::solar(9000.0, 1.01)),
        );
        static::assertSame(HeadlineSelector::SOLAR, $first->rule);

        // One minute later snow starts: rule 3 would win, but the solar line is younger than two minutes and still true
        $kept = $selector->select(
            new LiveState(
                States::at('2026-12-22 12:01'),
                $board,
                solar: States::solar(9000.0, 1.01),
                weather: States::weather(snowfall: 0.2),
            ),
            $first,
        );
        static::assertSame(HeadlineSelector::SOLAR, $kept->rule);
        static::assertEquals($first->since, $kept->since);

        // After two minutes the higher rule takes over
        $later = $selector->select(
            new LiveState(
                States::at('2026-12-22 12:02'),
                $board,
                solar: States::solar(9000.0, 1.01),
                weather: States::weather(snowfall: 0.2),
            ),
            $kept,
        );
        static::assertSame(HeadlineSelector::WEATHER, $later->rule);
        static::assertEquals(States::at('2026-12-22 12:02'), $later->since);
    }

    public function testHeadlineGoesAtOnceWhenItsBasisIsGone(): void
    {
        $selector = $this->selector();
        $previous = new Headline(
            HeadlineSelector::SOLAR,
            'solar-full',
            'Die Sonne versorgt gerade die ganze Stadt.',
            States::at('2026-12-22 12:00'),
        );

        $next = $selector->select(
            new LiveState(States::at('2026-12-22 12:00:30'), solar: States::solar(2000.0, 0.4)),
            $previous,
        );

        static::assertSame(HeadlineSelector::TIME_OF_DAY, $next->rule);
    }

    public function testSameBasisKeepsItsSinceButRefreshesTheText(): void
    {
        $selector = $this->selector();
        $board = States::board(States::departure('2026-12-22 12:30'));
        $first = $selector->select(new LiveState(States::at('2026-12-22 12:00'), $board));
        $later = $selector->select(new LiveState(States::at('2026-12-22 12:10'), $board), $first);

        static::assertSame('Der nächste Zug nach Augsburg kommt in 20 Minuten.', $later->text);
        static::assertEquals($first->since, $later->since);
    }

    public function testPayloadRoundTrip(): void
    {
        $headline = new Headline(2, 'late:x', 'Text', States::at('2026-12-22 12:00'), 'Kurz');

        static::assertEquals($headline, Headline::fromPayload($headline->toPayload()));
        // Snapshots from before the short text: the long one stands in
        static::assertSame(
            't',
            Headline::fromPayload([
                'rule' => 1,
                'key' => 'k',
                'text' => 't',
                'since' => '2026-12-22T12:00:00+00:00',
            ])?->short,
        );
        static::assertNull(Headline::fromPayload(['rule' => 'x']));
        static::assertNull(Headline::fromPayload(['rule' => 1, 'key' => 'k', 'text' => 't', 'since' => 'gestern']));
    }
}
