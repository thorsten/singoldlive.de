<?php

declare(strict_types=1);

namespace App\Live\Source;

use App\Live\Model\Weather;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * Current weather from Open-Meteo for the town centre (docs/PLAN.md 3.3). CC BY 4.0, free for non-commercial use.
 */
class OpenMeteoClient
{
    public const string FIELDS = 'temperature_2m,weather_code,cloud_cover,precipitation,snowfall,snow_depth,wind_speed_10m,wind_direction_10m,visibility,is_day';

    public function __construct(
        private readonly JsonFetcher $fetcher,
        #[Autowire('%app.source.open_meteo%')]
        private readonly string $baseUri,
        #[Autowire('%app.location.latitude%')]
        private readonly float $latitude,
        #[Autowire('%app.location.longitude%')]
        private readonly float $longitude,
    ) {}

    public function current(): Weather
    {
        $data = $this->fetcher->get($this->baseUri . '/v1/forecast', [
            'latitude' => (string) $this->latitude,
            'longitude' => (string) $this->longitude,
            'current' => self::FIELDS,
            'timezone' => 'UTC',
        ]);
        $current = Json::at($data, 'current');
        if (!is_array($current)) {
            throw new SourceException('Open-Meteo: field "current" is missing.');
        }
        $isDay = Json::at($current, 'is_day');

        return Weather::fromPayload([
            'time' => Json::requireString($current, 'time'),
            'temperature' => Json::at($current, 'temperature_2m'),
            'weatherCode' => Json::at($current, 'weather_code'),
            'cloudCover' => Json::at($current, 'cloud_cover'),
            'precipitation' => Json::at($current, 'precipitation'),
            'snowfall' => Json::at($current, 'snowfall'),
            'snowDepth' => Json::at($current, 'snow_depth'),
            'windSpeed' => Json::at($current, 'wind_speed_10m'),
            'windDirection' => Json::at($current, 'wind_direction_10m'),
            'visibility' => Json::at($current, 'visibility'),
            'isDay' => 1 === $isDay || true === $isDay,
        ]);
    }
}
