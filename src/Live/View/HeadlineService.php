<?php

declare(strict_types=1);

namespace App\Live\View;

use App\Live\Collector\LiveStore;
use App\Live\Rule\Headline;
use App\Live\Rule\HeadlineSelector;
use App\Repository\LiveSnapshotRepository;
use DateTimeImmutable;
use Doctrine\ORM\EntityManagerInterface;

/**
 * The current headline. The last one is kept as snapshot "headline", so the two-minute hold of docs/PLAN.md 5.5 works
 * across requests; it is only written when key or one of the texts change.
 */
final readonly class HeadlineService
{
    public const string SNAPSHOT = 'headline';

    public function __construct(
        private HeadlineSelector $selector,
        private LiveStore $store,
        private LiveSnapshotRepository $snapshots,
        private EntityManagerInterface $entityManager,
    ) {}

    public function current(DateTimeImmutable $now): Headline
    {
        $stored = $this->snapshots->forSource(self::SNAPSHOT);
        $previous = null === $stored ? null : Headline::fromPayload($stored->payload);
        $headline = $this->selector->select($this->store->state($now), $previous);

        if (
            null === $previous
            || $previous->key !== $headline->key
            || $previous->text !== $headline->text
            || $previous->short !== $headline->short
        ) {
            $this->snapshots->store(self::SNAPSHOT, $now, $headline->since, $headline->toPayload());
            $this->entityManager->flush();
        }

        return $headline;
    }
}
