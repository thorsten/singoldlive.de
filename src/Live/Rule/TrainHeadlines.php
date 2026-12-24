<?php

declare(strict_types=1);

namespace App\Live\Rule;

use App\Live\Model\Departure;
use App\Live\Model\LiveState;
use DateTimeZone;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * Rules 1, 2 and 7 of docs/PLAN.md 5.5 (trains), each on its own: a headline if the rule applies, else null. Thresholds come from
 * the config, texts are German and only state what the numbers on the page carry.
 */
final readonly class TrainHeadlines
{
    /**
     * @param array{cancel_window_minutes: int, arrival_seconds: int, delay_minutes: int, morning_until_hour: int, ...} $config
     */
    public function __construct(
        #[Autowire('%app.headline%')]
        private array $config,
        #[Autowire('%app.timezone%')]
        private string $timezone,
    ) {}

    /** Rule 1: the next train within the window is canceled */
    public function canceled(LiveState $state): ?Headline
    {
        $until = $state->now->getTimestamp() + ($this->config['cancel_window_minutes'] * 60);
        foreach ($state->trains->departures ?? [] as $departure) {
            $planned = $departure->planned->getTimestamp();
            if (!$departure->canceled || $planned < $state->now->getTimestamp() || $planned > $until) {
                continue;
            }

            return $this->headline(
                HeadlineSelector::CANCELED,
                'canceled:' . $departure->key(),
                sprintf('Der %s fällt aus.', Wording::train($departure, $this->timezone)),
                $state,
                sprintf('Zug %s fällt aus', Wording::train($departure, $this->timezone)),
            );
        }

        return null;
    }

    /** Rule 2: a train is pulling in or standing at the platform, at least delay_minutes late */
    public function arrivingLate(LiveState $state): ?Headline
    {
        foreach ($state->trains->departures ?? [] as $departure) {
            if (
                $departure->canceled
                || $departure->delayMin < $this->config['delay_minutes']
                || !$this->atStation($departure, $state)
            ) {
                continue;
            }

            return $this->headline(
                HeadlineSelector::ARRIVING_LATE,
                'late:' . $departure->key(),
                sprintf(
                    'Der %s rollt ein. %s zu spät.',
                    Wording::train($departure, $this->timezone),
                    Wording::capitalized(Wording::minutes($departure->delayMin)),
                ),
                $state,
                sprintf(
                    'Zug %s rollt ein, %s zu spät',
                    Wording::train($departure, $this->timezone),
                    Wording::minutes($departure->delayMin),
                ),
            );
        }

        return null;
    }

    /** Rule 6: the next train; in the morning the next one to Augsburg */
    public function timeOfDay(LiveState $state): Headline
    {
        if (null === $state->trains) {
            return $this->headline(
                HeadlineSelector::TIME_OF_DAY,
                'no-data',
                'Gerade keine aktuellen Zugdaten.',
                $state,
                'Gerade keine aktuellen Zugdaten',
            );
        }
        $morning =
            (int) $state->now->setTimezone(new DateTimeZone($this->timezone))->format('G')
            < $this->config['morning_until_hour'];
        $next = $this->nextDeparture($state, $morning ? 'augsburg' : null) ?? $this->nextDeparture($state, null);
        if (null === $next) {
            return $this->headline(
                HeadlineSelector::TIME_OF_DAY,
                'none',
                'In den nächsten Stunden fährt kein Zug ab Schwabmünchen.',
                $state,
                'In den nächsten Stunden kein Zug',
            );
        }
        $seconds = $next->time()->getTimestamp() - $state->now->getTimestamp();
        $place = Wording::place($next->destination);
        $text = $seconds <= 0
            ? sprintf('Der Zug nach %s steht am Bahnsteig.', $place)
            : sprintf('Der nächste Zug nach %s kommt %s.', $place, Wording::inMinutes((int) ceil($seconds / 60)));
        $short = $seconds <= 0
            ? sprintf('Zug nach %s steht am Bahnsteig', $place)
            : sprintf('Nächster Zug nach %s %s', $place, Wording::inMinutes((int) ceil($seconds / 60)));

        return $this->headline(HeadlineSelector::TIME_OF_DAY, 'next:' . $next->key(), $text, $state, $short);
    }

    private function nextDeparture(LiveState $state, ?string $direction): ?Departure
    {
        $best = null;
        foreach ($state->trains->departures ?? [] as $departure) {
            if (
                $departure->canceled
                || $departure->time() < $state->now
                || null !== $direction && $departure->direction !== $direction
            ) {
                continue;
            }
            if (null === $best || $departure->time() < $best->time()) {
                $best = $departure;
            }
        }

        return $best;
    }

    /** From arrival_seconds before the departure time until the departure (docs/PLAN.md 5.2) */
    private function atStation(Departure $departure, LiveState $state): bool
    {
        $left = $departure->time()->getTimestamp() - $state->now->getTimestamp();

        return $left >= 0 && $left <= $this->config['arrival_seconds'];
    }

    private function headline(int $rule, string $key, string $text, LiveState $state, string $short): Headline
    {
        return new Headline($rule, $key, $text, $state->now, $short);
    }
}
