<?php

declare(strict_types=1);

namespace App\Tests\Unit\Live\Radar;

use App\Entity\Event;
use App\Live\Model\LiveState;
use App\Live\Model\Precipitation;
use App\Live\Radar\RainOutlook;
use App\Live\Rule\EventDetector;
use App\Live\Rule\HeadlineRules;
use App\Live\Rule\HeadlineSelector;
use App\Live\Rule\TrainHeadlines;
use App\Live\View\RainTexts;
use App\Live\View\ValueTexts;
use App\Tests\Support\States;
use PHPUnit\Framework\TestCase;

/**
 * One truth (data/raw/regen/AUFTRAG.md): while the radar is fresh it says whether and how hard it falls in the town,
 * for value, headline and events alike; without it Open-Meteo does, as before. The kind, rain or snow, always comes
 * from Open-Meteo (trap 5). Self-made states.
 */
final class OneTruthTest extends TestCase
{
    private const string ZONE = 'Europe/Berlin';

    private function selector(): HeadlineSelector
    {
        return new HeadlineSelector(
            new TrainHeadlines([
                'cancel_window_minutes' => 20,
                'arrival_seconds' => 90,
                'delay_minutes' => 5,
                'morning_until_hour' => 12,
            ], self::ZONE),
            new HeadlineRules(['heavy_rain_mm' => 2.5, 'rain_soon_minutes' => 30, 'solar_full_share' => 1.0]),
            120,
        );
    }

    private static function state(?RainOutlook $rain, ?\App\Live\Model\Weather $weather): LiveState
    {
        return new LiveState(States::at('2026-12-22 12:00'), weather: $weather, rain: $rain);
    }

    /** Trap 5: the radar does not tell rain from snow */
    public function testTheKindComesFromOpenMeteo(): void
    {
        $falling = States::rain(RainOutlook::FALLING, 1.2);

        // 4 °C, overcast: rain
        $rain = Precipitation::of($falling, States::weather(temperature: 4.0));
        static::assertSame(Precipitation::RAIN, $rain?->kind);
        static::assertTrue($rain->raining());
        static::assertFalse($rain->snowing());
        // Open-Meteo reports snowfall at 1 °C: snow
        static::assertSame(Precipitation::SNOW, Precipitation::of($falling, States::weather(snowfall: 0.2))?->kind);
        static::assertSame(Precipitation::SNOW, Precipitation::of($falling, States::weather(code: 73))?->kind);
        // No snowfall reported, but not warmer than 0 °C: snow
        $snow = Precipitation::of($falling, States::weather(temperature: 0.0));
        static::assertTrue($snow?->snowing());
        static::assertSame(Precipitation::RAIN, Precipitation::of($falling, States::weather(temperature: 0.1))?->kind);
        // No fresh weather: something falls, the kind is unknown
        $unknown = Precipitation::of($falling, null);
        static::assertSame(Precipitation::UNKNOWN, $unknown?->kind);
        static::assertTrue($unknown->falling);
        static::assertFalse($unknown->raining());
        static::assertFalse($unknown->snowing());
    }

    public function testTheRadarDecidesWhileItIsThere(): void
    {
        // Open-Meteo reports snowfall, the radar is dry: nothing falls
        $dry = Precipitation::of(States::rain(), States::weather(0.3, 0.2, 73));
        static::assertFalse($dry?->falling);
        static::assertTrue($dry->fromRadar);
        static::assertSame(0.0, $dry->mmH);

        // Open-Meteo reports nothing, the radar 1.2 mm per hour
        $wet = Precipitation::of(States::rain(RainOutlook::FALLING, 1.2), States::weather(temperature: 6.0));
        static::assertTrue($wet?->falling);
        static::assertSame(1.2, $wet->mmH);
        static::assertSame('2026-12-22T11:00:00+00:00', $wet->time->format(DATE_ATOM));

        // Rain that is only coming does not fall yet
        static::assertFalse(Precipitation::of(States::rain(RainOutlook::COMING, 3.0, 20), States::weather())?->falling);
    }

    public function testWithoutRadarOpenMeteoDecidesAsBefore(): void
    {
        static::assertNull(Precipitation::of(null, null));
        static::assertFalse(Precipitation::of(null, States::weather())?->falling);

        // 0.6 mm in the last quarter of an hour are 2.4 mm per hour
        $rain = Precipitation::of(null, States::weather(0.6, temperature: 5.0));
        static::assertTrue($rain?->raining());
        static::assertFalse($rain->fromRadar);
        static::assertSame(2.4, $rain->mmH);
        // A rain code without an amount
        static::assertTrue(Precipitation::of(null, States::weather(code: 61, temperature: 5.0))?->raining());
        static::assertTrue(Precipitation::of(null, States::weather(0.0, 0.2))?->snowing());
    }

    public function testHeadlineForSnowAndHeavyRainFollowsTheRadar(): void
    {
        $selector = $this->selector();

        // Open-Meteo: snowfall. Radar: dry. No snow in the headline
        $dry = $selector->select(self::state(States::rain(), States::weather(0.3, 0.2, 73)));
        static::assertSame(HeadlineSelector::TIME_OF_DAY, $dry->rule);

        // Radar: it falls, Open-Meteo: 0 °C and overcast
        $snow = $selector->select(self::state(
            States::rain(RainOutlook::FALLING, 0.6),
            States::weather(temperature: 0.0),
        ));
        static::assertSame('Es schneit in Schwabmünchen.', $snow->text);

        // Heavy rain from 10 mm per hour on (2.5 mm in a quarter of an hour)
        $light = self::state(States::rain(RainOutlook::FALLING, 9.9), States::weather(temperature: 8.0));
        static::assertSame(HeadlineSelector::TIME_OF_DAY, $selector->select($light)->rule);
        $heavy = self::state(States::rain(RainOutlook::FALLING, 10.0), States::weather(temperature: 8.0));
        static::assertSame('Es regnet kräftig in Schwabmünchen.', $selector->select($heavy)->text);
        static::assertSame(HeadlineSelector::WEATHER, $selector->select($heavy)->rule);

        // Without fresh weather the kind is unknown: no claim about rain
        $unknown = self::state(States::rain(RainOutlook::FALLING, 30.0), null);
        static::assertSame(HeadlineSelector::TIME_OF_DAY, $selector->select($unknown)->rule);

        // Without radar as before: Open-Meteo's snowfall and 2.5 mm of rain make the headline
        static::assertSame(
            'Es schneit in Schwabmünchen.',
            $selector->select(self::state(null, States::weather(0.3, 0.2, 73)))->text,
        );
        static::assertSame(
            'Es regnet kräftig in Schwabmünchen.',
            $selector->select(self::state(null, States::weather(2.5, temperature: 8.0)))->text,
        );
        static::assertSame(
            HeadlineSelector::TIME_OF_DAY,
            $selector->select(self::state(null, States::weather(2.4, temperature: 8.0)))->rule,
        );
    }

    public function testHeadlineNamesPrecipitationThatStartsWithinHalfAnHour(): void
    {
        $selector = $this->selector();
        $soon = static fn(int $minutes, ?\App\Live\Model\Weather $weather) => $selector->select(self::state(
            States::rain(RainOutlook::COMING, 3.0, $minutes),
            $weather,
        ));

        $rain = $soon(18, States::weather(temperature: 6.0));
        static::assertSame(HeadlineSelector::RAIN_SOON, $rain->rule);
        static::assertSame('rain-soon', $rain->key);
        static::assertSame('Regen in etwa 20 Minuten.', $rain->text);
        static::assertSame('Schnee in etwa 20 Minuten.', $soon(22, States::weather(temperature: -2.0))->text);
        static::assertSame('Niederschlag in etwa 10 Minuten.', $soon(10, null)->text);
        // Never less than five minutes
        static::assertSame('Regen in etwa 5 Minuten.', $soon(1, States::weather(temperature: 6.0))->text);
        static::assertSame('Regen in etwa 30 Minuten.', $soon(32, States::weather(temperature: 6.0))->text);
        // 33 minutes are said as 35: too far for the headline
        static::assertSame(HeadlineSelector::TIME_OF_DAY, $soon(33, States::weather(temperature: 6.0))->rule);
    }

    public function testRainSoonStandsRightAfterSnowAndHeavyRainAndBeforeTheSun(): void
    {
        $selector = $this->selector();
        $now = States::at('2026-12-22 12:00');
        $coming = States::rain(RainOutlook::COMING, 3.0, 20);

        $withSun = new LiveState($now, solar: States::solar(5000.0, 1.2), weather: States::weather(), rain: $coming);
        static::assertSame(HeadlineSelector::RAIN_SOON, $selector->select($withSun)->rule);

        $lateTrain = new LiveState(
            $now,
            States::board(States::departure('2026-12-22 11:55', delayMin: 6)),
            weather: States::weather(),
            rain: $coming,
        );
        static::assertSame(HeadlineSelector::ARRIVING_LATE, $selector->select($lateTrain)->rule);

        // It falls already: rule 3 or nothing, never "in etwa"
        $falling = new LiveState(
            $now,
            weather: States::weather(temperature: 6.0),
            rain: States::rain(RainOutlook::FALLING, 1.0),
        );
        static::assertSame(HeadlineSelector::TIME_OF_DAY, $selector->select($falling)->rule);
    }

    public function testTheValueHimmelFollowsTheRadar(): void
    {
        $detail = static fn(?RainOutlook $rain, \App\Live\Model\Weather $weather): string => ValueTexts::sky(
            $weather,
            null,
            null,
            self::ZONE,
            Precipitation::of($rain, $weather),
        )['detail'];

        // Open-Meteo: snowfall (code 73). Radar dry: only the clouds are named
        static::assertSame('Bedeckt, Wind 10 km/h', $detail(States::rain(), States::weather(0.3, 0.2, 73)));
        static::assertSame('Bewölkt, Wind 10 km/h', $detail(States::rain(), States::weather(
            0.1,
            code: 80,
            cloudCover: 60.0,
        )));
        // Open-Meteo: overcast (code 3). Radar: it falls
        $rain = static fn(float $mmH): RainOutlook => States::rain(RainOutlook::FALLING, $mmH);
        static::assertSame('Leichter Regen, Wind 10 km/h', $detail($rain(2.4), States::weather(temperature: 5.0)));
        static::assertSame('Regen, Wind 10 km/h', $detail($rain(2.5), States::weather(temperature: 5.0)));
        static::assertSame('Starker Regen, Wind 10 km/h', $detail($rain(10.0), States::weather(temperature: 5.0)));
        static::assertSame('Leichter Schneefall, Wind 10 km/h', $detail(
            $rain(0.5),
            States::weather(temperature: -1.0),
        ));
        static::assertSame('Schneefall, Wind 10 km/h', $detail($rain(3.0), States::weather(temperature: -1.0)));
        // Radar and Open-Meteo agree that nothing falls: Open-Meteo's words
        static::assertSame('Nebel, Wind 10 km/h', $detail(States::rain(), States::weather(code: 45)));
        // Rain that is only coming does not change the words for now
        static::assertSame('Bedeckt, Wind 10 km/h', $detail(
            States::rain(RainOutlook::COMING, 3.0, 20),
            States::weather(),
        ));
        // Without radar as before
        static::assertSame('Schneefall, Wind 10 km/h', $detail(null, States::weather(0.3, 0.2, 73)));
    }

    public function testTheOutlookAsSentence(): void
    {
        $now = States::at('2026-12-22 12:00');
        $text = static fn(RainOutlook $rain, ?string $kind): string => RainTexts::sentence(
            $rain,
            $kind,
            $now,
            self::ZONE,
        );

        static::assertSame('Laut Radar kein Niederschlag in der nächsten Stunde.', $text(States::rain(), null));
        static::assertSame('Regen in etwa 20 Minuten.', $text(
            States::rain(RainOutlook::COMING, 3.0, 18),
            Precipitation::RAIN,
        ));
        static::assertSame('Schnee in etwa 45 Minuten, laut Radar bis etwa 13:20 Uhr.', $text(
            States::rain(RainOutlook::COMING, 3.0, 45, 80),
            Precipitation::SNOW,
        ));
        static::assertSame('Niederschlag in etwa 10 Minuten.', $text(
            States::rain(RainOutlook::COMING, 3.0, 10),
            Precipitation::UNKNOWN,
        ));
        static::assertSame('Es regnet in Schwabmünchen, laut Radar bis etwa 12:25 Uhr.', $text(
            States::rain(RainOutlook::FALLING, 1.0, endsIn: 25),
            Precipitation::RAIN,
        ));
        static::assertSame('Es schneit in Schwabmünchen, laut Radar auch noch um 14:00 Uhr.', $text(
            States::rain(RainOutlook::FALLING, 1.0),
            Precipitation::SNOW,
        ));
        static::assertSame('Es fällt Niederschlag in Schwabmünchen, laut Radar auch noch um 14:00 Uhr.', $text(
            States::rain(RainOutlook::FALLING, 1.0),
            Precipitation::UNKNOWN,
        ));
        // The images end in half an hour: nothing is said beyond them
        $short = new RainOutlook(RainOutlook::DRY, $now, null, null, 0.0, null, $now->modify('+30 minutes'));
        static::assertSame('Laut Radar kein Niederschlag bis etwa 12:30 Uhr.', $text($short, null));
    }

    public function testSnowEventsFollowTheRadar(): void
    {
        $detector = new EventDetector(['delay_minutes' => 5, 'evening_hour' => 18], self::ZONE, 48.1785, 10.7625);
        $cold = States::weather(temperature: -1.0);
        $snowKeys = static fn(LiveState $before, LiveState $after): array => array_values(array_filter(
            array_map(static fn(Event $event): string => $event->dedupeKey, $detector->detect($before, $after)),
            static fn(string $key): bool => str_starts_with($key, 'snow'),
        ));
        $dry = self::state(States::rain(), $cold);
        $falling = self::state(States::rain(RainOutlook::FALLING, 0.8), $cold);

        static::assertSame(['snow_start:202612221100'], $snowKeys($dry, $falling));
        static::assertSame(['snow_end:202612221100'], $snowKeys($falling, $dry));
        static::assertSame([], $snowKeys($falling, $falling));
        // Open-Meteo reports snowfall the whole time, the radar never: no event
        $modelSnow = self::state(States::rain(), States::weather(0.3, 0.2, 73));
        static::assertSame([], $snowKeys($dry, $modelSnow));
        // Rain is no snow
        static::assertSame(
            [],
            $snowKeys($dry, self::state(States::rain(RainOutlook::FALLING, 0.8), States::weather(temperature: 5.0))),
        );
        // Without radar as before: Open-Meteo's snowfall starts
        static::assertSame(
            ['snow_start:202612221100'],
            $snowKeys(self::state(null, States::weather()), self::state(null, States::weather(0.3, 0.2, 73))),
        );
    }
}
