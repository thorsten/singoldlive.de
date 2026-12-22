<?php

declare(strict_types=1);

namespace App\Tests\Unit\Live\View;

use App\Live\Model\ChargingSite;
use App\Live\Model\ChargingStatus;
use App\Live\Model\SolarNow;
use App\Live\Model\Weather;
use App\Live\View\ValueTexts;
use App\Tests\Support\States;
use PHPUnit\Framework\TestCase;

final class ValueTextsTest extends TestCase
{
    private const string ZONE = 'Europe/Berlin';

    public function testStation(): void
    {
        $now = States::at('2026-12-22 07:00');
        $departures = [
            States::departure('2026-12-22 06:50', delayMin: 2),
            States::departure('2026-12-22 07:05', delayMin: 3, type: 'BRB'),
            States::departure('2026-12-22 07:20'),
        ];

        static::assertSame(
            ['label' => 'Bahnhof', 'value' => '07:05', 'detail' => 'BRB nach Augsburg, drei Minuten später'],
            ValueTexts::station($departures, $now, self::ZONE),
        );
        static::assertSame(
            'RE nach Augsburg, pünktlich',
            ValueTexts::station([States::departure('2026-12-22 07:20')], $now, self::ZONE)['detail'],
        );
        static::assertSame(
            'RE nach Augsburg, fällt aus',
            ValueTexts::station([States::departure('2026-12-22 07:20', canceled: true)], $now, self::ZONE)['detail'],
        );
        static::assertSame('kein Zug', ValueTexts::station([], $now, self::ZONE)['value']);
        static::assertSame(ValueTexts::NO_DATA, ValueTexts::station(null, $now, self::ZONE)['value']);
    }

    public function testRoofs(): void
    {
        static::assertSame(
            ['label' => 'Dächer', 'value' => '10.740 kW', 'detail' => 'Solarstrom, geschätzt, 50 % der Leistung'],
            ValueTexts::roofs(States::solar(10_740.0), false, self::ZONE),
        );
        static::assertSame(
            'Stand 12:00 Uhr, geschätzt',
            ValueTexts::roofs(States::solar(10_740.0), true, self::ZONE)['detail'],
        );
        $unknownPower = new SolarNow(States::at('2026-12-22 12:00'), 100.0, null, null, null, null);
        static::assertSame('Solarstrom, geschätzt', ValueTexts::roofs($unknownPower, false, self::ZONE)['detail']);
        $noEstimate = new SolarNow(States::at('2026-12-22 06:00'), null, null, null, 21_480.0, null);
        static::assertSame('–', ValueTexts::roofs($noEstimate, false, self::ZONE)['value']);
        static::assertSame(ValueTexts::NO_DATA, ValueTexts::roofs(null, true, self::ZONE)['value']);
    }

    public function testCharging(): void
    {
        static::assertSame(
            ['label' => 'Ladesäulen', 'value' => '1 von 3 frei', 'detail' => '4 Ladepunkte melden keinen Status'],
            ValueTexts::charging(States::charging(1, 2, 4)),
        );
        static::assertSame(
            'ein Ladepunkt meldet keinen Status',
            ValueTexts::charging(States::charging(0, 2, 1))['detail'],
        );
        static::assertSame(
            'alle Ladepunkte melden ihren Status',
            ValueTexts::charging(States::charging(2, 0))['detail'],
        );
        static::assertSame(
            'kein Status',
            ValueTexts::charging(new ChargingStatus([
                new ChargingSite('x', null, 10.0, 48.0, 0, 0, 1, 0),
            ]))['value'],
        );
        static::assertSame(ValueTexts::NO_DATA, ValueTexts::charging(null)['value']);
    }

    public function testSky(): void
    {
        $snow = new Weather(States::at('2026-12-22 12:00'), -1.4, 73, 100.0, 0.3, 0.2, 0.04, 11.2, 250.0, 4200.0, true);
        static::assertSame(
            ['label' => 'Himmel', 'value' => '−1,4 °C', 'detail' => 'Schneefall, Wind 11 km/h'],
            ValueTexts::sky($snow, null, null, self::ZONE),
        );
        $odd = new Weather(States::at('2026-12-22 12:00'), 3.0, 42, 0.0, 0.0, 0.0, null, 0.0, 0.0, null, true);
        static::assertSame('Wetter unbekannt, Wind 0 km/h', ValueTexts::sky($odd, null, null, self::ZONE)['detail']);

        $stale = ValueTexts::sky(null, States::at('2026-12-22 08:04'), States::at('2026-12-22 16:25'), self::ZONE);
        static::assertSame(ValueTexts::NO_DATA, $stale['value']);
        static::assertSame('Sonne 08:04 bis 16:25 Uhr', $stale['detail']);
        static::assertSame('', ValueTexts::sky(null, null, null, self::ZONE)['detail']);
    }
}
