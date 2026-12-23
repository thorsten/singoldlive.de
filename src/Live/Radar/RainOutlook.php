<?php

declare(strict_types=1);

namespace App\Live\Radar;

use App\Live\Model\RadarSeries;
use DateTimeImmutable;

/**
 * What the radar says for the town: dry, falling or coming, with start, end and strongest value. Decisive is the mean
 * of the 3 × 3 cells around the town centre. Precipitation counts from the threshold on in at least two images in a
 * row, and it ends with two dry images in a row. The clock decides which image stands for now, if need be one of the
 * forecast. Pure: same images, same clock, same answer.
 */
final readonly class RainOutlook
{
    public const string DRY = 'dry';
    public const string FALLING = 'falling';
    public const string COMING = 'coming';

    /** The image for now may be this old (seconds); with a longer gap the radar says nothing */
    private const int MAX_GAP = 600;

    /**
     * @param DateTimeImmutable      $frameTime time of the image that stands for now
     * @param DateTimeImmutable|null $startsAt  coming: start, on the five-minute grid of the images
     * @param DateTimeImmutable|null $endsAt    first dry image after the precipitation; null: not within the images
     * @param float                  $nowMmH    mm per hour around the town centre now
     * @param float|null             $peakMmH   strongest value while it falls; null when dry
     * @param DateTimeImmutable      $horizon   the last image: nothing is known beyond it
     */
    public function __construct(
        public string $state,
        public DateTimeImmutable $frameTime,
        public ?DateTimeImmutable $startsAt,
        public ?DateTimeImmutable $endsAt,
        public float $nowMmH,
        public ?float $peakMmH,
        public DateTimeImmutable $horizon,
    ) {}

    /**
     * @param float $thresholdMmH    precipitation counts from here on
     * @param int   $announceMinutes a start further away than this is not named: the forecast gets too uncertain
     *
     * @return self|null null when no image stands for now (none yet, or a gap)
     */
    public static function from(
        RadarSeries $radar,
        DateTimeImmutable $now,
        float $thresholdMmH,
        int $announceMinutes,
    ): ?self {
        $frames = $radar->frames;
        $current = null;
        foreach ($frames as $index => $frame) {
            if ($frame->time <= $now) {
                $current = $index;
            }
        }
        if (null === $current || ($now->getTimestamp() - $frames[$current]->time->getTimestamp()) > self::MAX_GAP) {
            return null;
        }
        $wet = self::wet($radar, $thresholdMmH);
        $last = count($frames) - 1;
        $horizon = $frames[$last]->time;
        $nowMmH = $frames[$current]->townMmH;

        if ($wet[$current]) {
            $end = self::next($wet, $current, false);

            return new self(
                self::FALLING,
                $frames[$current]->time,
                null,
                null === $end ? null : $frames[$end]->time,
                $nowMmH,
                self::peak($radar, self::start($wet, $current), $end ?? ($last + 1)),
                $horizon,
            );
        }
        $start = self::next($wet, $current, true);
        $limit = $now->getTimestamp() + ($announceMinutes * 60);
        if (null === $start || $frames[$start]->time->getTimestamp() > $limit) {
            return new self(self::DRY, $frames[$current]->time, null, null, $nowMmH, null, $horizon);
        }
        $end = self::next($wet, $start, false);

        return new self(
            self::COMING,
            $frames[$current]->time,
            $frames[$start]->time,
            null === $end ? null : $frames[$end]->time,
            $nowMmH,
            self::peak($radar, $start, $end ?? ($last + 1)),
            $horizon,
        );
    }

    /** Whole minutes until the start, rounded to five and at least five: always said with "etwa" */
    public function minutesUntilStart(DateTimeImmutable $now): ?int
    {
        if (null === $this->startsAt) {
            return null;
        }
        $minutes = ($this->startsAt->getTimestamp() - $now->getTimestamp()) / 60;

        return max(5, (int) round($minutes / 5) * 5);
    }

    /**
     * Per image: does it fall? A change needs two images in a row and counts from the first of the two.
     *
     * @return list<bool>
     */
    private static function wet(RadarSeries $radar, float $threshold): array
    {
        $raw = array_map(static fn($frame): bool => $frame->townMmH >= $threshold, $radar->frames);
        $count = count($raw);
        $state = false;
        $wet = [];
        foreach ($raw as $index => $value) {
            // The last image has no successor: it cannot start or end anything on its own
            if ($value !== $state && ($index + 1) < $count && $raw[$index + 1] === $value) {
                $state = $value;
            }
            $wet[] = $state;
        }

        return $wet;
    }

    /**
     * @param list<bool> $wet
     */
    private static function next(array $wet, int $from, bool $value): ?int
    {
        $count = count($wet);
        for ($index = $from + 1; $index < $count; ++$index) {
            if ($wet[$index] === $value) {
                return $index;
            }
        }

        return null;
    }

    /**
     * @param list<bool> $wet
     */
    private static function start(array $wet, int $from): int
    {
        while ($from > 0 && $wet[$from - 1]) {
            --$from;
        }

        return $from;
    }

    private static function peak(RadarSeries $radar, int $from, int $until): float
    {
        $peak = 0.0;
        for ($index = $from; $index < $until; ++$index) {
            $peak = max($peak, $radar->frames[$index]->townMmH);
        }

        return $peak;
    }
}
