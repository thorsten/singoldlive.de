<?php

declare(strict_types=1);

namespace App\Live\Model;

use App\Live\Source\Json;
use App\Live\Source\SourceException;
use DateTimeImmutable;
use DateTimeInterface;

/**
 * Radar images of the DWD around the town, measured and forecast, as Bright Sky delivers them
 * (data/raw/regen/AUFTRAG.md, docs/PLAN.md 3.7). Only the last answer is kept, no time series.
 */
final readonly class RadarSeries
{
    /** Lower bounds of the levels 1 to 7 in mm per hour; below the first one a cell counts as dry (level 0) */
    public const array LEVELS = [0.25, 1.0, 2.5, 5.0, 10.0, 25.0, 50.0];

    /** The values of the source are 0.01 mm per 5 minutes: times 0.12 gives mm per hour */
    public const float MM_PER_HOUR = 0.12;

    /**
     * @param DateTimeImmutable                $run     newest run of the source: frames after it are forecast
     * @param list<array{0: float, 1: float}> $corners [lon, lat] of the north-west, south-west, south-east and
     *                                                 north-east corner of the grid
     * @param float                            $townX   column of the town centre, 0 at the western edge
     * @param float                            $townY   row of the town centre, 0 at the northern edge
     * @param list<RadarFrame>                 $frames  ascending by time
     */
    public function __construct(
        public DateTimeImmutable $run,
        public int $width,
        public int $height,
        public array $corners,
        public float $townX,
        public float $townY,
        public array $frames,
    ) {}

    /**
     * @param array<array-key, mixed> $data
     */
    public static function fromPayload(array $data): self
    {
        $corners = [];
        foreach (Json::requireList($data, 'corners') as $corner) {
            $lon = Json::float(Json::at($corner, '0'));
            $lat = Json::float(Json::at($corner, '1'));
            if (null === $lon || null === $lat) {
                throw new SourceException('Radar: a corner is not a pair of numbers.');
            }
            $corners[] = [$lon, $lat];
        }
        $frames = [];
        foreach (Json::requireList($data, 'frames') as $frame) {
            if (!is_array($frame)) {
                throw new SourceException('Radar: a frame is not an object.');
            }
            $frames[] = RadarFrame::fromPayload($frame);
        }

        return new self(
            Json::requireTime($data, 'run'),
            (int) Json::requireFloat($data, 'width'),
            (int) Json::requireFloat($data, 'height'),
            $corners,
            Json::requireFloat($data, 'townX'),
            Json::requireFloat($data, 'townY'),
            $frames,
        );
    }

    /**
     * @return array<string, mixed>
     */
    public function toPayload(): array
    {
        return [
            'run' => $this->run->format(DateTimeInterface::ATOM),
            'width' => $this->width,
            'height' => $this->height,
            'corners' => $this->corners,
            'townX' => $this->townX,
            'townY' => $this->townY,
            'frames' => array_map(static fn(RadarFrame $frame): array => $frame->toPayload(), $this->frames),
        ];
    }

    /** Level 0 to 7 of a value in mm per hour */
    public static function level(float $mmH): int
    {
        $level = 0;
        foreach (self::LEVELS as $bound) {
            if ($mmH < $bound) {
                break;
            }
            ++$level;
        }

        return $level;
    }
}
