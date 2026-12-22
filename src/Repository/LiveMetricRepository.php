<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\LiveMetric;
use DateTimeImmutable;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/**
 * @extends ServiceEntityRepository<LiveMetric>
 */
final class LiveMetricRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, LiveMetric::class);
    }

    /**
     * Adds a value unless the series already has one for this moment (the source did not change since the last
     * fetch). Flushing is left to the caller.
     */
    public function add(string $metric, DateTimeImmutable $measuredAt, float $value): bool
    {
        if (null !== $this->findOneBy(['metric' => $metric, 'measuredAt' => $measuredAt])) {
            return false;
        }
        $this->getEntityManager()->persist(new LiveMetric($metric, $measuredAt, $value));

        return true;
    }

    /** Highest value of a series in [from, until) */
    public function peak(string $metric, DateTimeImmutable $from, DateTimeImmutable $until): ?LiveMetric
    {
        $result = $this
            ->createQueryBuilder('m')
            ->where('m.metric = :metric')
            ->andWhere('m.measuredAt >= :from')
            ->andWhere('m.measuredAt < :until')
            ->setParameter('metric', $metric)
            ->setParameter('from', $from, 'datetime_immutable')
            ->setParameter('until', $until, 'datetime_immutable')
            ->orderBy('m.value', 'DESC')
            ->addOrderBy('m.measuredAt', 'ASC')
            ->setMaxResults(1)
            ->getQuery()
            ->getOneOrNullResult();

        return $result instanceof LiveMetric ? $result : null;
    }

    public function deleteBefore(DateTimeImmutable $before): int
    {
        $deleted = $this
            ->createQueryBuilder('m')
            ->delete()
            ->where('m.measuredAt < :before')
            ->setParameter('before', $before, 'datetime_immutable')
            ->getQuery()
            ->execute();

        return is_int($deleted) ? $deleted : 0;
    }
}
