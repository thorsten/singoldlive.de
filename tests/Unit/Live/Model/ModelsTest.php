<?php

declare(strict_types=1);

namespace App\Tests\Unit\Live\Model;

use App\Live\Model\ChargingStatus;
use App\Live\Model\ChargingTotals;
use App\Live\Model\SolarNow;
use App\Live\Model\TrainBoard;
use App\Live\Model\Weather;
use App\Live\Model\WeatherHour;
use App\Live\Source\Json;
use App\Live\Source\SourceException;
use App\Tests\Support\States;
use DateTimeZone;
use PHPUnit\Framework\Attributes\TestWith;
use PHPUnit\Framework\TestCase;

final class ModelsTest extends TestCase
{
    public function testPayloadsRoundTrip(): void
    {
        $board = States::board(States::departure('2026-12-22 07:00', delayMin: 3));
        static::assertEquals($board, TrainBoard::fromPayload($board->toPayload()));

        $solar = States::solar(1234.5, 12.0);
        static::assertEquals($solar, SolarNow::fromPayload($solar->toPayload()));

        $charging = new ChargingStatus(
            States::charging(1, 2, 3)->sites,
            new ChargingTotals(47, 12, 5, 1, 2, 27),
            States::at('2026-12-22 12:25'),
        );
        static::assertEquals($charging, ChargingStatus::fromPayload($charging->toPayload()));

        $weather = States::weather(precipitation: 1.0);
        static::assertEquals($weather, Weather::fromPayload($weather->toPayload()));
    }

    /**
     * @return list<WeatherHour> one per hour from 22.12.2026, 00:00 local time, the temperature is the number of the hour
     */
    private static function hours(int $count = 48): array
    {
        return array_map(
            static fn(int $hour): WeatherHour => new WeatherHour(
                States::at('2026-12-22 00:00')->modify(sprintf('+%d hours', $hour)),
                (float) $hour,
                3,
                50.0,
                0.0,
                0.0,
                10.0,
                270.0,
            ),
            range(0, $count - 1),
        );
    }

    private static function weatherWithHours(): Weather
    {
        $weather = States::weather();

        return Weather::fromPayload(['hourly' => array_map(
            static fn(WeatherHour $hour): array => $hour->toPayload(),
            self::hours(),
        )] + $weather->toPayload());
    }

    public function testTheHoursOfTheWeatherRoundTrip(): void
    {
        $weather = self::weatherWithHours();

        static::assertEquals(self::hours(), $weather->hourly);
        static::assertEquals($weather, Weather::fromPayload($weather->toPayload()));
    }

    public function testASnapshotWithoutHoursOrWithBrokenOnesStillReads(): void
    {
        $payload = States::weather()->toPayload();
        unset($payload['hourly']);
        static::assertSame([], Weather::fromPayload($payload)->hourly, 'Snapshot of an older version');

        $hour = self::hours(1)[0]->toPayload();
        $payload['hourly'] = ['text', ['time' => '2026-12-22T18:00:00+00:00'], $hour];
        static::assertEquals(self::hours(1), Weather::fromPayload($payload)->hourly);
    }

    /**
     * @param list<float> $expected temperatures, which are the hours counted from 22.12.2026, 00:00 local time
     */
    #[TestWith(['2026-12-22 18:17', [18.0, 19.0, 20.0, 21.0, 22.0, 23.0, 24.0]], '18:00 is over and stays')]
    #[TestWith(['2026-12-22 05:00', [18.0, 19.0, 20.0, 21.0, 22.0, 23.0, 24.0]], 'in the morning')]
    #[TestWith(['2026-12-22 00:30', [18.0, 19.0, 20.0, 21.0, 22.0, 23.0, 24.0]], 'just after midnight')]
    #[TestWith(['2026-12-23 00:30', [42.0, 43.0, 44.0, 45.0, 46.0, 47.0]], 'the forecast ends at 23:00')]
    #[TestWith(['2026-12-24 12:00', []], 'a day the forecast does not reach')]
    public function testTheEveningIsFromSixToMidnightLocalTime(string $now, array $expected): void
    {
        $evening = self::weatherWithHours()->evening(States::at($now), new DateTimeZone('Europe/Berlin'));

        static::assertSame($expected, array_map(static fn(WeatherHour $hour): float => $hour->temperature, $evening));
    }

    public function testChargingTotalsCountAsLiveForThirtyMinutes(): void
    {
        $fetched = States::at('2026-12-22 12:00');
        $totals = new ChargingTotals(47, 12, 5, 1, 2, 27);
        $charging = new ChargingStatus([], $totals, $fetched);

        static::assertSame($totals, $charging->live($fetched->modify('+30 minutes')));
        static::assertNull($charging->live($fetched->modify('+30 minutes +1 second')));
        static::assertNull(new ChargingStatus([], $totals, null)->live($fetched));
        static::assertSame(47, $charging->totals->chargePoints, 'The number of points stays without a live state');

        static::assertFalse($charging->allOccupied($fetched), 'Twelve points are free');
        $full = new ChargingStatus([], new ChargingTotals(8, 0, 5, 1, 2, 0), $fetched);
        static::assertTrue($full->allOccupied($fetched));
        static::assertFalse($full->allOccupied($fetched->modify('+31 minutes')));
        static::assertFalse(new ChargingStatus([], new ChargingTotals(27, 0, 0, 0, 0, 27), $fetched)->allOccupied(
            $fetched,
        ));
    }

    public function testChargingWithoutTotalsIsNotRead(): void
    {
        // A snapshot stored before the totals existed: nothing is counted here, so it is no data
        $this->expectException(SourceException::class);
        ChargingStatus::fromPayload([
            'sites' => [
                ['id' => 'a', 'lon' => 10.0, 'lat' => 48.0, 'available' => 8, 'outOfService' => 1],
            ],
        ]);
    }

    public function testChargingTotalsMustBeComplete(): void
    {
        try {
            ChargingStatus::fromPayload([
                'sites' => [],
                'totals' => [
                    'chargePoints' => 47,
                    'available' => 12,
                    'occupied' => 5,
                    'outOfService' => 1,
                    'unknown' => 2,
                ],
            ]);
            static::fail('A total without "withoutLive" is not accepted');
        } catch (SourceException $exception) {
            static::assertStringContainsString('totals.withoutLive', $exception->getMessage());
        }
    }

    public function testGlowStaysBetweenZeroAndOne(): void
    {
        static::assertEqualsWithDelta(0.5, States::solar(10_740.0)->glow(), 0.0001);
        $broken = new SolarNow(States::at('2026-12-22 12:00'), 50.0, null, null, 0.0, null);
        static::assertNull($broken->glow());
        $over = new SolarNow(States::at('2026-12-22 12:00'), 50.0, null, null, 10.0, null);
        static::assertSame(1.0, $over->glow());
    }

    public function testBoardSkipsNonObjectsAndSortsByPlannedTime(): void
    {
        $late = States::departure('2026-12-22 08:00')->toPayload();
        $early = States::departure('2026-12-22 07:00')->toPayload();
        $board = TrainBoard::fromPayload(['departures' => [$late, 'x', $early], 'collector' => ['stale' => true]]);

        static::assertCount(2, $board->departures);
        static::assertEquals(States::at('2026-12-22 07:00'), $board->departures[0]->planned);
        static::assertTrue($board->collectorStale);
        static::assertNull($board->collectorLastSuccess);
    }

    public function testRequiredFieldsAreChecked(): void
    {
        // Singoldstrom sends null for values it cannot estimate yet
        $night = SolarNow::fromPayload([
            'timestamp' => '2026-12-22T06:00:00+01:00',
            'pvKw' => null,
            'installedKwp' => null,
        ]);
        static::assertNull($night->pvKw);
        static::assertNull($night->glow());

        try {
            SolarNow::fromPayload(['pvKw' => 1.0]);
            static::fail('Missing field must throw');
        } catch (SourceException $exception) {
            static::assertStringContainsString('Field "timestamp"', $exception->getMessage());
        }
    }

    public function testJsonReaders(): void
    {
        static::assertSame('12', Json::string(12));
        static::assertNull(Json::string('  '));
        static::assertNull(Json::string([]));
        static::assertSame(3, Json::int(3.0));
        static::assertNull(Json::int(3.5));
        static::assertNull(Json::float('3'));
        static::assertNull(Json::time('kein Datum'));
        static::assertSame('2026-12-22T11:45:00+00:00', Json::time('2026-12-22T11:45')?->format(DATE_ATOM));
        static::assertSame('2026-12-22T10:45:00+00:00', Json::time('2026-12-22T11:45:00+01:00')?->format(DATE_ATOM));
        static::assertSame([], Json::listOf(['a' => 1]));
        static::assertNull(Json::at(['a' => 1], 'a', 'b'));
        static::assertSame([1], Json::requireList(['x' => [1]], 'x'));

        $this->expectException(SourceException::class);
        Json::requireBool(['x' => 1], 'x');
    }
}
