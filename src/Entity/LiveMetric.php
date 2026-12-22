<?php

declare(strict_types=1);

namespace App\Entity;

use App\Repository\LiveMetricRepository;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/**
 * One value of a time series, e.g. the solar power at a moment (docs/PLAN.md section 4). Kept 13 months.
 */
#[ORM\Entity(repositoryClass: LiveMetricRepository::class)]
#[ORM\Table(name: 'live_metric')]
#[ORM\UniqueConstraint(name: 'uniq_live_metric_time', columns: ['metric', 'measured_at'])]
#[ORM\Index(name: 'idx_live_metric_time', columns: ['measured_at'])]
class LiveMetric
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column(type: Types::BIGINT, options: ['unsigned' => true])]
    public ?string $id = null;

    public function __construct(
        #[ORM\Column(type: Types::STRING, length: 48)]
        public readonly string $metric,
        #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
        public readonly DateTimeImmutable $measuredAt,
        #[ORM\Column(type: Types::FLOAT)]
        public readonly float $value,
    ) {}
}
