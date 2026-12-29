<?php

declare(strict_types=1);

namespace App\Live\Rule;

use App\Live\Model\LiveState;
use App\Live\Model\Warning;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * Rules 1 and 4 to 7 of docs/PLAN.md 5.5 (weather warning, weather, radar, sun, charging), each on its own: a headline if the rule applies, else null. Thresholds come from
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
        #[Autowire('%app.warnings.headline_severity%')]
        private string $warningSeverity = 'Severe',
        #[Autowire('%app.timezone%')]
        private string $timezone = 'Europe/Berlin',
    ) {}

    /**
     * Rule 1: an official weather warning of at least the configured severity holds or is announced. The line is the
     * headline of the Deutscher Wetterdienst as it came, followed by until when or from when.
     */
    public function warning(LiveState $state): ?Headline
    {
        $threshold = Warning::LEVELS[$this->warningSeverity] ?? 3;
        foreach ($state->warnings?->valid($state->now) ?? [] as $warning) {
            if ($warning->level() < $threshold) {
                continue;
            }
            $line = sprintf(
                '%s, %s',
                $warning->headline,
                WarningWording::period($warning, $state->now, $this->timezone),
            );

            return $this->headline(
                HeadlineSelector::WARNING,
                'warning:' . $warning->identifier,
                $line . '.',
                $state,
                $line,
            );
        }

        return null;
    }

    /**
     * Rule 4: snow or heavy rain. Whether and how hard it falls says the radar while it is fresh, else Open-Meteo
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

    /** Rule 5: by the radar, precipitation starts within rain_soon_minutes */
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

    /** Rule 6: solar power covers the consumption on paper */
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

    /** Rule 7: every charging point that reports a current state is taken */
    public function charging(LiveState $state): ?Headline
    {
        if (true !== $state->charging?->allOccupied($state->now)) {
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
