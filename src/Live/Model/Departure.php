<?php

declare(strict_types=1);

namespace App\Live\Model;

use App\Live\Source\Json;
use DateTimeImmutable;
use DateTimeInterface;

/**
 * One departure in Schwabmünchen as Singoldtakt reports it (GET /api/board, docs/PLAN.md 3.1). Stored with the same
 * field names, so the snapshot payload and the source share one reader.
 */
final readonly class Departure
{
    public function __construct(
        public DateTimeImmutable $planned,
        public ?DateTimeImmutable $expected,
        public int $delayMin,
        public string $timeType,
        public bool $canceled,
        public ?string $platform,
        public string $type,
        public ?string $number,
        public ?string $line,
        public string $destination,
        public ?string $direction,
    ) {}

    /**
     * @param array<array-key, mixed> $data
     */
    public static function fromPayload(array $data): self
    {
        return new self(
            Json::requireTime($data, 'planned'),
            Json::time($data['expected'] ?? null),
            Json::int($data['delayMin'] ?? null) ?? 0,
            Json::string($data['timeType'] ?? null) ?? 'SCHEDULE',
            Json::requireBool($data, 'canceled'),
            Json::string($data['platform'] ?? null),
            Json::requireString($data, 'type'),
            Json::string($data['number'] ?? null),
            Json::string($data['line'] ?? null),
            Json::requireString($data, 'destination'),
            Json::string($data['direction'] ?? null),
        );
    }

    /** Best known departure time: the expected one, else the planned one (docs/PLAN.md 5.2) */
    public function time(): DateTimeImmutable
    {
        return $this->expected ?? $this->planned;
    }

    /** Identifies the trip of a day, for dedupe keys */
    public function key(): string
    {
        return sprintf('%s-%s-%s', $this->type, $this->number ?? '?', $this->planned->format('YmdHi'));
    }

    /**
     * @return array<string, scalar|null>
     */
    public function toPayload(): array
    {
        return [
            'planned' => $this->planned->format(DateTimeInterface::ATOM),
            'expected' => $this->expected?->format(DateTimeInterface::ATOM),
            'delayMin' => $this->delayMin,
            'timeType' => $this->timeType,
            'canceled' => $this->canceled,
            'platform' => $this->platform,
            'type' => $this->type,
            'number' => $this->number,
            'line' => $this->line,
            'destination' => $this->destination,
            'direction' => $this->direction,
        ];
    }
}
