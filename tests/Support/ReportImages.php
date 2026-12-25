<?php

declare(strict_types=1);

namespace App\Tests\Support;

/**
 * Self-built pictures for the tests of the report form (no real photos: these would carry real places). Written with GD
 * into temporary files; the JPEG with GPS gets a hand-made EXIF block with a position in Schwabmünchen.
 */
final class ReportImages
{
    /** @var list<string> */
    private static array $files = [];

    public static function jpeg(int $width = 40, int $height = 30): string
    {
        $image = self::image($width, $height);
        ob_start();
        imagejpeg($image);

        return self::file((string) ob_get_clean(), 'jpg');
    }

    public static function png(int $width = 40, int $height = 30): string
    {
        $image = self::image($width, $height);
        ob_start();
        imagepng($image);

        return self::file((string) ob_get_clean(), 'png');
    }

    public static function webp(): string
    {
        $image = self::image(40, 30);
        ob_start();
        imagewebp($image);

        return self::file((string) ob_get_clean(), 'webp');
    }

    /** A GIF; $name lets it pretend to be something else */
    public static function gif(string $extension = 'gif'): string
    {
        $image = self::image(40, 30);
        ob_start();
        imagegif($image);

        return self::file((string) ob_get_clean(), $extension);
    }

    public static function svg(string $extension = 'svg'): string
    {
        return self::file(
            '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"><script>alert(1)</script></svg>',
            $extension,
        );
    }

    /**
     * Only the header of a PNG with this size, no picture data: getimagesize() reads it, decoding would fail. Shows that
     * the size is checked before anything is read.
     */
    public static function pngHeader(int $width, int $height): string
    {
        $ihdr = pack('NNCCCCC', $width, $height, 8, 2, 0, 0, 0);
        $chunk = pack('N', 13) . 'IHDR' . $ihdr . pack('N', crc32('IHDR' . $ihdr));

        return self::file("\x89PNG\r\n\x1a\n" . $chunk, 'png');
    }

    /** Random bytes, as many as asked, behind a JPEG start: big without being a picture */
    public static function bytes(int $size, string $extension = 'jpg'): string
    {
        return self::file("\xFF\xD8\xFF\xE0" . str_repeat("\0", $size - 4), $extension);
    }

    /** JPEG with GPSLatitude 48° 10′ 42.6″ N and GPSLongitude 10° 45′ 45″ E in its EXIF block, and a comment */
    public static function jpegWithGps(): string
    {
        $tiff = 'MM' . pack('n', 42) . pack('N', 8);
        // IFD0: one entry, the pointer to the GPS IFD at offset 26
        $tiff .= pack('n', 1) . pack('nnNN', 0x8825, 4, 1, 26) . pack('N', 0);
        // GPS IFD: four entries, rational values behind it at 80 and 104
        $tiff .= pack('n', 4);
        $tiff .= pack('nnN', 0x0001, 2, 2) . "N\0\0\0";
        $tiff .= pack('nnNN', 0x0002, 5, 3, 80);
        $tiff .= pack('nnN', 0x0003, 2, 2) . "E\0\0\0";
        $tiff .= pack('nnNN', 0x0004, 5, 3, 104);
        $tiff .= pack('N', 0);
        $tiff .= pack('NNNNNN', 48, 1, 10, 1, 4260, 100);
        $tiff .= pack('NNNNNN', 10, 1, 45, 1, 4500, 100);
        $exif = "Exif\0\0" . $tiff;
        $comment = 'Aufgenommen in der Musterstraße 1';
        $segments =
            "\xFF\xE1" . pack('n', strlen($exif) + 2) . $exif . "\xFF\xFE" . pack('n', strlen($comment) + 2) . $comment;
        $jpeg = (string) file_get_contents(self::jpeg());

        return self::file(substr($jpeg, 0, 2) . $segments . substr($jpeg, 2), 'jpg');
    }

    public static function cleanUp(): void
    {
        foreach (self::$files as $file) {
            if (is_file($file)) {
                unlink($file);
            }
        }
        self::$files = [];
    }

    private static function image(int $width, int $height): \GdImage
    {
        $image = imagecreatetruecolor($width, $height);
        $colour = imagecolorallocate($image, 80, 160, 60);
        if (false !== $colour) {
            imagefill($image, 0, 0, $colour);
        }

        return $image;
    }

    private static function file(string $content, string $extension): string
    {
        $file = sys_get_temp_dir() . '/singoldlive-report-' . bin2hex(random_bytes(6)) . '.' . $extension;
        file_put_contents($file, $content);
        self::$files[] = $file;

        return $file;
    }
}
