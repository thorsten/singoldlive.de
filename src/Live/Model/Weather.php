<?php

declare(strict_types=1);

namespace App\Live\Model;

use App\Live\Source\Json;
use App\Live\Source\SourceException;
use DateTimeImmutable;
use DateTimeInterface;
use DateTimeZone;

/**
 * Current model weather from Open-Meteo for the town centre (docs/PLAN.md 3.3). Model values, not a station. $hourly is
 * the forecast of the same model by the hour, empty when the answer had none.
 */
final readonly class Weather
{
    private const array SNOW_CODES = [71, 73, 75, 77, 85, 86];
    private const array RAIN_CODES = [51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99];

    /** The evening runs from 18:00 to 24:00 local time, both ends included (docs/DECISIONS.md) */
    public const int EVENING_FROM_HOUR = 18;
    public const int EVENING_TO_HOUR = 24;

    /**
     * @param list<WeatherHour> $hourly
     */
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
        public array $hourly = [],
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
            self::hours($data['hourly'] ?? null),
        );
    }

    /**
     * Hours without a time or a value are left out: the forecast never takes the current weather down with it.
     *
     * @return list<WeatherHour>
     */
    private static function hours(mixed $rows): array
    {
        $hours = [];
        foreach (Json::listOf($rows) as $row) {
            if (!is_array($row)) {
                continue;
            }
            try {
                $hours[] = WeatherHour::fromPayload($row);
            } catch (SourceException) {
                continue;
            }
        }

        return $hours;
    }

    /**
     * The forecast hours of this evening: 18:00 to 24:00 on the day of $now in $zone, also those already over.
     *
     * @return list<WeatherHour>
     */
    public function evening(DateTimeImmutable $now, DateTimeZone $zone): array
    {
        $from = $now->setTimezone($zone)->setTime(self::EVENING_FROM_HOUR, 0);
        $to = $from->setTime(self::EVENING_TO_HOUR, 0);

        return array_values(array_filter(
            $this->hourly,
            static fn(WeatherHour $hour): bool => $hour->time >= $from && $hour->time <= $to,
        ));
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
     * @return array<string, mixed>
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
            'hourly' => array_map(static fn(WeatherHour $hour): array => $hour->toPayload(), $this->hourly),
        ];
    }
}
