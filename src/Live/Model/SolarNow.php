<?php

declare(strict_types=1);

namespace App\Live\Model;

use App\Live\Source\Json;
use DateTimeImmutable;
use DateTimeInterface;

/**
 * Estimated solar power of the town from Singoldstrom (GET /api/now, docs/PLAN.md 3.2). The values are estimates, not
 * measurements. selfSufficiencyNow is read as percent (docs/DECISIONS.md).
 */
final readonly class SolarNow
{
    public function __construct(
        public DateTimeImmutable $timestamp,
        public float $pvKw,
        public ?float $todayKwh,
        public ?float $todayForecastKwh,
        public float $installedKwp,
        public ?float $selfSufficiencyNow,
    ) {}

    /**
     * @param array<array-key, mixed> $data
     */
    public static function fromPayload(array $data): self
    {
        return new self(
            Json::requireTime($data, 'timestamp'),
            Json::requireFloat($data, 'pvKw'),
            Json::float($data['todayKwh'] ?? null),
            Json::float($data['todayForecastKwh'] ?? null),
            Json::requireFloat($data, 'installedKwp'),
            Json::float($data['selfSufficiencyNow'] ?? null),
        );
    }

    /** Share of the installed peak power, 0 to 1: all modules shown glow with it (docs/PLAN.md 5.3) */
    public function glow(): float
    {
        if ($this->installedKwp <= 0.0) {
            return 0.0;
        }

        return max(0.0, min(1.0, $this->pvKw / $this->installedKwp));
    }

    /**
     * @return array<string, scalar|null>
     */
    public function toPayload(): array
    {
        return [
            'timestamp' => $this->timestamp->format(DateTimeInterface::ATOM),
            'pvKw' => $this->pvKw,
            'todayKwh' => $this->todayKwh,
            'todayForecastKwh' => $this->todayForecastKwh,
            'installedKwp' => $this->installedKwp,
            'selfSufficiencyNow' => $this->selfSufficiencyNow,
        ];
    }
}
