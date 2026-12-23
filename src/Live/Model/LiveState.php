<?php

declare(strict_types=1);

namespace App\Live\Model;

use App\Live\Radar\RainOutlook;
use DateTimeImmutable;

/**
 * What is known at one moment. A source that is missing or stale is null, so rules never build on old data
 * (docs/PLAN.md 5.1). $rain is the outlook from a fresh radar, null without one.
 */
final readonly class LiveState
{
    public function __construct(
        public DateTimeImmutable $now,
        public ?TrainBoard $trains = null,
        public ?SolarNow $solar = null,
        public ?ChargingStatus $charging = null,
        public ?Weather $weather = null,
        public ?RainOutlook $rain = null,
    ) {}

    /** Does it fall in the town? From the radar while it is fresh, else from Open-Meteo; null without both */
    public function precipitation(): ?Precipitation
    {
        return Precipitation::of($this->rain, $this->weather);
    }
}
