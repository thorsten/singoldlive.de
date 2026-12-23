<?php

declare(strict_types=1);

namespace App\Live\Model;

use App\Live\Source\Json;

/**
 * All charging sites. Only points with a known state count; the rest is reported separately (docs/PLAN.md 5.4).
 */
final readonly class ChargingStatus
{
    /**
     * @param list<ChargingSite> $sites sorted by id
     */
    public function __construct(
        public array $sites,
    ) {}

    /**
     * @param array<array-key, mixed> $data
     */
    public static function fromPayload(array $data): self
    {
        $sites = [];
        foreach (Json::requireList($data, 'sites') as $site) {
            if (!is_array($site)) {
                continue;
            }
            $sites[] = ChargingSite::fromPayload($site);
        }

        return new self($sites);
    }

    public function available(): int
    {
        return array_sum(array_map(static fn(ChargingSite $site): int => $site->available, $this->sites));
    }

    public function occupied(): int
    {
        return array_sum(array_map(static fn(ChargingSite $site): int => $site->occupied, $this->sites));
    }

    /** Points without a usable state: out of service or not reporting */
    public function withoutStatus(): int
    {
        return array_sum(array_map(
            static fn(ChargingSite $site): int => $site->outOfService + $site->unknown,
            $this->sites,
        ));
    }

    /** All points that report a state are taken, and there is at least one such point */
    public function allOccupied(): bool
    {
        return 0 === $this->available() && $this->occupied() > 0;
    }

    /**
     * @return array{sites: list<array<string, scalar|list<string>|null>>}
     */
    public function toPayload(): array
    {
        return ['sites' => array_map(static fn(ChargingSite $site): array => $site->toPayload(), $this->sites)];
    }
}
