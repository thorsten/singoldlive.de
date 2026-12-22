<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\LiveSnapshot;
use DateTimeImmutable;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/**
 * @extends ServiceEntityRepository<LiveSnapshot>
 */
final class LiveSnapshotRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, LiveSnapshot::class);
    }

    public function forSource(string $source): ?LiveSnapshot
    {
        return $this->findOneBy(['source' => $source]);
    }

    /**
     * Creates or overwrites the snapshot of a source. Flushing is left to the caller.
     *
     * @param array<array-key, mixed> $payload
     */
    public function store(
        string $source,
        DateTimeImmutable $fetchedAt,
        ?DateTimeImmutable $sourceTime,
        array $payload,
    ): LiveSnapshot {
        $snapshot = $this->forSource($source);
        if (null === $snapshot) {
            $snapshot = new LiveSnapshot($source, $fetchedAt, $sourceTime, $payload);
            $this->getEntityManager()->persist($snapshot);

            return $snapshot;
        }
        $snapshot->replace($fetchedAt, $sourceTime, $payload);

        return $snapshot;
    }
}
