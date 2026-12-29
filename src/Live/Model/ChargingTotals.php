<?php

declare(strict_types=1);

namespace App\Live\Model;

use App\Live\Source\Json;

/**
 * The charging points of all sites, as Singoldstrom counts them once on its server ("totals" of
 * GET /api/charging-stations): available + occupied + outOfService + unknown + withoutLive is chargePoints.
 */
final readonly class ChargingTotals
{
    public function __construct(
        /** All points; per site the larger number of register and live source */
        public int $chargePoints,
        public int $available,
        public int $occupied,
        public int $outOfService,
        /** The point has a live entry, but no current or no reported state */
        public int $unknown,
        /** No source reports a state for this point */
        public int $withoutLive,
    ) {}

    /**
     * All six numbers are required: a half answer would show sums that do not add up.
     *
     * @param array<array-key, mixed> $data
     */
    public static function fromPayload(array $data): self
    {
        return new self(
            Json::requireInt($data, 'chargePoints', 'totals'),
            Json::requireInt($data, 'available', 'totals'),
            Json::requireInt($data, 'occupied', 'totals'),
            Json::requireInt($data, 'outOfService', 'totals'),
            Json::requireInt($data, 'unknown', 'totals'),
            Json::requireInt($data, 'withoutLive', 'totals'),
        );
    }

    /**
     * The own count, for answers without "totals" (Singoldstrom before 29.12.2026) and snapshots stored before.
     *
     * @param list<ChargingSite> $sites
     */
    public static function ofSites(array $sites): self
    {
        $available = 0;
        $occupied = 0;
        $outOfService = 0;
        $unknown = 0;
        $withoutLive = 0;
        foreach ($sites as $site) {
            $available += $site->available;
            $occupied += $site->occupied;
            $outOfService += $site->outOfService;
            $unknown += $site->unknown;
            $withoutLive += $site->withoutLive;
        }

        return new self(
            $available + $occupied + $outOfService + $unknown + $withoutLive,
            $available,
            $occupied,
            $outOfService,
            $unknown,
            $withoutLive,
        );
    }

    /** Points that are neither free nor taken: out of service, state not current, or no state at all */
    public function withoutStatus(): int
    {
        return $this->outOfService + $this->unknown + $this->withoutLive;
    }

    /**
     * @return array<string, int>
     */
    public function toPayload(): array
    {
        return [
            'chargePoints' => $this->chargePoints,
            'available' => $this->available,
            'occupied' => $this->occupied,
            'outOfService' => $this->outOfService,
            'unknown' => $this->unknown,
            'withoutLive' => $this->withoutLive,
        ];
    }
}
