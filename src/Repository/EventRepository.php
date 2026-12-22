<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\Event;
use DateTimeImmutable;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/**
 * @extends ServiceEntityRepository<Event>
 */
final class EventRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, Event::class);
    }

    /**
     * @return list<Event> newest first
     */
    public function latest(int $limit): array
    {
        /** @var list<Event> */
        return $this->findBy([], ['occurredAt' => 'DESC', 'id' => 'DESC'], $limit);
    }

    public function has(string $dedupeKey): bool
    {
        return null !== $this->findOneBy(['dedupeKey' => $dedupeKey]);
    }

    /**
     * Stores the event unless its case was recorded before. Flushing is left to the caller.
     */
    public function record(Event $event): bool
    {
        if ($this->has($event->dedupeKey)) {
            return false;
        }
        $this->getEntityManager()->persist($event);

        return true;
    }

    public function deleteBefore(DateTimeImmutable $before): int
    {
        $deleted = $this
            ->createQueryBuilder('e')
            ->delete()
            ->where('e.occurredAt < :before')
            ->setParameter('before', $before, 'datetime_immutable')
            ->getQuery()
            ->execute();

        return is_int($deleted) ? $deleted : 0;
    }
}
