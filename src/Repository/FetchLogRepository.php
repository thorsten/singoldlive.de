<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\FetchLog;
use DateTimeImmutable;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/**
 * @extends ServiceEntityRepository<FetchLog>
 */
final class FetchLogRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, FetchLog::class);
    }

    /** Last fetch of a source, successful or not: the measure for the fetch interval */
    public function lastAttempt(string $source): ?FetchLog
    {
        return $this->findOneBy(['source' => $source], ['startedAt' => 'DESC', 'id' => 'DESC']);
    }

    public function lastError(string $source): ?FetchLog
    {
        return $this->findOneBy(['source' => $source, 'status' => FetchLog::ERROR], [
            'startedAt' => 'DESC',
            'id' => 'DESC',
        ]);
    }

    public function deleteBefore(DateTimeImmutable $before): int
    {
        $deleted = $this
            ->createQueryBuilder('f')
            ->delete()
            ->where('f.startedAt < :before')
            ->setParameter('before', $before, 'datetime_immutable')
            ->getQuery()
            ->execute();

        return is_int($deleted) ? $deleted : 0;
    }
}
