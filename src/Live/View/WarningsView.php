<?php

declare(strict_types=1);

namespace App\Live\View;

use App\Live\Collector\LiveStore;
use App\Live\Collector\Sources;
use App\Live\Model\Warning;
use App\Live\Rule\WarningWording;
use DateTimeImmutable;
use DateTimeInterface;
use DateTimeZone;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * The block "warnings" of GET /api/live: official weather warnings of the Deutscher Wetterdienst for the town.
 *
 * Three states, and the page must never mix them up:
 * - "none": the last fetch is fresh and names no warning.
 * - "active": the last fetch is fresh and names at least one that holds or begins later.
 * - "unknown": no fetch yet or the last one is too old. The page then says "gerade nicht abrufbar", never "keine
 *   Warnung". Warnings of the last fetch that have not run out by their own time are still listed.
 *
 * Texts of the Deutscher Wetterdienst are passed on unchanged.
 */
final readonly class WarningsView
{
    public const string NONE = 'none';
    public const string ACTIVE = 'active';
    public const string UNKNOWN = 'unknown';

    public function __construct(
        private LiveStore $store,
        private Sources $sources,
        #[Autowire('%app.timezone%')]
        private string $timezone,
        #[Autowire('%app.warnings.headline_severity%')]
        private string $headlineSeverity,
        #[Autowire('%app.warnings.url%')]
        private string $url,
        #[Autowire('%app.warnings.attribution%')]
        private string $attribution,
    ) {}

    /**
     * @return array<string, mixed>
     */
    public function build(DateTimeImmutable $now): array
    {
        $snapshot = $this->store->snapshot(Sources::WARNINGS);
        $stale = $this->store->isStale(Sources::WARNINGS, $now);
        $valid = $this->store->warnings()?->valid($now) ?? [];
        $state = match (true) {
            $stale => self::UNKNOWN,
            [] === $valid => self::NONE,
            default => self::ACTIVE,
        };
        $updatedAt = $snapshot?->dataTime();

        return [
            'updatedAt' => $updatedAt?->format(DateTimeInterface::ATOM),
            'stale' => $stale,
            'source' => $this->sources->label(Sources::WARNINGS),
            'attribution' => $this->attribution,
            'state' => $state,
            'text' => $this->sentence($state, count($valid), $updatedAt),
            // Said next to warnings of an old fetch that have not run out by their own time
            'staleNote' =>
                $stale && null !== $updatedAt && [] !== $valid
                    ? sprintf('Gerade nicht abrufbar, letzter Stand %s Uhr.', $this->clock($updatedAt))
                    : null,
            'url' => $this->url,
            // From this level on the band stays in the view "Nur Stadt" and the warning leads the headline
            'prominentLevel' => Warning::LEVELS[$this->headlineSeverity] ?? 3,
            'items' => array_map(fn(Warning $warning): array => $this->item($warning, $now), $valid),
        ];
    }

    /**
     * @return array<string, scalar|null>
     */
    private function item(Warning $warning, DateTimeImmutable $now): array
    {
        return [
            'id' => $warning->identifier,
            'level' => $warning->level(),
            'severity' => $warning->severity,
            // The level as a word; the four steps are those of CAP, what the Deutscher Wetterdienst calls them is not
            // looked up yet (docs/DECISIONS.md)
            'levelText' => 0 === $warning->level() ? 'ohne Stufe' : sprintf('Stufe %d von 4', $warning->level()),
            'event' => $warning->event,
            'headline' => $warning->headline,
            'description' => $warning->description,
            'instruction' => $warning->instruction,
            'sender' => $warning->sender,
            'sent' => $warning->sent?->format(DateTimeInterface::ATOM),
            'start' => $warning->start()?->format(DateTimeInterface::ATOM),
            'expires' => $warning->expires?->format(DateTimeInterface::ATOM),
            'upcoming' => !$warning->hasStarted($now),
            'period' => WarningWording::period($warning, $now, $this->timezone),
            'validity' => WarningWording::validity($warning, $this->timezone),
            'url' => self::link($warning->web) ?? $this->url,
        ];
    }

    private function sentence(string $state, int $count, ?DateTimeImmutable $updatedAt): string
    {
        if (self::UNKNOWN === $state || null === $updatedAt) {
            return 'Wetterwarnungen gerade nicht abrufbar.';
        }
        $what = match ($count) {
            0 => 'Keine amtliche Wetterwarnung',
            1 => 'Eine amtliche Wetterwarnung',
            default => $count . ' amtliche Wetterwarnungen',
        };

        return sprintf('%s für Schwabmünchen. Stand %s Uhr.', $what, $this->clock($updatedAt));
    }

    private function clock(DateTimeImmutable $time): string
    {
        return $time->setTimezone(new DateTimeZone($this->timezone))->format('H:i');
    }

    /** The link of the warning only if it is a plain web address; anything else never becomes a link */
    private static function link(?string $web): ?string
    {
        $web = null === $web ? '' : trim($web);

        return 1 === preg_match('#^https?://[^\s<>"\']+$#i', $web) ? $web : null;
    }
}
