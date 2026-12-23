<?php

declare(strict_types=1);

namespace App\Live\Radar;

use App\Live\Model\RadarFrame;
use App\Live\Model\RadarSeries;
use App\Live\Source\Zlib;
use DateTimeImmutable;

/**
 * The cells of one radar image: from the packed form of the source to levels and to the mean around the town. Pure.
 */
final class RadarCells
{
    /**
     * "compressed": Base64, zlib, 2-byte integers, little endian.
     *
     * @return list<int>|null
     */
    public static function unpack(string $packed): ?array
    {
        $compressed = base64_decode($packed, true);
        $bytes = false === $compressed ? null : Zlib::decode($compressed);
        if (null === $bytes || '' === $bytes || 0 !== (strlen($bytes) % 2)) {
            return null;
        }
        $values = unpack('v*', $bytes);

        return false === $values ? null : array_values($values);
    }

    /**
     * @param list<int>                 $values row by row from the north-west
     * @param array{x: float, y: float} $town
     */
    public static function frame(
        DateTimeImmutable $time,
        bool $forecast,
        array $values,
        int $width,
        int $height,
        array $town,
    ): RadarFrame {
        $levels = '';
        $max = 0;
        foreach ($values as $value) {
            $max = max($max, $value);
            $levels .= chr(RadarSeries::level($value * RadarSeries::MM_PER_HOUR));
        }
        // Mean of the 3 × 3 cells around the cell of the town centre
        $column = min($width - 2, max(1, (int) floor($town['x'])));
        $row = min($height - 2, max(1, (int) floor($town['y'])));
        $sum = 0;
        for ($j = $row - 1; $j <= ($row + 1); ++$j) {
            for ($i = $column - 1; $i <= ($column + 1); ++$i) {
                $sum += $values[($j * $width) + $i] ?? 0;
            }
        }

        return new RadarFrame(
            $time,
            $forecast,
            round(($sum / 9) * RadarSeries::MM_PER_HOUR, 3),
            round($max * RadarSeries::MM_PER_HOUR, 2),
            RadarFrame::pack($levels),
        );
    }
}
