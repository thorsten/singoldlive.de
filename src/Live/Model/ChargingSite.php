<?php

declare(strict_types=1);

namespace App\Live\Model;

use App\Live\Source\Json;

/**
 * One charging site with the number of points per state (docs/PLAN.md 3.2 and 5.4), plus power and connectors as the
 * register names them. Both are missing for sites that only the live source knows, and in snapshots stored before
 * they were kept. Snapshots stored before 29.12.2026 count the points without a live state as unknown.
 */
final readonly class ChargingSite
{
    public const string FREE = 'free';
    public const string OCCUPIED = 'occupied';
    public const string UNKNOWN = 'unknown';

    public function __construct(
        public string $id,
        public ?string $name,
        public float $lon,
        public float $lat,
        public int $available,
        public int $occupied,
        public int $outOfService,
        /** Points with a live entry, but without a reported state */
        public int $unknown,
        public ?float $powerKw = null,
        /** @var list<string> */
        public array $connectors = [],
        /** Points for which no source reports a state: the whole site, or what the register knows beyond the live source */
        public int $withoutLive = 0,
    ) {}

    /**
     * @param array<array-key, mixed> $data
     */
    public static function fromPayload(array $data): self
    {
        return new self(
            Json::requireString($data, 'id'),
            Json::string($data['name'] ?? null),
            Json::requireFloat($data, 'lon'),
            Json::requireFloat($data, 'lat'),
            Json::int($data['available'] ?? null) ?? 0,
            Json::int($data['occupied'] ?? null) ?? 0,
            Json::int($data['outOfService'] ?? null) ?? 0,
            Json::int($data['unknown'] ?? null) ?? 0,
            Json::float($data['powerKw'] ?? null),
            self::connectors($data['connectors'] ?? null),
            Json::int($data['withoutLive'] ?? null) ?? 0,
        );
    }

    /**
     * Names of the connectors, as given; anything that is not a non-empty string is dropped.
     *
     * @return list<string>
     */
    public static function connectors(mixed $value): array
    {
        $names = [];
        foreach (Json::listOf($value) as $name) {
            $name = Json::string($name);
            if (null !== $name && '' !== $name) {
                $names[] = $name;
            }
        }

        return $names;
    }

    /** Green with at least one free point, red when all reporting points are taken, else grey (docs/PLAN.md 5.4) */
    public function state(): string
    {
        if ($this->available > 0) {
            return self::FREE;
        }

        return $this->occupied > 0 ? self::OCCUPIED : self::UNKNOWN;
    }

    /** Points that are neither free nor taken */
    public function withoutStatus(): int
    {
        return $this->outOfService + $this->unknown + $this->withoutLive;
    }

    /**
     * @return array<string, scalar|list<string>|null>
     */
    public function toPayload(): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'lon' => $this->lon,
            'lat' => $this->lat,
            'available' => $this->available,
            'occupied' => $this->occupied,
            'outOfService' => $this->outOfService,
            'unknown' => $this->unknown,
            'powerKw' => $this->powerKw,
            'connectors' => $this->connectors,
            'withoutLive' => $this->withoutLive,
        ];
    }
}
