<?php

declare(strict_types=1);

namespace App\Tests\Unit\Live\Model;

use App\Live\Model\Warning;
use App\Live\Model\WarningSet;
use App\Live\Source\SourceException;
use App\Tests\Support\BuiltWarnings;
use DateTimeImmutable;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/**
 * All answers here are self-made (BuiltWarnings), for cases the real answers of the Deutscher Wetterdienst do not
 * contain. The real ones are read in RealWarningsTest.
 */
final class WarningSetTest extends TestCase
{
    private static function now(string $utc = '2026-12-22 17:17'): DateTimeImmutable
    {
        return new DateTimeImmutable($utc . ' UTC');
    }

    /**
     * @return list<string>
     */
    private static function ids(WarningSet $set, string $utc = '2026-12-22 17:17'): array
    {
        return array_map(static fn(Warning $warning): string => $warning->identifier, $set->valid(self::now($utc)));
    }

    public function testNoWarning(): void
    {
        $set = WarningSet::fromAnswer(BuiltWarnings::answer());

        static::assertSame([], $set->warnings);
        static::assertSame([], $set->valid(self::now()));
        static::assertSame(['warnings' => []], $set->toPayload());
    }

    public function testOneWarningKeepsItsTextsExactly(): void
    {
        $description = "  Zeile eins\n\nZeile <b>zwei</b> & \"drei\" <script>alert(1)</script>  ";
        $set = WarningSet::fromAnswer(BuiltWarnings::answer(BuiltWarnings::warning([
            'DESCRIPTION' => $description,
            'INSTRUCTION' => "Erste Zeile\nZweite Zeile",
        ])));

        static::assertCount(1, $set->warnings);
        $warning = $set->warnings[0];
        static::assertSame('Amtliche WARNUNG vor WINDBÖEN', $warning->headline);
        static::assertSame('WINDBÖEN', $warning->event);
        static::assertSame($description, $warning->description, 'Not trimmed, not escaped, not changed');
        static::assertSame("Erste Zeile\nZweite Zeile", $warning->instruction);
        static::assertSame('Minor', $warning->severity);
        static::assertSame(1, $warning->level());
        static::assertSame('2026-12-22T17:00:00+00:00', $warning->start()?->format(DATE_ATOM));
        static::assertSame('2026-12-23T03:00:00+00:00', $warning->expires?->format(DATE_ATOM));
        static::assertTrue($warning->isRunning(self::now()));

        // Through the snapshot and back: still exactly the same
        $again = WarningSet::fromPayload($set->toPayload());
        static::assertEquals($set, $again);
        static::assertSame($description, $again->warnings[0]->description);
    }

    public function testSeveralWarningsHighestLevelFirst(): void
    {
        $set = WarningSet::fromAnswer(BuiltWarnings::answer(
            BuiltWarnings::warning(),
            BuiltWarnings::warning([
                'IDENTIFIER' => 'frost',
                'EVENT' => 'FROST',
                'EC_II' => '22',
                'HEADLINE' => 'Amtliche WARNUNG vor FROST',
                'ONSET' => '2026-12-22T16:00:00Z',
            ]),
            BuiltWarnings::severe(),
            BuiltWarnings::warning([
                'IDENTIFIER' => 'snow',
                'EVENT' => 'SCHNEEFALL',
                'EC_II' => '71',
                'SEVERITY' => 'Moderate',
            ]),
        ));

        static::assertSame(
            [
                '2.49.0.0.276.0.DWD.PVW.1798562400000.built-storm-1',
                'snow',
                'frost',
                '2.49.0.0.276.0.DWD.PVW.1798562400000.built-wind-1',
            ],
            self::ids($set),
        );
        static::assertSame(
            [3, 2, 1, 1],
            array_map(static fn(Warning $warning): int => $warning->level(), $set->valid(self::now())),
        );
    }

    public function testAWarningThatBeginsLaterIsValidButNotRunning(): void
    {
        $set = WarningSet::fromAnswer(BuiltWarnings::answer(BuiltWarnings::warning([
            'ONSET' => '2026-12-22T23:00:00Z',
        ])));

        static::assertCount(1, $set->valid(self::now()));
        static::assertSame([], $set->running(self::now()));
        static::assertFalse($set->warnings[0]->hasStarted(self::now()));
        static::assertCount(1, $set->running(self::now('2026-12-22 23:00')));
    }

    public function testWithoutOnsetTheEffectiveTimeCounts(): void
    {
        $warning = WarningSet::fromAnswer(BuiltWarnings::answer(BuiltWarnings::warning([
            'ONSET' => null,
            'EFFECTIVE' => '2026-12-22T18:00:00Z',
        ])))->warnings[0];

        static::assertSame('2026-12-22T18:00:00+00:00', $warning->start()?->format(DATE_ATOM));
        static::assertFalse($warning->hasStarted(self::now()));
    }

    public function testExpiredWarningsAreGoneWhateverTheSetSays(): void
    {
        $set = WarningSet::fromAnswer(BuiltWarnings::answer(BuiltWarnings::warning()));

        static::assertCount(1, $set->valid(self::now('2026-12-23 02:59')));
        static::assertSame([], $set->valid(self::now('2026-12-23 03:00')), 'Gone at the minute it expires');
        static::assertSame([], $set->valid(self::now('2026-12-24 12:00')));
        static::assertCount(1, $set->warnings, 'Still stored: the snapshot is the last answer');
    }

    public function testAnUpdateReplacesItsPredecessor(): void
    {
        $set = WarningSet::fromAnswer(BuiltWarnings::answer(BuiltWarnings::warning(), BuiltWarnings::warning([
            'IDENTIFIER' => 'wind-update',
            'MSGTYPE' => 'Update',
            'SENT' => '2026-12-22T17:10:00Z',
            'EXPIRES' => '2026-12-23T06:00:00Z',
        ])));

        static::assertSame(['wind-update'], self::ids($set));
    }

    public function testAnUpdateLeavesOtherWarningsAlone(): void
    {
        $set = WarningSet::fromAnswer(BuiltWarnings::answer(
            // Same event, but for the night after: its period does not overlap, it stays
            BuiltWarnings::warning([
                'IDENTIFIER' => 'wind-tomorrow',
                'ONSET' => '2026-12-23T18:00:00Z',
                'EXPIRES' => '2026-12-24T03:00:00Z',
            ]),
            // Another event at the same time
            BuiltWarnings::warning(['IDENTIFIER' => 'frost', 'EVENT' => 'FROST', 'EC_II' => '22']),
            // Sent after the update: not a predecessor
            BuiltWarnings::warning(['IDENTIFIER' => 'wind-later', 'SENT' => '2026-12-22T17:15:00Z']),
            BuiltWarnings::warning([
                'IDENTIFIER' => 'wind-update',
                'MSGTYPE' => 'Update',
                'SENT' => '2026-12-22T17:10:00Z',
            ]),
        ));

        static::assertEqualsCanonicalizing(['wind-tomorrow', 'frost', 'wind-later', 'wind-update'], self::ids($set));
    }

    public function testTheSameIdentifierCountsOnce(): void
    {
        $set = WarningSet::fromAnswer(BuiltWarnings::answer(
            BuiltWarnings::warning(['SENT' => '2026-12-22T16:40:00Z', 'DESCRIPTION' => 'alt']),
            BuiltWarnings::warning(['SENT' => '2026-12-22T16:50:00Z', 'DESCRIPTION' => 'neu']),
            BuiltWarnings::warning(['SENT' => '2026-12-22T16:45:00Z', 'DESCRIPTION' => 'dazwischen']),
        ));

        static::assertCount(1, $set->warnings);
        static::assertSame('neu', $set->warnings[0]->description);
    }

    /**
     * @param array<string, mixed> $changes
     */
    #[DataProvider('neverShown')]
    public function testTestMessagesAndCancelsAreNeverShown(array $changes): void
    {
        $set = WarningSet::fromAnswer(BuiltWarnings::answer(BuiltWarnings::severe($changes)));

        static::assertSame([], $set->warnings);
    }

    /**
     * @return iterable<string, array{array<string, mixed>}>
     */
    public static function neverShown(): iterable
    {
        yield 'test message' => [['STATUS' => 'Test']];
        yield 'exercise' => [['STATUS' => 'Exercise']];
        yield 'system message' => [['STATUS' => 'System']];
        yield 'draft' => [['STATUS' => 'Draft']];
        yield 'status in another case' => [['STATUS' => 'actual']];
        yield 'cancel' => [['MSGTYPE' => 'Cancel']];
        yield 'acknowledgement' => [['MSGTYPE' => 'Ack']];
        yield 'error message' => [['MSGTYPE' => 'Error']];
    }

    public function testAnUnknownSeverityIsShownWithoutLevel(): void
    {
        $set = WarningSet::fromAnswer(BuiltWarnings::answer(
            BuiltWarnings::warning(['SEVERITY' => 'Unknown']),
            BuiltWarnings::warning(['IDENTIFIER' => 'known']),
        ));

        static::assertSame(['known', '2.49.0.0.276.0.DWD.PVW.1798562400000.built-wind-1'], self::ids($set));
        static::assertSame(0, $set->valid(self::now())[1]->level());
    }

    /**
     * @param array<array-key, mixed> $answer
     */
    #[DataProvider('broken')]
    public function testABrokenAnswerIsRejectedAsAWhole(array $answer): void
    {
        $this->expectException(SourceException::class);
        WarningSet::fromAnswer($answer);
    }

    /**
     * @return iterable<string, array{array<array-key, mixed>}>
     */
    public static function broken(): iterable
    {
        yield 'no features' => [['type' => 'FeatureCollection']];
        yield 'features is an object' => [['features' => ['a' => 1]]];
        yield 'service exception as JSON' => [['exceptions' => [['code' => 'InvalidParameterValue']]]];
        yield 'feature without properties' => [['features' => [['type' => 'Feature']]]];
        yield 'feature is a string' => [['features' => ['x']]];
        yield 'no identifier' => [BuiltWarnings::answer(BuiltWarnings::warning(['IDENTIFIER' => null]))];
        yield 'no headline' => [BuiltWarnings::answer(BuiltWarnings::warning(['HEADLINE' => '  ']))];
        yield 'no status' => [BuiltWarnings::answer(BuiltWarnings::warning(['STATUS' => null]))];
        yield 'no severity' => [BuiltWarnings::answer(BuiltWarnings::warning(['SEVERITY' => 3]))];
        yield 'end is not a time' => [BuiltWarnings::answer(BuiltWarnings::warning(['EXPIRES' => 'morgen früh']))];
        // One good and one broken warning: rather none than half
        yield 'one of two is broken' => [BuiltWarnings::answer(BuiltWarnings::warning(), BuiltWarnings::warning([
            'IDENTIFIER' => 'b',
            'MSGTYPE' => null,
        ]))];
    }

    public function testASnapshotOfAnotherFormIsRejected(): void
    {
        $this->expectException(SourceException::class);
        WarningSet::fromPayload(['warnings' => ['x']]);
    }

    public function testAWarningWithoutEndNeverExpiresByItself(): void
    {
        $set = WarningSet::fromAnswer(BuiltWarnings::answer(BuiltWarnings::warning(['EXPIRES' => null])));

        static::assertCount(1, $set->valid(self::now('2027-01-01 00:00')));
    }
}
