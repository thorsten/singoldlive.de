<?php

declare(strict_types=1);

namespace App\Tests\Functional\Live;

use App\Tests\Support\SourceResponses;

/**
 * The forecast for the evening in GET /api/live (docs/DECISIONS.md, 02.01.2027).
 */
final class EveningWeatherTest extends LiveTestCase
{
    /**
     * The block "hourly" is self-made (SourceResponses::hourlyForecast()), not a forecast of Open-Meteo. The clock
     * stands at 18:17 local time: the hour of 18:00 is over and stays in the list.
     */
    public function testLiveNamesTheWeatherOfTheEveningByTheHour(): void
    {
        $this->boot(new SourceResponses(['https://open-meteo.test/v1/forecast' => SourceResponses::hourlyForecast()]));
        $this->cron('live');
        $evening = $this->json('/api/live')['weather']['evening'];

        static::assertSame(
            [
                '2026-12-22T17:00:00+00:00',
                '2026-12-22T18:00:00+00:00',
                '2026-12-22T19:00:00+00:00',
                '2026-12-22T20:00:00+00:00',
                '2026-12-22T21:00:00+00:00',
                '2026-12-22T22:00:00+00:00',
                '2026-12-22T23:00:00+00:00',
            ],
            array_column($evening, 'time'),
        );
        static::assertSame(
            [
                'time' => '2026-12-22T17:00:00+00:00',
                'temperature' => -1.7,
                'weatherCode' => 3,
                'cloudCover' => 17.0,
                'precipitation' => 0.1,
                'snowfall' => 0.0,
                'windSpeed' => 10.0,
                'windDirection' => 270.0,
            ],
            $evening[0],
        );
    }

    public function testLiveHasNoEveningWithoutHours(): void
    {
        $this->boot();
        $this->cron('live');
        static::assertSame([], $this->json('/api/live')['weather']['evening'], 'The real answer has no hours');
    }

    public function testTheEveningGoesWithStaleWeather(): void
    {
        $this->boot(new SourceResponses(['https://open-meteo.test/v1/forecast' => SourceResponses::hourlyForecast()]));
        $this->cron('live');
        $this->clock->modify('+110 minutes');
        $live = $this->json('/api/live');

        static::assertTrue($live['weather']['stale']);
        static::assertSame([], $live['weather']['evening']);
    }
}
