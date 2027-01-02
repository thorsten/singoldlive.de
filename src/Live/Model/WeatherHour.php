<?php

declare(strict_types=1);

namespace App\Live\Model;

use App\Live\Source\Json;
use DateTimeImmutable;
use DateTimeInterface;

/**
 * One hour of the forecast from Open-Meteo for the town centre (docs/PLAN.md 3.3). Model values. Temperature, weather
 * code, cloud cover and wind hold at $time; precipitation and snowfall are the sums of the hour before it.
 */
final readonly class WeatherHour
{
    public function __construct(
        public DateTimeImmutable $time,
        public float $temperature,
        public int $weatherCode,
        public float $cloudCover,
        public float $precipitation,
        public float $snowfall,
        public float $windSpeed,
        public float $windDirection,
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
            Json::requireFloat($data, 'windSpeed'),
            Json::requireFloat($data, 'windDirection'),
        );
    }

    /**
     * @return array<string, scalar>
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
            'windSpeed' => $this->windSpeed,
            'windDirection' => $this->windDirection,
        ];
    }
}
