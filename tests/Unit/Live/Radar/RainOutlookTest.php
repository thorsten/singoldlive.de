<?php

declare(strict_types=1);

namespace App\Tests\Unit\Live\Radar;

use App\Live\Model\RadarFrame;
use App\Live\Model\RadarSeries;
use App\Live\Radar\RainOutlook;
use App\Live\Source\BrightSkyAnswer;
use App\Tests\Support\BuiltRadar;
use DateTimeImmutable;
use PHPUnit\Framework\TestCase;

/**
 * Self-made radar images (synthetic). The run is at 17:15 UTC, the clock two minutes later unless a test says else.
 */
final class RainOutlookTest extends TestCase
{
    private const string RUN = '2026-12-22T17:15:00+00:00';

    private static function at(int $minutes): DateTimeImmutable
    {
        return new DateTimeImmutable(BuiltRadar::time(self::RUN, $minutes));
    }

    /**
     * Images every five minutes from 30 minutes before the run to two hours after it.
     *
     * @param callable(int): float $mmH    mm per hour around the town by minute relative to the run
     * @param list<int>            $without minutes whose image is missing
     */
    private static function series(callable $mmH, array $without = []): RadarSeries
    {
        $frames = [];
        foreach (BuiltRadar::MINUTES as $minute) {
            if (in_array($minute, $without, true)) {
                continue;
            }
            $frames[] = new RadarFrame(self::at($minute), $minute > 0, $mmH($minute), $mmH($minute), '');
        }

        return new RadarSeries(new DateTimeImmutable(self::RUN), 81, 81, BuiltRadar::CORNERS, 39.82, 40.16, $frames);
    }

    private static function outlook(RadarSeries $radar, int $nowMinutes = 2): ?RainOutlook
    {
        return RainOutlook::from($radar, self::at($nowMinutes), 0.25, 60);
    }

    public function testDry(): void
    {
        $outlook = self::outlook(self::series(static fn(): float => 0.0));

        static::assertNotNull($outlook);
        static::assertSame(RainOutlook::DRY, $outlook->state);
        static::assertNull($outlook->startsAt);
        static::assertNull($outlook->endsAt);
        static::assertNull($outlook->peakMmH);
        static::assertSame(0.0, $outlook->nowMmH);
        static::assertSame('17:15', $outlook->frameTime->format('H:i'));
        static::assertSame('19:15', $outlook->horizon->format('H:i'));
        static::assertNull($outlook->minutesUntilStart(self::at(2)));
    }

    public function testFrontFromTheWestIsComing(): void
    {
        // The built answer itself: the edge reaches the cells around the town 20 minutes after the run
        $radar = BrightSkyAnswer::read(BuiltRadar::frontFromWest(self::RUN, 35), 10.7625, 48.1785);
        $outlook = self::outlook($radar);

        static::assertNotNull($outlook);
        static::assertSame(RainOutlook::COMING, $outlook->state);
        static::assertSame('17:35', $outlook->startsAt?->format('H:i'));
        // 18 minutes from 17:17, said as "etwa 20 Minuten"
        static::assertSame(20, $outlook->minutesUntilStart(self::at(2)));
        static::assertNull($outlook->endsAt, 'It still rains in the last image');
        static::assertSame(12.0, $outlook->peakMmH);
        static::assertSame(0.0, $outlook->nowMmH);
    }

    public function testTheClockDecidesWhichImageStandsForNow(): void
    {
        $radar = BrightSkyAnswer::read(BuiltRadar::frontFromWest(self::RUN, 35), 10.7625, 48.1785);

        // 17:32: the image of 17:30, a forecast, is still dry; it starts in three minutes, said as five
        $soon = self::outlook($radar, 17);
        static::assertSame(RainOutlook::COMING, $soon?->state);
        static::assertSame('17:30', $soon->frameTime->format('H:i'));
        static::assertSame(5, $soon->minutesUntilStart(self::at(17)));

        // 17:47: the forecast image of 17:45 says 4 mm per hour
        $falling = self::outlook($radar, 32);
        static::assertSame(RainOutlook::FALLING, $falling?->state);
        static::assertSame('17:45', $falling->frameTime->format('H:i'));
        static::assertSame(4.0, $falling->nowMmH);
        static::assertNull($falling->startsAt);
        static::assertSame(12.0, $falling->peakMmH);
    }

    public function testRainThatStops(): void
    {
        // It rains until 20 minutes after the run
        $outlook = self::outlook(self::series(static fn(int $minute): float => $minute < 20 ? 2.4 : 0.0));

        static::assertSame(RainOutlook::FALLING, $outlook?->state);
        static::assertSame('17:35', $outlook->endsAt?->format('H:i'));
        static::assertSame(2.4, $outlook->nowMmH);
        static::assertSame(2.4, $outlook->peakMmH);
    }

    public function testThePeakCountsOnlyWhileItFalls(): void
    {
        // A shower from 17:25 to 17:40 with 7 mm per hour at its peak; much later a stronger one
        $outlook = self::outlook(self::series(static fn(int $minute): float => match (true) {
            10 === $minute, 25 === $minute => 1.0,
            15 === $minute, 20 === $minute => 7.0,
            $minute >= 100 => 30.0,
            default => 0.0,
        }));

        static::assertSame(RainOutlook::COMING, $outlook?->state);
        static::assertSame('17:25', $outlook->startsAt?->format('H:i'));
        static::assertSame('17:45', $outlook->endsAt?->format('H:i'));
        static::assertSame(7.0, $outlook->peakMmH);
    }

    public function testOneWetImageAloneIsNoRain(): void
    {
        $outlook = self::outlook(self::series(static fn(int $minute): float => 20 === $minute ? 5.0 : 0.0));

        static::assertSame(RainOutlook::DRY, $outlook?->state);
    }

    public function testOneDryImageAloneDoesNotEndTheRain(): void
    {
        // Wet until 17:25, one dry image at 17:30, wet again until 17:45
        $outlook = self::outlook(self::series(static fn(int $minute): float => $minute <= 30 && 15 !== $minute
            ? 1.0
            : 0.0));

        static::assertSame(RainOutlook::FALLING, $outlook?->state);
        static::assertSame('17:50', $outlook->endsAt?->format('H:i'));
    }

    public function testPrecipitationCountsFromTheThresholdOn(): void
    {
        static::assertSame(RainOutlook::DRY, self::outlook(self::series(static fn(): float => 0.24))?->state);
        static::assertSame(RainOutlook::FALLING, self::outlook(self::series(static fn(): float => 0.25))?->state);
    }

    public function testAStartMoreThanAnHourAwayIsNotNamed(): void
    {
        $radar = self::series(static fn(int $minute): float => $minute >= 70 ? 3.0 : 0.0);

        // 17:17: the rain of 18:25 is 68 minutes away
        static::assertSame(RainOutlook::DRY, self::outlook($radar)?->state);
        // 17:27: 58 minutes away
        $later = self::outlook($radar, 12);
        static::assertSame(RainOutlook::COMING, $later?->state);
        static::assertSame('18:25', $later->startsAt?->format('H:i'));
        static::assertSame(60, $later->minutesUntilStart(self::at(12)));
    }

    public function testTheLastImageAloneStartsNothing(): void
    {
        $outlook = self::outlook(self::series(static fn(int $minute): float => 120 === $minute ? 9.0 : 0.0), 62);

        static::assertSame(RainOutlook::DRY, $outlook?->state);
    }

    public function testGapsInTheImages(): void
    {
        $rain = static fn(int $minute): float => $minute >= 20 ? 3.0 : 0.0;

        // The image of the run is missing: at 17:17 the one of 17:10 still stands for now
        $outlook = self::outlook(self::series($rain, [0]));
        static::assertSame('17:10', $outlook?->frameTime->format('H:i'));
        static::assertSame(RainOutlook::COMING, $outlook->state);
        static::assertSame('17:35', $outlook->startsAt?->format('H:i'));

        // The first wet image is missing: the rain starts with the next two
        $later = self::outlook(self::series($rain, [20]));
        static::assertSame('17:40', $later?->startsAt?->format('H:i'));

        // Nothing for a quarter of an hour around now: the radar says nothing, Open-Meteo decides
        static::assertNull(self::outlook(self::series($rain, [-10, -5, 0, 5])));
        // 17:26, the last image before is 17:10
        static::assertNull(self::outlook(self::series($rain, [-5, 0, 5, 10]), 11));
    }

    public function testTheBuiltAnswerWithGaps(): void
    {
        $radar = BrightSkyAnswer::read(BuiltRadar::withGaps(self::RUN), 10.7625, 48.1785);
        $outlook = self::outlook($radar);

        // Edge at column 36: the town would be wet from 17:30 on, but the images of 17:25 to 17:35 are missing
        static::assertSame(RainOutlook::COMING, $outlook?->state);
        static::assertSame('17:40', $outlook->startsAt?->format('H:i'));
        static::assertSame(25, $outlook->minutesUntilStart(self::at(2)));
    }

    public function testNoImageForNow(): void
    {
        $radar = self::series(static fn(): float => 1.0);

        static::assertNull(self::outlook($radar, -40), 'The clock is before the first image');
        static::assertNull(self::outlook($radar, 135), 'The last image is a quarter of an hour old');
        static::assertNotNull(self::outlook($radar, 130));
        static::assertNull(RainOutlook::from(
            new RadarSeries(new DateTimeImmutable(self::RUN), 81, 81, BuiltRadar::CORNERS, 39.82, 40.16, []),
            self::at(2),
            0.25,
            60,
        ));
    }
}
