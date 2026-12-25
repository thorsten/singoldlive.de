<?php

declare(strict_types=1);

namespace App\Report;

use GdImage;
use Symfony\Component\HttpFoundation\File\UploadedFile;

/**
 * Picture of a report: checked by its content, never by its name, and written anew as JPEG with GD. Writing anew drops
 * everything else in the file, above all place and device from the metadata (EXIF, XMP, ICC, comments). The temporary
 * file is deleted in any case.
 */
final class ReportImage
{
    public const int MAX_BYTES = 5 * 1024 * 1024;
    public const int MAX_PIXELS = 20_000_000;
    public const int MAX_EDGE = 2000;
    public const string FILENAME = 'bild.jpg';

    private const array TYPES = [IMAGETYPE_JPEG, IMAGETYPE_PNG, IMAGETYPE_WEBP];

    /**
     * JPEG bytes of the picture, at most 2 000 px along the longer edge.
     *
     * @throws ReportImageException with a German message for the form
     */
    public static function reencode(UploadedFile $file): string
    {
        $path = $file->getPathname();
        try {
            return self::convert($file, $path);
        } finally {
            if ('' !== $path && is_file($path)) {
                unlink($path);
            }
        }
    }

    private static function convert(UploadedFile $file, string $path): string
    {
        if (!$file->isValid()) {
            throw new ReportImageException(
                UPLOAD_ERR_INI_SIZE === $file->getError() || UPLOAD_ERR_FORM_SIZE === $file->getError()
                    ? 'Das Bild ist zu groß, höchstens 5 MB.'
                    : 'Das Bild ist nicht vollständig angekommen.',
            );
        }
        $size = filesize($path);
        if (false === $size || $size > self::MAX_BYTES) {
            throw new ReportImageException('Das Bild ist zu groß, höchstens 5 MB.');
        }
        // Reads only the header: type and size before anything is decoded
        $info = self::quietly(static fn(): array|false => getimagesize($path));
        if (false === $info || !in_array($info[2], self::TYPES, true)) {
            throw new ReportImageException('Bitte ein Bild als JPEG, PNG oder WebP.');
        }
        [$width, $height] = $info;
        if ($width < 1 || $height < 1) {
            throw new ReportImageException('Bitte ein Bild als JPEG, PNG oder WebP.');
        }
        if (($width * $height) > self::MAX_PIXELS) {
            throw new ReportImageException('Das Bild hat zu viele Pixel, höchstens 20 Megapixel.');
        }
        $image = self::quietly(static fn(): GdImage|false => match ($info[2]) {
            IMAGETYPE_JPEG => imagecreatefromjpeg($path),
            IMAGETYPE_PNG => imagecreatefrompng($path),
            default => imagecreatefromwebp($path),
        });
        if (!$image instanceof GdImage) {
            throw new ReportImageException('Das Bild lässt sich nicht lesen.');
        }

        return self::jpeg(self::fit($image, $width, $height));
    }

    /**
     * GD and getimagesize() warn about broken files; the answer to the form says it, the log stays empty.
     *
     * @template T
     *
     * @param callable(): T $read
     *
     * @return T
     */
    private static function quietly(callable $read): mixed
    {
        set_error_handler(static fn(): bool => true);
        try {
            return $read();
        } finally {
            restore_error_handler();
        }
    }

    /** Scaled down to 2 000 px along the longer edge, on white (transparent PNG and WebP) */
    private static function fit(GdImage $image, int $width, int $height): GdImage
    {
        $scale = min(1.0, self::MAX_EDGE / max($width, $height));
        $targetWidth = max(1, (int) round($width * $scale));
        $targetHeight = max(1, (int) round($height * $scale));
        $canvas = imagecreatetruecolor($targetWidth, $targetHeight);
        $white = imagecolorallocate($canvas, 255, 255, 255);
        if (false !== $white) {
            imagefill($canvas, 0, 0, $white);
        }
        imagecopyresampled($canvas, $image, 0, 0, 0, 0, $targetWidth, $targetHeight, $width, $height);

        return $canvas;
    }

    private static function jpeg(GdImage $image): string
    {
        ob_start();
        imagejpeg($image, null, 85);

        return (string) ob_get_clean();
    }
}
