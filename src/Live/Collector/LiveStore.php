<?php

declare(strict_types=1);

namespace App\Live\Collector;

use App\Entity\LiveSnapshot;
use App\Live\Model\ChargingStatus;
use App\Live\Model\LiveState;
use App\Live\Model\SolarNow;
use App\Live\Model\TrainBoard;
use App\Live\Model\Weather;
use App\Live\Source\SourceException;
use App\Repository\LiveSnapshotRepository;
use DateTimeImmutable;

/**
 * Reads the stored snapshots back as models and decides what is stale (docs/PLAN.md 5.1).
 */
final readonly class LiveStore
{
    public function __construct(
        private LiveSnapshotRepository $snapshots,
        private Sources $sources,
    ) {}

    public function snapshot(string $source): ?LiveSnapshot
    {
        return $this->snapshots->forSource($source);
    }

    /** Stale: nothing stored, data older than the limit or, for trains, Singoldtakt's own collector is stale */
    public function isStale(string $source, DateTimeImmutable $now): bool
    {
        $snapshot = $this->snapshot($source);
        if (null === $snapshot) {
            return true;
        }
        $age = $now->getTimestamp() - $snapshot->dataTime()->getTimestamp();
        if ($age > ($this->sources->staleMinutes($source) * 60)) {
            return true;
        }

        return Sources::TRAINS === $source && true === ($snapshot->payload['collector']['stale'] ?? false);
    }

    /**
     * The state at $now. Stale sources are left out, so rules never use old data.
     */
    public function state(DateTimeImmutable $now): LiveState
    {
        $use = fn(string $source): ?LiveSnapshot => $this->isStale($source, $now) ? null : $this->snapshot($source);

        return new LiveState(
            $now,
            self::model($use(Sources::TRAINS), TrainBoard::fromPayload(...)),
            self::model($use(Sources::SOLAR), SolarNow::fromPayload(...)),
            self::model($use(Sources::CHARGING), ChargingStatus::fromPayload(...)),
            self::model($use(Sources::WEATHER), Weather::fromPayload(...)),
        );
    }

    /**
     * @template T
     *
     * @param callable(array<array-key, mixed>): T $reader
     *
     * @return T|null
     */
    private static function model(?LiveSnapshot $snapshot, callable $reader): mixed
    {
        if (null === $snapshot) {
            return null;
        }
        try {
            return $reader($snapshot->payload);
        } catch (SourceException) {
            // A snapshot written by an older version that no longer fits: treat it like no data
            return null;
        }
    }
}
