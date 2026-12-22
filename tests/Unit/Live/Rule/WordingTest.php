<?php

declare(strict_types=1);

namespace App\Tests\Unit\Live\Rule;

use App\Live\Rule\Wording;
use App\Tests\Support\States;
use PHPUnit\Framework\TestCase;

final class WordingTest extends TestCase
{
    public function testPlaces(): void
    {
        static::assertSame('Augsburg', Wording::place('Augsburg Hbf'));
        static::assertSame('Kempten', Wording::place('Kempten(Allgäu)Hbf'));
        static::assertSame('Buchloe', Wording::place('Buchloe'));
        static::assertSame('Hbf', Wording::place('Hbf'));
    }

    public function testMinutes(): void
    {
        static::assertSame('eine Minute', Wording::minutes(1));
        static::assertSame('Eine Minute', Wording::capitalized(Wording::minutes(1)));
        static::assertSame('in einer Minute', Wording::inMinutes(1));
        static::assertSame('in sechs Minuten', Wording::inMinutes(6));
        static::assertSame('Zwölf Minuten', Wording::capitalized(Wording::minutes(12)));
        static::assertSame('13 Minuten', Wording::minutes(13));
    }

    public function testTrainUsesPlannedLocalTime(): void
    {
        static::assertSame('07:00 nach Augsburg', Wording::train(
            States::departure('2026-12-22 07:00', delayMin: 9),
            'Europe/Berlin',
        ));
    }
}
