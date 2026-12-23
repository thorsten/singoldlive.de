<?php

declare(strict_types=1);

namespace App\Live\Model;

use App\Live\Source\Json;
use DateTimeImmutable;
use DateTimeInterface;

/**
 * Current model weather from Open-Meteo for the town centre (docs/PLAN.md 3.3). Model values, not a station.
 */
final readonly class Weather
{
    private const array SNOW_CODES = [71, 73, 75, 77, 85, 86];
    private const array RAIN_CODES = [51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99];

    public function __construct(
        public DateTimeImmutable $time,
        public float $temperature,
        public int $weatherCode,
        public float $cloudCover,
        public float $precipitation,
        public float $snowfall,
        public ?float $snowDepth,
        public float $windSpeed,
        public float $windDirection,
        public ?float $visibility,
        public bool $isDay,
    ) {}

    /**
     * @param array<array-key, mixed> $data
     */
    public static function fromPayload(array $data): self
    {
        return new self(
            Json::requireTime($data, 'time'),
            Json::requireFloat($data, 'temperature'),
            (int) Json::requireFloat($data, 'weatherCode'),
            Json::requireFloat($data, 'cloudCover'),
            Json::requireFloat($data, 'precipitation'),
            Json::float($data['snowfall'] ?? null) ?? 0.0,
            Json::float($data['snowDepth'] ?? null),
            Json::requireFloat($data, 'windSpeed'),
            Json::requireFloat($data, 'windDirection'),
            Json::float($data['visibility'] ?? null),
            Json::requireBool($data, 'isDay'),
        );
    }

    /** It snows: fresh snow in the last interval or a snow weather code (WMO 71–77, 85, 86) */
    public function isSnowing(): bool
    {
        return $this->snowfall > 0.0 || in_array($this->weatherCode, self::SNOW_CODES, true);
    }

    /**
     * What the radar sees falls as snow: Open-Meteo reports snowfall, or it is not warmer than 0 °C there. The radar
     * cannot tell rain from snow; the limit of 0 °C is our own rule (docs/DECISIONS.md).
     */
    public function isFrozen(): bool
    {
        return $this->isSnowing() || $this->temperature <= 0.0;
    }

    /** WMO codes for drizzle, rain, freezing rain, showers and thunderstorms */
    public function isRainCode(): bool
    {
        return in_array($this->weatherCode, self::RAIN_CODES, true);
    }

    /** Any WMO code that says something falls */
    public function isPrecipitationCode(): bool
    {
        return $this->isRainCode() || in_array($this->weatherCode, self::SNOW_CODES, true);
    }

    /**
     * @return array<string, scalar|null>
     */
    public function toPayload(): array
    {
        return [
            'time' => $this->time->format(DateTimeInterface::ATOM),
            'temperature' => $this->temperature,
            'weatherCode' => $this->weatherCode,
            'cloudCover' => $this->cloudCover,
            'precipitation' => $this->precipitation,
            'snowfall' => $this->snowfall,
            'snowDepth' => $this->snowDepth,
            'windSpeed' => $this->windSpeed,
            'windDirection' => $this->windDirection,
            'visibility' => $this->visibility,
            'isDay' => $this->isDay,
        ];
    }
}
