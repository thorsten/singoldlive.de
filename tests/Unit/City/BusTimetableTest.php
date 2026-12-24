<?php

declare(strict_types=1);

namespace App\Tests\Unit\City;

use App\City\BusTimetable;
use DateTimeImmutable;
use Override;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class BusTimetableTest extends TestCase
{
    private string $file;

    #[Override]
    protected function setUp(): void
    {
        $this->file = sys_get_temp_dir() . '/singoldlive-stops-avv-' . bin2hex(random_bytes(4)) . '.json';
    }

    #[Override]
    protected function tearDown(): void
    {
        if (is_file($this->file)) {
            unlink($this->file);
        }
    }

    private function state(string $now): ?array
    {
        return new BusTimetable($this->file, 'Europe/Berlin')->state(new DateTimeImmutable($now));
    }

    public function testWithoutFileThereIsNoTimetable(): void
    {
        static::assertNull($this->state('2026-12-24T12:00:00+01:00'));
    }

    /** @return iterable<string, array{string}> */
    public static function brokenFiles(): iterable
    {
        yield 'not json' => ['{kaputt'];
        yield 'not an object' => ['"text"'];
        yield 'without dates' => ['{"validFrom": null, "validTo": null}'];
        yield 'bad date' => ['{"validFrom": "2025-09-15", "validTo": "morgen"}'];
    }

    #[DataProvider('brokenFiles')]
    public function testBrokenFileMeansNoTimetable(string $content): void
    {
        file_put_contents($this->file, $content);
        static::assertNull($this->state('2026-12-24T12:00:00+01:00'));
    }

    public function testExpiresAfterTheLastLocalDay(): void
    {
        // Selbst gebautes Beispiel im Aufbau von public/city/stops-avv.json
        file_put_contents($this->file, '{"validFrom": "2025-09-15", "validTo": "2025-12-14", "entries": []}');

        static::assertSame(
            ['validFrom' => '2025-09-15', 'validTo' => '2025-12-14', 'expired' => false],
            $this->state('2025-12-14T22:59:00+00:00'),
        );
        // 23:00 UTC is already the 15th in Schwabmünchen
        static::assertTrue($this->state('2025-12-14T23:00:00+00:00')['expired'] ?? null);
    }
}
