<?php

declare(strict_types=1);

namespace App\Live\Model;

use App\Live\Source\Json;
use App\Live\Source\SourceException;
use App\Live\Source\Zlib;
use DateTimeImmutable;
use DateTimeInterface;

/**
 * One radar image: precipitation in the five minutes before $time. Kept are the mean around the town centre, the
 * strongest cell and one level (0 to 7, RadarSeries::LEVELS) per cell, row by row from the north-west.
 */
final readonly class RadarFrame
{
    /**
     * @param string $levels one byte per cell, zlib-compressed and Base64-encoded for the JSON column
     */
    public function __construct(
        public DateTimeImmutable $time,
        public bool $forecast,
        public float $townMmH,
        public float $maxMmH,
        public string $levels,
    ) {}

    /**
     * @param array<array-key, mixed> $data
     */
    public static function fromPayload(array $data): self
    {
        return new self(
            Json::requireTime($data, 'time'),
            Json::requireBool($data, 'forecast'),
            Json::requireFloat($data, 'townMmH'),
            Json::requireFloat($data, 'maxMmH'),
            Json::requireString($data, 'levels'),
        );
    }

    /**
     * @return array<string, scalar>
     */
    public function toPayload(): array
    {
        return [
            'time' => $this->time->format(DateTimeInterface::ATOM),
            'forecast' => $this->forecast,
            'townMmH' => $this->townMmH,
            'maxMmH' => $this->maxMmH,
            'levels' => $this->levels,
        ];
    }

    public static function pack(string $bytes): string
    {
        return base64_encode((string) gzcompress($bytes, 9));
    }

    /** The levels as raw bytes, one per cell */
    public function bytes(): string
    {
        $packed = base64_decode($this->levels, true);
        $bytes = false === $packed ? null : Zlib::decode($packed);
        if (null === $bytes) {
            throw new SourceException('Radar: stored levels cannot be read.');
        }

        return $bytes;
    }
}
