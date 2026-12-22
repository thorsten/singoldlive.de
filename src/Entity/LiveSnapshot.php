<?php

declare(strict_types=1);

namespace App\Entity;

use App\Repository\LiveSnapshotRepository;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/**
 * Last valid state of one source (docs/PLAN.md section 4). Overwritten on every successful fetch, so a failing source
 * keeps its last state together with the time it was fetched.
 */
#[ORM\Entity(repositoryClass: LiveSnapshotRepository::class)]
#[ORM\Table(name: 'live_snapshot')]
#[ORM\UniqueConstraint(name: 'uniq_live_snapshot_source', columns: ['source'])]
class LiveSnapshot
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column(type: Types::INTEGER, options: ['unsigned' => true])]
    public ?int $id = null;

    /**
     * @param array<array-key, mixed> $payload
     */
    public function __construct(
        #[ORM\Column(type: Types::STRING, length: 32)]
        public readonly string $source,
        #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
        public DateTimeImmutable $fetchedAt,
        #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
        public ?DateTimeImmutable $sourceTime,
        #[ORM\Column(type: Types::JSON)]
        public array $payload,
    ) {}

    /**
     * @param array<array-key, mixed> $payload
     */
    public function replace(DateTimeImmutable $fetchedAt, ?DateTimeImmutable $sourceTime, array $payload): void
    {
        $this->fetchedAt = $fetchedAt;
        $this->sourceTime = $sourceTime;
        $this->payload = $payload;
    }

    /** The moment the data describes: the source's own time if it has one, else the time of our fetch */
    public function dataTime(): DateTimeImmutable
    {
        return $this->sourceTime ?? $this->fetchedAt;
    }
}
