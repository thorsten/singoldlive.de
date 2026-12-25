<?php

declare(strict_types=1);

namespace App\Tests\Unit\Live;

use App\City\BusTimetable;
use App\Controller\Api\MetaController;
use App\Report\FormStamp;
use App\Report\ReportMailer;
use App\Tests\Support\FakeMailer;
use PHPUnit\Framework\TestCase;
use Symfony\Component\Clock\MockClock;

final class MetaControllerTest extends TestCase
{
    private static function meta(?string $build, string $manifest): array
    {
        $controller = new MetaController(
            $build,
            $manifest,
            new BusTimetable($manifest . '.missing', 'Europe/Berlin'),
            $clock = new MockClock('2026-12-24 12:00:00'),
            ['name' => 'Rufbus AktiVVo'],
            new ReportMailer(new FakeMailer(), $clock, 'null://null', '', '', 'Europe/Berlin'),
            new FormStamp('secret', $clock),
        );
        $data = json_decode((string) $controller()->getContent(), true);
        static::assertIsArray($data);

        return $data;
    }

    public function testWithoutOrWithBrokenCityManifest(): void
    {
        $file = sys_get_temp_dir() . '/singoldlive-manifest-' . bin2hex(random_bytes(4)) . '.json';
        try {
            $missing = self::meta('abc123', $file);
            static::assertNull($missing['city']);
            static::assertSame('abc123', $missing['build']);
            // Without stops-avv.json there is no timetable, the on-demand bus still comes from the config
            static::assertNull($missing['timetable']);
            static::assertSame(['name' => 'Rufbus AktiVVo'], $missing['rufbus']);
            // Without mail configuration the form only offers mailto
            static::assertFalse($missing['report']['available']);
            static::assertIsString($missing['report']['token']);

            file_put_contents($file, '{kaputt');
            $broken = self::meta(null, $file);
            static::assertNull($broken['city']);
            static::assertNull($broken['build']);
        } finally {
            if (is_file($file)) {
                unlink($file);
            }
        }
    }
}
