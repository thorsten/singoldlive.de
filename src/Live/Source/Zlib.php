<?php

declare(strict_types=1);

namespace App\Live\Source;

/**
 * zlib without warnings: broken data gives null.
 */
final class Zlib
{
    public static function decode(string $compressed): ?string
    {
        set_error_handler(static fn(): bool => true);
        try {
            $bytes = zlib_decode($compressed);
        } finally {
            restore_error_handler();
        }

        return false === $bytes ? null : $bytes;
    }
}
