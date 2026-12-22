<?php

declare(strict_types=1);

namespace App\Entity;

use App\Repository\FetchLogRepository;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/**
 * One fetch of one source, for operations and the status page (docs/PLAN.md section 4). Kept 30 days.
 */
#[ORM\Entity(repositoryClass: FetchLogRepository::class)]
#[ORM\Table(name: 'fetch_log')]
#[ORM\Index(name: 'idx_fetch_log_source_time', columns: ['source', 'started_at'])]
#[ORM\Index(name: 'idx_fetch_log_time', columns: ['started_at'])]
class FetchLog
{
    public const string OK = 'ok';
    public const string ERROR = 'error';

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column(type: Types::BIGINT, options: ['unsigned' => true])]
    public ?string $id = null;

    public function __construct(
        #[ORM\Column(type: Types::STRING, length: 32)]
        public readonly string $source,
        #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
        public readonly DateTimeImmutable $startedAt,
        #[ORM\Column(type: Types::STRING, length: 16)]
        public readonly string $status,
        #[ORM\Column(type: Types::INTEGER)]
        public readonly int $durationMs,
        #[ORM\Column(type: Types::STRING, length: 500, nullable: true)]
        public readonly ?string $error = null,
    ) {}

    public function isOk(): bool
    {
        return self::OK === $this->status;
    }
}
