<?php

declare(strict_types=1);

namespace App\Live\Rule;

use App\Live\Model\LiveState;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * Rules 3 to 6 of docs/PLAN.md 5.5 (weather, radar, sun, charging), each on its own: a headline if the rule applies, else null. Thresholds come from
 * the config, texts are German and only state what the numbers on the page carry.
 */
final readonly class HeadlineRules
{
    /**
     * @param array{heavy_rain_mm: float, rain_soon_minutes: int, solar_full_share: float, ...} $config
     */
    public function __construct(
        #[Autowire('%app.headline%')]
        private array $config,
    ) {}

    /**
     * Rule 3: snow or heavy rain. Whether and how hard it falls says the radar while it is fresh, else Open-Meteo
     * (LiveState::precipitation()); heavy_rain_mm is per quarter of an hour, so times four per hour.
     */
    public function weather(LiveState $state): ?Headline
    {
        $precipitation = $state->precipitation();
        if (null === $precipitation) {
            return null;
        }
        if ($precipitation->snowing()) {
            return $this->headline(
                HeadlineSelector::WEATHER,
                'snow',
                'Es schneit in Schwabmünchen.',
                $state,
                'Es schneit',
            );
        }
        if ($precipitation->raining() && $precipitation->mmH >= ($this->config['heavy_rain_mm'] * 4)) {
            return $this->headline(
                HeadlineSelector::WEATHER,
                'rain',
                'Es regnet kräftig in Schwabmünchen.',
                $state,
                'Es regnet kräftig',
            );
        }

        return null;
    }

    /** Rule 4: by the radar, precipitation starts within rain_soon_minutes */
    public function rainSoon(LiveState $state): ?Headline
    {
        $minutes = $state->rain?->minutesUntilStart($state->now);
        if (null === $minutes || $minutes > $this->config['rain_soon_minutes']) {
            return null;
        }

        return $this->headline(
            HeadlineSelector::RAIN_SOON,
            'rain-soon',
            sprintf('%s in etwa %d Minuten.', Wording::precipitation($state->precipitation()?->kind), $minutes),
            $state,
            sprintf('%s in etwa %d Minuten', Wording::precipitation($state->precipitation()?->kind), $minutes),
        );
    }

    /** Rule 5: solar power covers the consumption on paper */
    public function solar(LiveState $state): ?Headline
    {
        $share = $state->solar?->selfSufficiencyNow;
        if (null === $share || $share < $this->config['solar_full_share']) {
            return null;
        }

        return $this->headline(
            HeadlineSelector::SOLAR,
            'solar-full',
            'Die Sonne versorgt gerade die ganze Stadt.',
            $state,
            'Sonne versorgt gerade die ganze Stadt',
        );
    }

    /** Rule 6: every charging point that reports a state is taken */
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
            'Alle gemeldeten Ladepunkte belegt',
        );
    }

    private function headline(int $rule, string $key, string $text, LiveState $state, string $short): Headline
    {
        return new Headline($rule, $key, $text, $state->now, $short);
    }
}
