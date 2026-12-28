<?php

declare(strict_types=1);

namespace App\Live\Model;

use App\Live\Source\DwdWarningReader;
use App\Live\Source\Json;
use App\Live\Source\SourceException;
use DateTimeImmutable;

/**
 * The weather warnings of one fetch for the town. Never shown: anything whose status is not "Actual" (tests,
 * exercises), cancels, a second copy of the same identifier, and a warning that an update has replaced.
 */
final readonly class WarningSet
{
    /**
     * @param list<Warning> $warnings
     */
    public function __construct(
        public array $warnings,
    ) {}

    /**
     * From the answer of the WFS (GeoJSON): features[].properties. A broken answer or a broken warning fails as a
     * whole, so the page says "nicht abrufbar" instead of leaving a warning out.
     *
     * @param array<array-key, mixed> $data
     */
    public static function fromAnswer(array $data): self
    {
        $warnings = [];
        foreach (Json::requireList($data, 'features') as $feature) {
            $properties = Json::at($feature, 'properties');
            if (!is_array($properties)) {
                throw new SourceException('DWD warnings: a feature has no properties.');
            }
            $warnings[] = DwdWarningReader::read($properties);
        }

        return new self(self::cleaned($warnings));
    }

    /**
     * @param array<array-key, mixed> $data
     */
    public static function fromPayload(array $data): self
    {
        $warnings = [];
        foreach (Json::requireList($data, 'warnings') as $warning) {
            if (!is_array($warning)) {
                throw new SourceException('Field "warnings" has the wrong type.');
            }
            $warnings[] = DwdWarningReader::read($warning);
        }

        return new self($warnings);
    }

    /**
     * @return array{warnings: list<array<string, string|null>>}
     */
    public function toPayload(): array
    {
        return ['warnings' => array_map(static fn(Warning $warning): array => $warning->toPayload(), $this->warnings)];
    }

    /**
     * What holds at $now or begins later: expired warnings are gone, whatever the source says or however long it has
     * been silent. Highest level first, then by start.
     *
     * @return list<Warning>
     */
    public function valid(DateTimeImmutable $now): array
    {
        $valid = array_values(array_filter(
            $this->warnings,
            static fn(Warning $warning): bool => !$warning->isExpired($now),
        ));
        usort(
            $valid,
            static fn(Warning $a, Warning $b): int => (
                [$b->level(), $a->start()?->getTimestamp() ?? 0, $a->identifier] <=> [
                    $a->level(),
                    $b->start()?->getTimestamp() ?? 0,
                    $b->identifier,
                ]
            ),
        );

        return $valid;
    }

    /**
     * Those in force at $now: begun and not expired.
     *
     * @return list<Warning>
     */
    public function running(DateTimeImmutable $now): array
    {
        return array_values(array_filter($this->valid($now), static fn(Warning $warning): bool => $warning->hasStarted(
            $now,
        )));
    }

    /**
     * @param list<Warning> $warnings
     *
     * @return list<Warning>
     */
    private static function cleaned(array $warnings): array
    {
        // Each identifier once; of two copies the one sent later
        $byId = [];
        foreach ($warnings as $warning) {
            if (!$warning->isShown()) {
                continue;
            }
            $known = $byId[$warning->identifier] ?? null;
            if (null === $known || self::sentAt($warning) > self::sentAt($known)) {
                $byId[$warning->identifier] = $warning;
            }
        }
        $unique = array_values($byId);

        // An update replaces its predecessor. The layer does not name the predecessor, so it is the warning about the
        // same event, sent earlier, whose period overlaps (docs/DECISIONS.md). Two warnings about the same event for
        // separate periods both stay.
        return array_values(array_filter($unique, static function (Warning $warning) use ($unique): bool {
            foreach ($unique as $other) {
                if (
                    Warning::UPDATE === $other->msgType
                    && $other->identifier !== $warning->identifier
                    && $other->subject() === $warning->subject()
                    && self::sentAt($warning) < self::sentAt($other)
                    && $warning->overlaps($other)
                ) {
                    return false;
                }
            }

            return true;
        }));
    }

    /** When the warning was sent, as a number to compare; 0 if it does not say */
    private static function sentAt(Warning $warning): int
    {
        return $warning->sent?->getTimestamp() ?? 0;
    }
}
