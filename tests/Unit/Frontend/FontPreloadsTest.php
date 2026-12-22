<?php

declare(strict_types=1);

namespace App\Tests\Unit\Frontend;

use App\Frontend\FontPreloads;
use Override;
use PHPUnit\Framework\TestCase;

final class FontPreloadsTest extends TestCase
{
    private string $file;

    #[Override]
    protected function setUp(): void
    {
        $this->file = sys_get_temp_dir() . '/singoldlive-manifest-' . bin2hex(random_bytes(4)) . '.json';
    }

    #[Override]
    protected function tearDown(): void
    {
        if (is_file($this->file)) {
            unlink($this->file);
        }
    }

    public function testPicksTheTextFontsFromTheManifest(): void
    {
        // Shape of a real Vite manifest (frontend/e2e/.build/.vite/manifest.json), shortened
        file_put_contents(
            $this->file,
            (string) json_encode([
                'node_modules/@fontsource/nunito-sans/files/nunito-sans-latin-400-normal.woff2' => [
                    'file' => 'assets/nunito-sans-latin-400-normal-AkRraKH2.woff2',
                ],
                'node_modules/@fontsource/nunito-sans/files/nunito-sans-latin-400-normal.woff' => [
                    'file' => 'assets/nunito-sans-latin-400-normal-DY9yCUyQ.woff',
                ],
                'node_modules/@fontsource/nunito-sans/files/nunito-sans-latin-700-normal.woff2' => [
                    'file' => 'assets/nunito-sans-latin-700-normal-CICRJDmU.woff2',
                ],
                'node_modules/@fontsource/prompt/files/prompt-latin-700-normal.woff2' => [
                    'file' => 'assets/prompt-latin-700-normal-I2gc831J.woff2',
                ],
                'node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-500-normal.woff2' => [
                    'file' => 'assets/jetbrains-mono-latin-500-normal-BWZEU5yA.woff2',
                ],
                'src/main.tsx' => ['file' => 'assets/app-XJHKwKOc.js', 'isEntry' => true],
            ]),
        );

        static::assertSame(
            [
                '/build/assets/nunito-sans-latin-400-normal-AkRraKH2.woff2',
                '/build/assets/nunito-sans-latin-700-normal-CICRJDmU.woff2',
                '/build/assets/prompt-latin-700-normal-I2gc831J.woff2',
            ],
            new FontPreloads($this->file)->hrefs(),
        );
    }

    public function testWithoutBuildThereIsNothingToPreload(): void
    {
        static::assertSame([], new FontPreloads($this->file)->hrefs());

        file_put_contents($this->file, '{kaputt');
        static::assertSame([], new FontPreloads($this->file)->hrefs());

        file_put_contents($this->file, '"text"');
        static::assertSame([], new FontPreloads($this->file)->hrefs());
    }
}
