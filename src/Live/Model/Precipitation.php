<?php

declare(strict_types=1);

namespace App\Live\Model;

use App\Live\Radar\RainOutlook;
use DateTimeImmutable;

/**
 * One truth for "does it fall in the town, and how hard": the radar while it is fresh, else the weather model of
 * Open-Meteo (data/raw/regen/AUFTRAG.md). Picture, value, headline and events all ask here, so they never contradict
 * each other. The radar cannot tell rain from snow: the kind always comes from Open-Meteo.
 */
final readonly class Precipitation
{
    public const string RAIN = 'rain';
    public const string SNOW = 'snow';
    /** The radar sees precipitation, but there is no fresh weather to name its kind */
    public const string UNKNOWN = 'unknown';

    /**
     * @param string            $kind of what falls, or of what would fall
     * @param float             $mmH  mm per hour; from Open-Meteo the last quarter of an hour times four
     * @param DateTimeImmutable $time time of the radar image or of the weather model
     */
    public function __construct(
        public bool $falling,
        public string $kind,
        public float $mmH,
        public bool $fromRadar,
        public DateTimeImmutable $time,
    ) {}

    public static function of(?RainOutlook $rain, ?Weather $weather): ?self
    {
        $kind = match (true) {
            null === $weather => self::UNKNOWN,
            $weather->isFrozen() => self::SNOW,
            default => self::RAIN,
        };
        if (null !== $rain) {
            return new self(RainOutlook::FALLING === $rain->state, $kind, $rain->nowMmH, true, $rain->frameTime);
        }
        if (null === $weather) {
            return null;
        }
        $falling = $weather->isSnowing() || $weather->precipitation > 0.0 || $weather->isRainCode();

        return new self($falling, $kind, $weather->precipitation * 4, false, $weather->time);
    }

    public function snowing(): bool
    {
        return $this->falling && self::SNOW === $this->kind;
    }

    public function raining(): bool
    {
        return $this->falling && self::RAIN === $this->kind;
    }
}
