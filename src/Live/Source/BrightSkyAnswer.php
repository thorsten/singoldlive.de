<?php

declare(strict_types=1);

namespace App\Live\Source;

use App\Live\Model\RadarSeries;
use App\Live\Radar\RadarCells;
use App\Live\Radar\RadarGrid;

/**
 * Reads the answer of Bright Sky's GET /radar: images, the run they belong to, corners and size of the grid. Images
 * that cannot be read are left out and count as a gap.
 */
final class BrightSkyAnswer
{
    /**
     * @param array<array-key, mixed> $data the decoded answer of GET /radar
     */
    public static function read(array $data, float $longitude, float $latitude): RadarSeries
    {
        $corners = BrightSkyGeometry::corners(Json::at($data, 'geometry', 'coordinates'));
        $rows = Json::requireList($data, 'radar');
        $run = null;
        $grids = [];
        foreach ($rows as $row) {
            $time = Json::time(Json::at($row, 'timestamp'));
            $source = Json::string(Json::at($row, 'source'));
            $packed = Json::string(Json::at($row, 'precipitation_5'));
            if (null === $time || null === $source || null === $packed) {
                continue;
            }
            // "RADARCOMP::RV::2026-12-23T04:45:00+00:00": the run stands after the last "::"
            $parts = explode('::', $source);
            $started = Json::time(end($parts));
            $values = RadarCells::unpack($packed);
            if (null === $started || null === $values) {
                continue;
            }
            $run = null === $run || $started > $run ? $started : $run;
            $grids[$time->getTimestamp()] = ['time' => $time, 'values' => $values];
        }
        if (null === $run || [] === $grids) {
            throw new SourceException('Bright Sky: no readable radar image.');
        }
        ksort($grids);
        [$width, $height] = BrightSkyGeometry::size($data, count(reset($grids)['values']));
        $town = RadarGrid::position($corners, $width, $height, $longitude, $latitude);
        BrightSkyGeometry::checkPosition($data, $town);

        $frames = [];
        foreach ($grids as $grid) {
            // An image of another size than the grid is a gap
            if (count($grid['values']) !== ($width * $height)) {
                continue;
            }
            $frames[] = RadarCells::frame($grid['time'], $grid['time'] > $run, $grid['values'], $width, $height, $town);
        }

        return new RadarSeries($run, $width, $height, $corners, round($town['x'], 2), round($town['y'], 2), $frames);
    }
}
