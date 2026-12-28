<?php

declare(strict_types=1);

namespace App\Live\Collector;

use InvalidArgumentException;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * Fetch interval, stale limit and label per source (docs/PLAN.md 5.1), from config/packages/singoldlive.yaml.
 */
final readonly class Sources
{
    public const string TRAINS = 'trains';
    public const string SOLAR = 'solar';
    public const string CHARGING = 'charging';
    public const string WEATHER = 'weather';
    public const string PLANTS = 'plants';
    public const string RADAR = 'radar';
    public const string WARNINGS = 'warnings';

    /** Sources of the live run, in this order */
    public const array LIVE = [
        self::TRAINS,
        self::SOLAR,
        self::CHARGING,
        self::WEATHER,
        self::RADAR,
        self::WARNINGS,
    ];

    /**
     * @param array<string, array{interval: int, stale: int, required: bool, label: string}> $sources
     */
    public function __construct(
        #[Autowire('%app.sources%')]
        private array $sources,
    ) {}

    /**
     * @return list<string>
     */
    public function names(): array
    {
        return array_keys($this->sources);
    }

    public function intervalMinutes(string $source): int
    {
        return $this->get($source)['interval'];
    }

    public function staleMinutes(string $source): int
    {
        return $this->get($source)['stale'];
    }

    public function required(string $source): bool
    {
        return $this->get($source)['required'];
    }

    public function label(string $source): string
    {
        return $this->get($source)['label'];
    }

    /**
     * @return array{interval: int, stale: int, required: bool, label: string}
     */
    private function get(string $source): array
    {
        return $this->sources[$source] ?? throw new InvalidArgumentException(sprintf('Unknown source "%s".', $source));
    }
}
