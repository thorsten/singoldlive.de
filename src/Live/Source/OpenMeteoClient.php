<?php

declare(strict_types=1);

namespace App\Live\Source;

use App\Live\Model\Weather;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * Current weather and the forecast by the hour from Open-Meteo for the town centre (docs/PLAN.md 3.3), in one request.
 * CC BY 4.0, free for non-commercial use.
 */
class OpenMeteoClient
{
    public const string FIELDS = 'temperature_2m,weather_code,cloud_cover,precipitation,snowfall,snow_depth,wind_speed_10m,wind_direction_10m,visibility,is_day';
    public const string HOURLY_FIELDS = 'temperature_2m,weather_code,cloud_cover,precipitation,snowfall,wind_speed_10m,wind_direction_10m';

    /** Two days in UTC: they hold the local evening of today at any time of the local day */
    private const string FORECAST_DAYS = '2';

    public function __construct(
        private readonly JsonFetcher $fetcher,
        #[Autowire('%app.source.open_meteo%')]
        private readonly string $baseUri,
        #[Autowire('%app.location.latitude%')]
        private readonly float $latitude,
        #[Autowire('%app.location.longitude%')]
        private readonly float $longitude,
    ) {}

    /**
     * The query of the request, also for the samples (FetchSamplesCommand).
     *
     * @return array<string, string>
     */
    public static function query(float $latitude, float $longitude): array
    {
        return [
            'latitude' => (string) $latitude,
            'longitude' => (string) $longitude,
            'current' => self::FIELDS,
            'hourly' => self::HOURLY_FIELDS,
            'forecast_days' => self::FORECAST_DAYS,
            'timezone' => 'UTC',
        ];
    }

    public function current(): Weather
    {
        $data = $this->fetcher->get($this->baseUri . '/v1/forecast', self::query($this->latitude, $this->longitude));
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
            'hourly' => self::hourly(Json::at($data, 'hourly')),
        ]);
    }

    /**
     * Open-Meteo sends one list per field; this turns them into one row per hour. Without the block: no rows.
     *
     * @return list<array<string, mixed>>
     */
    private static function hourly(mixed $hourly): array
    {
        $rows = [];
        foreach (Json::listOf(Json::at($hourly, 'time')) as $index => $time) {
            $at = (string) $index;
            $rows[] = [
                'time' => $time,
                'temperature' => Json::at($hourly, 'temperature_2m', $at),
                'weatherCode' => Json::at($hourly, 'weather_code', $at),
                'cloudCover' => Json::at($hourly, 'cloud_cover', $at),
                'precipitation' => Json::at($hourly, 'precipitation', $at),
                'snowfall' => Json::at($hourly, 'snowfall', $at),
                'windSpeed' => Json::at($hourly, 'wind_speed_10m', $at),
                'windDirection' => Json::at($hourly, 'wind_direction_10m', $at),
            ];
        }

        return $rows;
    }
}
