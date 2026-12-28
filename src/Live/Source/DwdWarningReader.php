<?php

declare(strict_types=1);

namespace App\Live\Source;

use App\Live\Model\Warning;
use DateTimeImmutable;

/**
 * Reads one warning from the properties of a feature of the WFS answer (layer dwd:Warnungen_Gemeinden, CAP fields in
 * capitals). Strict: a warning without identifier, status, type, severity or headline, or with a time that cannot be
 * read, fails. A warning with a broken end would otherwise never run out.
 */
final class DwdWarningReader
{
    /**
     * @param array<array-key, mixed> $properties
     */
    public static function read(array $properties): Warning
    {
        return new Warning(
            self::required($properties, 'IDENTIFIER'),
            self::required($properties, 'STATUS'),
            self::required($properties, 'MSGTYPE'),
            self::required($properties, 'SEVERITY'),
            self::required($properties, 'HEADLINE'),
            Warning::text($properties['EVENT'] ?? null),
            Json::string($properties['EC_II'] ?? null),
            Warning::text($properties['DESCRIPTION'] ?? null),
            Warning::text($properties['INSTRUCTION'] ?? null),
            Warning::text($properties['SENDERNAME'] ?? null),
            Warning::text($properties['WEB'] ?? null),
            self::time($properties, 'SENT'),
            self::time($properties, 'EFFECTIVE'),
            self::time($properties, 'ONSET'),
            self::time($properties, 'EXPIRES'),
        );
    }

    /**
     * @param array<array-key, mixed> $properties
     */
    private static function required(array $properties, string $field): string
    {
        return (
            Warning::text($properties[$field] ?? null) ?? throw new SourceException(sprintf(
                'DWD warnings: field "%s" is missing.',
                $field,
            ))
        );
    }

    /**
     * @param array<array-key, mixed> $properties
     */
    private static function time(array $properties, string $field): ?DateTimeImmutable
    {
        $value = $properties[$field] ?? null;
        if (null === $value) {
            return null;
        }

        return (
            Json::time($value) ?? throw new SourceException(sprintf('DWD warnings: field "%s" is not a time.', $field))
        );
    }
}
