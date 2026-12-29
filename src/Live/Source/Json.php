<?php

declare(strict_types=1);

namespace App\Live\Source;

use DateTimeImmutable;
use DateTimeZone;
use Exception;

/**
 * Typed access to decoded JSON, which is mixed by nature. The optional readers return null, the required ones throw a
 * SourceException that names the field.
 */
final class Json
{
    public static function at(mixed $data, string ...$keys): mixed
    {
        foreach ($keys as $key) {
            if (!is_array($data) || !array_key_exists($key, $data)) {
                return null;
            }
            $data = $data[$key];
        }

        return $data;
    }

    /**
     * @return list<mixed>
     */
    public static function listOf(mixed $value): array
    {
        return is_array($value) && array_is_list($value) ? $value : [];
    }

    public static function string(mixed $value): ?string
    {
        if (is_int($value)) {
            return (string) $value;
        }
        if (!is_string($value)) {
            return null;
        }
        $value = trim($value);

        return '' === $value ? null : $value;
    }

    public static function float(mixed $value): ?float
    {
        return is_int($value) || is_float($value) ? (float) $value : null;
    }

    public static function int(mixed $value): ?int
    {
        $float = is_float($value) && floor($value) === $value;

        return is_int($value) || $float ? (int) $value : null;
    }

    /** ISO 8601, in UTC; values without offset count as UTC */
    public static function time(mixed $value): ?DateTimeImmutable
    {
        $raw = self::string($value);
        if (null === $raw) {
            return null;
        }
        try {
            return new DateTimeImmutable($raw, new DateTimeZone('UTC'))->setTimezone(new DateTimeZone('UTC'));
        } catch (Exception) {
            return null;
        }
    }

    public static function requireString(mixed $data, string $field): string
    {
        return self::string(self::at($data, ...explode('.', $field))) ?? self::missing($field);
    }

    public static function requireFloat(mixed $data, string $field): float
    {
        return self::float(self::at($data, ...explode('.', $field))) ?? self::missing($field);
    }

    /** $prefix only names the place in the message, for fields of a block that was read on its own */
    public static function requireInt(mixed $data, string $field, string $prefix = ''): int
    {
        return (
            self::int(self::at($data, ...explode('.', $field))) ?? self::missing(
                '' === $prefix ? $field : $prefix . '.' . $field,
            )
        );
    }

    public static function requireTime(mixed $data, string $field): DateTimeImmutable
    {
        return self::time(self::at($data, ...explode('.', $field))) ?? self::missing($field);
    }

    public static function requireBool(mixed $data, string $field): bool
    {
        $value = self::at($data, ...explode('.', $field));

        return is_bool($value) ? $value : self::missing($field);
    }

    /**
     * @return list<mixed>
     */
    public static function requireList(mixed $data, string $field): array
    {
        $value = self::at($data, ...explode('.', $field));

        return is_array($value) && array_is_list($value) ? $value : self::missing($field);
    }

    private static function missing(string $field): never
    {
        throw new SourceException(sprintf('Field "%s" is missing or has the wrong type.', $field));
    }
}
