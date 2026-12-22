<?php

declare(strict_types=1);

namespace App\Live\Model;

use DateTimeImmutable;

/**
 * What is known at one moment. A source that is missing or stale is null, so rules never build on old data
 * (docs/PLAN.md 5.1).
 */
final readonly class LiveState
{
    public function __construct(
        public DateTimeImmutable $now,
        public ?TrainBoard $trains = null,
        public ?SolarNow $solar = null,
        public ?ChargingStatus $charging = null,
        public ?Weather $weather = null,
    ) {}
}
