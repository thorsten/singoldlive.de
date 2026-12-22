<?php

declare(strict_types=1);

namespace App\Live\Model;

use App\Live\Source\Json;
use DateTimeImmutable;
use DateTimeInterface;

/**
 * Departures from Singoldtakt plus the state of its collector (GET /api/meta).
 */
final readonly class TrainBoard
{
    /**
     * @param list<Departure> $departures sorted by planned time
     */
    public function __construct(
        public array $departures,
        public ?DateTimeImmutable $collectorLastSuccess,
        public bool $collectorStale,
    ) {}

    /**
     * @param array<array-key, mixed> $data
     */
    public static function fromPayload(array $data): self
    {
        $departures = [];
        foreach (Json::requireList($data, 'departures') as $departure) {
            if (!is_array($departure)) {
                continue;
            }
            $departures[] = Departure::fromPayload($departure);
        }
        usort($departures, static fn(Departure $a, Departure $b): int => $a->planned <=> $b->planned);

        return new self(
            $departures,
            Json::time(Json::at($data, 'collector', 'lastSuccess')),
            true === Json::at($data, 'collector', 'stale'),
        );
    }

    /**
     * @return array<string, mixed>
     */
    public function toPayload(): array
    {
        return [
            'departures' => array_map(
                static fn(Departure $departure): array => $departure->toPayload(),
                $this->departures,
            ),
            'collector' => [
                'lastSuccess' => $this->collectorLastSuccess?->format(DateTimeInterface::ATOM),
                'stale' => $this->collectorStale,
            ],
        ];
    }
}
