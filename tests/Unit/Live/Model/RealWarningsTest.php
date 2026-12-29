<?php

declare(strict_types=1);

namespace App\Tests\Unit\Live\Model;

use App\Live\Model\Warning;
use App\Live\Model\WarningSet;
use App\Tests\Support\BuiltWarnings;
use App\Tests\Support\SourceResponses;
use DateTimeImmutable;
use PHPUnit\Framework\TestCase;

/**
 * The real answers of the Deutscher Wetterdienst of 29.12.2026, 13:44 UTC (tests/Fixtures/sources/README.md): none for
 * the town, frost of the lowest level in Bavaria.
 */
final class RealWarningsTest extends TestCase
{
    private static function now(string $utc): DateTimeImmutable
    {
        return new DateTimeImmutable($utc . ' UTC');
    }

    public function testTheRealAnswerForTheTownHasNoWarning(): void
    {
        $set = WarningSet::fromAnswer(SourceResponses::decoded(SourceResponses::WARNINGS_TOWN));

        static::assertSame([], $set->warnings);
        static::assertSame(['warnings' => []], $set->toPayload());
    }

    /** Four real features from Bavaria: one warning for one municipality, its update for three others */
    public function testReadsTheRealWarningsFromBavaria(): void
    {
        $answer = SourceResponses::decoded(SourceResponses::WARNINGS_BAVARIA);
        static::assertCount(4, $answer['features']);
        $set = WarningSet::fromAnswer($answer);

        // One identifier stands for many municipalities: it counts once
        static::assertSame(
            [
                '2.49.0.0.276.0.DWD.PVW.1798545900000.08359c07-972d-41e5-8e82-85a5922875c6.DEU',
                '2.49.0.0.276.0.DWD.PVW.1798545900000.223c3c18-bcbd-4c13-930c-846b453872af.DEU',
            ],
            array_map(
                static fn(Warning $warning): string => $warning->identifier,
                $set->valid(self::now('2026-12-29 13:45')),
            ),
        );
        $warning = $set->warnings[0];
        static::assertSame('Amtliche WARNUNG vor FROST', $warning->headline);
        static::assertSame('FROST', $warning->event);
        static::assertSame('Es tritt leichter Frost bis -3 °C auf.', $warning->description);
        // Line breaks and the blank before them stay
        static::assertSame(
            "Hinweis auf: mögliche Frostschäden. \nHandlungsempfehlungen: \nggf. Frostschutzmaßnahmen ergreifen",
            $warning->instruction,
        );
        static::assertSame('Minor', $warning->severity);
        static::assertSame(1, $warning->level());
        // Times come as "2026-12-29T23:00:00Z"
        static::assertSame('2026-12-29T12:05:00+00:00', $warning->sent?->format(DATE_ATOM));
        static::assertSame('2026-12-29T23:00:00+00:00', $warning->start()?->format(DATE_ATOM));
        static::assertSame('2026-12-30T08:00:00+00:00', $warning->expires?->format(DATE_ATOM));
        static::assertFalse($warning->isRunning(self::now('2026-12-29 13:45')));
        static::assertTrue($warning->isRunning(self::now('2026-12-29 23:00')));
        static::assertSame([], $set->valid(self::now('2026-12-30 08:00')));
    }

    /** The self-made warnings have the fields of a real one, no more and none spelled differently */
    public function testTheSelfMadeWarningsHaveTheFieldsOfARealOne(): void
    {
        $real = SourceResponses::decoded(SourceResponses::WARNINGS_BAVARIA)['features'][0];
        $built = BuiltWarnings::answer(BuiltWarnings::severe())['features'][0];
        static::assertIsArray($real);
        static::assertIsArray($real['properties']);

        static::assertSame([], array_diff(array_keys($built), array_keys($real)));
        static::assertSame(array_keys($real['properties']), array_keys(BuiltWarnings::warning()));
        static::assertEqualsCanonicalizing(array_keys($real['properties']), array_keys(BuiltWarnings::severe()));
        foreach ($real['properties'] as $field => $value) {
            if (null === BuiltWarnings::warning()[$field]) {
                continue;
            }
            static::assertSame(
                get_debug_type($value),
                get_debug_type(BuiltWarnings::warning()[$field]),
                (string) $field,
            );
        }
    }
}
