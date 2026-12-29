<?php

declare(strict_types=1);

namespace App\Live\Model;

use App\Live\Source\Json;
use DateTimeImmutable;
use DateTimeInterface;

/**
 * All charging sites and the totals of their points (docs/PLAN.md 5.4). The totals come from Singoldstrom; they are
 * only counted here when the answer has none. Whether the states are current is a second question: Singoldstrom names
 * when it last fetched them (liveSource.fetchedAt), and after LIVE_MINUTES only the number of points is left.
 */
final readonly class ChargingStatus
{
    /** As on /ladesaeulen of Singoldstrom: an older live fetch shows no live number */
    public const int LIVE_MINUTES = 30;

    public ChargingTotals $totals;

    /**
     * @param list<ChargingSite> $sites sorted by id
     * @param ChargingTotals|null $totals null: counted from the sites
     * @param DateTimeImmutable|null $liveFetchedAt when Singoldstrom last fetched the states; null if it says nothing
     */
    public function __construct(
        public array $sites,
        ?ChargingTotals $totals = null,
        public ?DateTimeImmutable $liveFetchedAt = null,
    ) {
        $this->totals = $totals ?? ChargingTotals::ofSites($sites);
    }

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
        $totals = $data['totals'] ?? null;

        return new self(
            $sites,
            is_array($totals) ? ChargingTotals::fromPayload($totals) : null,
            Json::time($data['liveFetchedAt'] ?? null),
        );
    }

    /** The totals while the states are current, else null: then only totals->chargePoints may be shown */
    public function live(DateTimeImmutable $now): ?ChargingTotals
    {
        if (null === $this->liveFetchedAt) {
            return null;
        }
        $age = $now->getTimestamp() - $this->liveFetchedAt->getTimestamp();

        return $age > (self::LIVE_MINUTES * 60) ? null : $this->totals;
    }

    /** All points that report a current state are taken, and there is at least one such point */
    public function allOccupied(DateTimeImmutable $now): bool
    {
        $live = $this->live($now);

        return null !== $live && 0 === $live->available && $live->occupied > 0;
    }

    /**
     * @return array{sites: list<array<string, scalar|list<string>|null>>, totals: array<string, int>, liveFetchedAt: string|null}
     */
    public function toPayload(): array
    {
        return [
            'sites' => array_map(static fn(ChargingSite $site): array => $site->toPayload(), $this->sites),
            'totals' => $this->totals->toPayload(),
            'liveFetchedAt' => $this->liveFetchedAt?->format(DateTimeInterface::ATOM),
        ];
    }
}
