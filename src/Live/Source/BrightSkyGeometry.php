<?php

declare(strict_types=1);

namespace App\Live\Source;

/**
 * Corners and size of the grid in the answer of Bright Sky's GET /radar.
 */
final class BrightSkyGeometry
{
    /** The place the answer names for the town may differ this much (cells) from the one found from the corners */
    private const float POSITION_TOLERANCE = 0.5;

    /** "latlon_position" counts from the middle of the first cell, the corners from its outer edge */
    private const float CELL_MIDDLE = 0.5;

    /**
     * The four corners as [lon, lat]: north-west, south-west, south-east, north-east. Accepted flat or as a GeoJSON
     * ring (one level deeper, first point repeated at the end).
     *
     * @return list<array{0: float, 1: float}>
     */
    public static function corners(mixed $coordinates): array
    {
        $points = Json::listOf($coordinates);
        if (1 === count($points) && is_array($points[0]) && is_array($points[0][0] ?? null)) {
            $points = Json::listOf($points[0]);
        }
        $corners = [];
        foreach (array_slice($points, 0, 4) as $point) {
            $lon = Json::float(Json::at($point, '0'));
            $lat = Json::float(Json::at($point, '1'));
            if (null !== $lon && null !== $lat) {
                $corners[] = [$lon, $lat];
            }
        }
        if (4 !== count($corners) || $corners[0][1] <= $corners[1][1] || $corners[0][0] >= $corners[3][0]) {
            throw new SourceException('Bright Sky: field "geometry" does not name four corners from the north-west.');
        }

        return $corners;
    }

    /**
     * Width and height from "bbox" (top, left, bottom, right, edges inclusive), else a square.
     *
     * @param array<array-key, mixed> $data
     *
     * @return array{0: int, 1: int}
     */
    public static function size(array $data, int $cells): array
    {
        $box = array_map(Json::int(...), Json::listOf(Json::at($data, 'bbox')));
        if (4 === count($box) && null !== $box[0] && null !== $box[1] && null !== $box[2] && null !== $box[3]) {
            $width = $box[3] - $box[1] + 1;
            $height = $box[2] - $box[0] + 1;
            if ($width > 0 && $height > 0 && ($width * $height) === $cells) {
                return [$width, $height];
            }
        }
        $side = (int) round(sqrt($cells));
        if (($side * $side) !== $cells) {
            throw new SourceException('Bright Sky: the size of the radar grid is unknown.');
        }

        return [$side, $side];
    }

    /**
     * The answer names the place itself ("latlon_position"). If the corners lead somewhere else, the grid is not
     * understood and nothing is drawn from it. Bright Sky counts from the middle of the first cell, the corners span
     * the outer edges: its number is half a cell smaller (real answer of 29.12.2026: 39.816/40.167 against
     * 40.316/40.665 by the corners).
     *
     * @param array<array-key, mixed>   $data
     * @param array{x: float, y: float} $town
     */
    public static function checkPosition(array $data, array $town): void
    {
        $x = Json::float(Json::at($data, 'latlon_position', 'x'));
        $y = Json::float(Json::at($data, 'latlon_position', 'y'));
        if (null === $x || null === $y) {
            return;
        }
        $column = $town['x'] - self::CELL_MIDDLE;
        $row = $town['y'] - self::CELL_MIDDLE;
        if (abs($x - $column) > self::POSITION_TOLERANCE || abs($y - $row) > self::POSITION_TOLERANCE) {
            throw new SourceException(sprintf(
                'Bright Sky: the town lies at %.1f/%.1f by the corners, but at %.1f/%.1f by "latlon_position".',
                $column,
                $row,
                $x,
                $y,
            ));
        }
    }
}
