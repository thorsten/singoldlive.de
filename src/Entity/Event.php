<?php

declare(strict_types=1);

namespace App\Entity;

use App\Repository\EventRepository;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/**
 * Entry of "Gerade passiert" (docs/PLAN.md 5.6). The dedupe key makes every case appear only once. Kept 90 days.
 */
#[ORM\Entity(repositoryClass: EventRepository::class)]
#[ORM\Table(name: 'event')]
#[ORM\UniqueConstraint(name: 'uniq_event_dedupe', columns: ['dedupe_key'])]
#[ORM\Index(name: 'idx_event_time', columns: ['occurred_at'])]
class Event
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column(type: Types::BIGINT, options: ['unsigned' => true])]
    public ?string $id = null;

    /**
     * @param array<string, scalar|null> $data
     */
    public function __construct(
        #[ORM\Column(type: Types::STRING, length: 32)]
        public readonly string $type,
        #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
        public readonly DateTimeImmutable $occurredAt,
        #[ORM\Column(type: Types::STRING, length: 120)]
        public readonly string $dedupeKey,
        #[ORM\Column(type: Types::JSON)]
        public readonly array $data,
    ) {}
}
