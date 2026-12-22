<?php

declare(strict_types=1);

namespace App\Live\Rule;

use App\Live\Model\LiveState;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * Rules 3 to 5 of docs/PLAN.md 5.5 (weather, sun, charging), each on its own: a headline if the rule applies, else null. Thresholds come from
 * the config, texts are German and only state what the numbers on the page carry.
 */
final readonly class HeadlineRules
{
    /**
     * @param array{heavy_rain_mm: float, solar_full_percent: float, ...} $config
     */
    public function __construct(
        #[Autowire('%app.headline%')]
        private array $config,
    ) {}

    /** Rule 3: snow or heavy rain */
    public function weather(LiveState $state): ?Headline
    {
        $weather = $state->weather;
        if (null === $weather) {
            return null;
        }
        if ($weather->isSnowing()) {
            return $this->headline(HeadlineSelector::WEATHER, 'snow', 'Es schneit in Schwabmünchen.', $state);
        }
        if ($weather->precipitation >= $this->config['heavy_rain_mm']) {
            return $this->headline(HeadlineSelector::WEATHER, 'rain', 'Es regnet kräftig in Schwabmünchen.', $state);
        }

        return null;
    }

    /** Rule 4: solar power covers the consumption on paper */
    public function solar(LiveState $state): ?Headline
    {
        $share = $state->solar?->selfSufficiencyNow;
        if (null === $share || $share < $this->config['solar_full_percent']) {
            return null;
        }

        return $this->headline(
            HeadlineSelector::SOLAR,
            'solar-full',
            'Die Sonne versorgt gerade die ganze Stadt.',
            $state,
        );
    }

    /** Rule 5: every charging point that reports a state is taken */
    public function charging(LiveState $state): ?Headline
    {
        if (true !== $state->charging?->allOccupied()) {
            return null;
        }

        return $this->headline(
            HeadlineSelector::CHARGING,
            'charging-full',
            'Alle gemeldeten Ladepunkte sind belegt.',
            $state,
        );
    }

    private function headline(int $rule, string $key, string $text, LiveState $state): Headline
    {
        return new Headline($rule, $key, $text, $state->now);
    }
}
