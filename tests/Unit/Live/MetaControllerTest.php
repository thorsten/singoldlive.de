<?php

declare(strict_types=1);

namespace App\Tests\Unit\Live;

use App\Controller\Api\MetaController;
use PHPUnit\Framework\TestCase;

final class MetaControllerTest extends TestCase
{
    public function testWithoutOrWithBrokenCityManifest(): void
    {
        $file = sys_get_temp_dir() . '/singoldlive-manifest-' . bin2hex(random_bytes(4)) . '.json';
        try {
            $missing = json_decode((string) new MetaController('abc123', $file)()->getContent(), true);
            static::assertIsArray($missing);
            static::assertNull($missing['city']);
            static::assertSame('abc123', $missing['build']);

            file_put_contents($file, '{kaputt');
            $broken = json_decode((string) new MetaController(null, $file)()->getContent(), true);
            static::assertIsArray($broken);
            static::assertNull($broken['city']);
            static::assertNull($broken['build']);
        } finally {
            if (is_file($file)) {
                unlink($file);
            }
        }
    }
}
