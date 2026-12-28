<?php

declare(strict_types=1);

namespace App\Live\Rule;

use App\Live\Model\LiveState;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * Picks the headline after docs/PLAN.md 5.5: fixed order, the first rule that applies wins (TrainHeadlines, HeadlineRules). A headline stays at least
 * min_seconds, unless its basis no longer holds. Pure: same state, same answer.
 */
final readonly class HeadlineSelector
{
    public const int WARNING = 1;
    public const int CANCELED = 2;
    public const int ARRIVING_LATE = 3;
    public const int WEATHER = 4;
    public const int RAIN_SOON = 5;
    public const int SOLAR = 6;
    public const int CHARGING = 7;
    public const int TIME_OF_DAY = 8;

    public function __construct(
        private TrainHeadlines $trains,
        private HeadlineRules $rules,
        #[Autowire('%app.headline_min_seconds%')]
        private int $minSeconds,
    ) {}

    public function select(LiveState $state, ?Headline $previous = null): Headline
    {
        $next = $this->first($state);

        if (null === $previous || $previous->key === $next->key) {
            return null === $previous
                ? $next
                : new Headline($next->rule, $next->key, $next->text, $previous->since, $next->short);
        }
        $age = $state->now->getTimestamp() - $previous->since->getTimestamp();
        if ($age >= $this->minSeconds) {
            return $next;
        }
        // Younger than the minimum: keep it while its basis still holds, with a fresh text
        $again = $this->rule($previous->rule, $state);

        return null !== $again && $again->key === $previous->key
            ? new Headline($again->rule, $again->key, $again->text, $previous->since, $again->short)
            : $next;
    }

    private function first(LiveState $state): Headline
    {
        foreach ([
            self::WARNING,
            self::CANCELED,
            self::ARRIVING_LATE,
            self::WEATHER,
            self::RAIN_SOON,
            self::SOLAR,
            self::CHARGING,
        ] as $rule) {
            $headline = $this->rule($rule, $state);
            if (null !== $headline) {
                return $headline;
            }
        }

        return $this->trains->timeOfDay($state);
    }

    private function rule(int $rule, LiveState $state): ?Headline
    {
        return match ($rule) {
            self::WARNING => $this->rules->warning($state),
            self::CANCELED => $this->trains->canceled($state),
            self::ARRIVING_LATE => $this->trains->arrivingLate($state),
            self::WEATHER => $this->rules->weather($state),
            self::RAIN_SOON => $this->rules->rainSoon($state),
            self::SOLAR => $this->rules->solar($state),
            self::CHARGING => $this->rules->charging($state),
            default => $this->trains->timeOfDay($state),
        };
    }
}
