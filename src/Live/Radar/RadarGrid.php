<?php

declare(strict_types=1);

namespace App\Live\Radar;

use App\Live\Source\SourceException;

/**
 * Where a place lies in the radar grid. The grid of the DWD is polar stereographic: its cells are about 0.935 km wide
 * here, not 1 km, and slightly turned against north. In the plane of that projection the grid is straight, so the
 * place is found bilinearly from the four corners there. Longitude and latitude themselves bend too much: over 76 km
 * the row would be off by 0.14 cells (docs/DECISIONS.md). Pure.
 */
final class RadarGrid
{
    /**
     * Column and row of a place, 0/0 at the north-west corner, width/height at the south-east corner. Cell (i, j)
     * covers i to i + 1 and j to j + 1.
     *
     * @param list<array{0: float, 1: float}> $corners [lon, lat] north-west, south-west, south-east, north-east
     *
     * @return array{x: float, y: float}
     */
    public static function position(array $corners, int $width, int $height, float $lon, float $lat): array
    {
        if (4 !== count($corners)) {
            throw new SourceException('Radar: the grid needs four corners.');
        }
        [$nw, $sw, $se, $ne] = array_map(static fn(array $corner): array => self::plane(
            $corner[0],
            $corner[1],
        ), $corners);
        $target = self::plane($lon, $lat);
        $u = 0.5;
        $v = 0.5;
        // Newton steps on the bilinear map; it is nearly linear, so few steps are enough
        for ($step = 0; $step < 8; ++$step) {
            $west = self::mix($nw, $sw, $v);
            $east = self::mix($ne, $se, $v);
            $north = self::mix($nw, $ne, $u);
            $south = self::mix($sw, $se, $u);
            $point = self::mix($west, $east, $u);
            $du = [$east[0] - $west[0], $east[1] - $west[1]];
            $dv = [$south[0] - $north[0], $south[1] - $north[1]];
            $det = ($du[0] * $dv[1]) - ($dv[0] * $du[1]);
            if (0.0 === $det) {
                throw new SourceException('Radar: the corners of the grid do not span an area.');
            }
            $rx = $target[0] - $point[0];
            $ry = $target[1] - $point[1];
            $u += (($rx * $dv[1]) - ($dv[0] * $ry)) / $det;
            $v += (($du[0] * $ry) - ($du[1] * $rx)) / $det;
        }

        return ['x' => $u * $width, 'y' => $v * $height];
    }

    /**
     * @param array{0: float, 1: float} $from
     * @param array{0: float, 1: float} $to
     *
     * @return array{0: float, 1: float}
     */
    private static function mix(array $from, array $to, float $share): array
    {
        return [$from[0] + (($to[0] - $from[0]) * $share), $from[1] + (($to[1] - $from[1]) * $share)];
    }

    /**
     * Polar stereographic plane around the north pole (sphere, any scale and turn: both drop out of the bilinear map).
     *
     * @return array{0: float, 1: float}
     */
    private static function plane(float $lon, float $lat): array
    {
        $radius = tan((M_PI / 4) - (deg2rad($lat) / 2));

        return [$radius * sin(deg2rad($lon)), -$radius * cos(deg2rad($lon))];
    }
}
