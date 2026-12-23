<?php

declare(strict_types=1);

namespace App\Live\View;

use App\Live\Collector\LiveStore;
use App\Live\Collector\Sources;
use App\Live\Model\RadarFrame;
use App\Live\Model\RadarSeries;
use App\Live\Source\SourceException;
use DateTimeImmutable;
use DateTimeInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * Builds the answer of GET /api/radar (docs/PLAN.md section 4): per image the level 0 to 7 of every cell as bytes in
 * Base64, row by row from the north-west, with its time and whether it is measured or forecast, plus the corners of the
 * grid. Stale or missing: no images. If the answer gets larger than max_bytes after gzip, only every second image is
 * sent.
 */
final readonly class RadarView
{
    public function __construct(
        private LiveStore $store,
        private Sources $sources,
        #[Autowire('%app.radar.max_bytes%')]
        private int $maxBytes,
    ) {}

    public function build(DateTimeImmutable $now): string
    {
        $snapshot = $this->store->snapshot(Sources::RADAR);
        $stale = $this->store->isStale(Sources::RADAR, $now);
        $radar = $stale ? null : $this->store->radar();
        $head = [
            'updatedAt' => $snapshot?->dataTime()->format(DateTimeInterface::ATOM),
            'stale' => $stale,
            'source' => $this->sources->label(Sources::RADAR),
            'levelsMmH' => RadarSeries::LEVELS,
        ];
        if (null === $radar) {
            return self::encode($head + self::grid(null, [], 5));
        }
        try {
            $frames = array_map(static fn(RadarFrame $frame): array => [
                'time' => $frame->time->format(DateTimeInterface::ATOM),
                'forecast' => $frame->forecast,
                'levels' => base64_encode($frame->bytes()),
            ], $radar->frames);
        } catch (SourceException) {
            return self::encode(['stale' => true] + $head + self::grid(null, [], 5));
        }
        $body = self::encode($head + self::grid($radar, $frames, 5));
        if (strlen((string) gzencode($body)) <= $this->maxBytes) {
            return $body;
        }
        // Too large: only the images on the full ten minutes
        $tenMinutes = array_values(array_filter(
            $frames,
            static fn(array $frame): bool => 0 === ((int) substr($frame['time'], 14, 2) % 10),
        ));

        return self::encode($head + self::grid($radar, $tenMinutes, 10));
    }

    /**
     * @param list<array{time: string, forecast: bool, levels: string}> $frames
     *
     * @return array<string, mixed>
     */
    private static function grid(?RadarSeries $radar, array $frames, int $stepMinutes): array
    {
        return [
            'run' => $radar?->run->format(DateTimeInterface::ATOM),
            'width' => $radar->width ?? 0,
            'height' => $radar->height ?? 0,
            'corners' => $radar->corners ?? [],
            'town' => null === $radar ? null : ['x' => $radar->townX, 'y' => $radar->townY],
            'stepMinutes' => $stepMinutes,
            'frames' => $frames,
        ];
    }

    /**
     * @param array<string, mixed> $data
     */
    private static function encode(array $data): string
    {
        return json_encode($data, JSON_THROW_ON_ERROR | JSON_PRESERVE_ZERO_FRACTION | JSON_UNESCAPED_SLASHES);
    }
}
