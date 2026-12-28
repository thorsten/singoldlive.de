<?php

declare(strict_types=1);

namespace App\Live\Model;

use DateTimeImmutable;
use DateTimeInterface;

/**
 * One official weather warning of the Deutscher Wetterdienst for the town, as the WFS layer dwd:Warnungen_Gemeinden
 * names it (CAP fields). Texts are kept exactly as they came: no trimming, no change of case.
 */
final readonly class Warning
{
    /** CAP status of a real warning; exercises, tests and drafts carry another one and are never shown */
    public const string ACTUAL = 'Actual';
    public const string ALERT = 'Alert';
    public const string UPDATE = 'Update';

    /** CAP severity in rising order; anything else counts as level 0 */
    public const array LEVELS = ['Minor' => 1, 'Moderate' => 2, 'Severe' => 3, 'Extreme' => 4];

    public function __construct(
        public string $identifier,
        public string $status,
        public string $msgType,
        public string $severity,
        public string $headline,
        public ?string $event = null,
        public ?string $eventCode = null,
        public ?string $description = null,
        public ?string $instruction = null,
        public ?string $sender = null,
        public ?string $web = null,
        public ?DateTimeImmutable $sent = null,
        public ?DateTimeImmutable $effective = null,
        public ?DateTimeImmutable $onset = null,
        public ?DateTimeImmutable $expires = null,
    ) {}

    /**
     * For the snapshot, under the field names of the source: DwdWarningReader reads it back like an answer.
     *
     * @return array<string, string|null>
     */
    public function toPayload(): array
    {
        return [
            'IDENTIFIER' => $this->identifier,
            'STATUS' => $this->status,
            'MSGTYPE' => $this->msgType,
            'SEVERITY' => $this->severity,
            'HEADLINE' => $this->headline,
            'EVENT' => $this->event,
            'EC_II' => $this->eventCode,
            'DESCRIPTION' => $this->description,
            'INSTRUCTION' => $this->instruction,
            'SENDERNAME' => $this->sender,
            'WEB' => $this->web,
            'SENT' => $this->sent?->format(DateTimeInterface::ATOM),
            'EFFECTIVE' => $this->effective?->format(DateTimeInterface::ATOM),
            'ONSET' => $this->onset?->format(DateTimeInterface::ATOM),
            'EXPIRES' => $this->expires?->format(DateTimeInterface::ATOM),
        ];
    }

    /** A real warning: status "Actual", and a first message or its update (no cancel, no acknowledgement) */
    public function isShown(): bool
    {
        return self::ACTUAL === $this->status && in_array($this->msgType, [self::ALERT, self::UPDATE], true);
    }

    /** 1 (Minor) to 4 (Extreme), 0 for a severity we do not know */
    public function level(): int
    {
        return self::LEVELS[$this->severity] ?? 0;
    }

    /** Valid from ONSET, else from EFFECTIVE; null if the warning names neither */
    public function start(): ?DateTimeImmutable
    {
        return $this->onset ?? $this->effective;
    }

    public function hasStarted(DateTimeImmutable $now): bool
    {
        $start = $this->start();

        return null === $start || $start <= $now;
    }

    public function isExpired(DateTimeImmutable $now): bool
    {
        return null !== $this->expires && $this->expires <= $now;
    }

    public function isRunning(DateTimeImmutable $now): bool
    {
        return $this->hasStarted($now) && !$this->isExpired($now);
    }

    /** What the warning is about, for telling an update from another warning: the event code, else the event name */
    public function subject(): string
    {
        return $this->eventCode ?? $this->event ?? $this->headline;
    }

    /** Do the two periods share a moment? An open end or start counts as open */
    public function overlaps(self $other): bool
    {
        return self::before($this->start(), $other->expires) && self::before($other->start(), $this->expires);
    }

    /** Is $start before $end? A missing start or end is open and so always is */
    private static function before(?DateTimeImmutable $start, ?DateTimeImmutable $end): bool
    {
        return null === $start || null === $end || $start < $end;
    }

    /** A text exactly as it came; only null, other types and blank strings count as missing */
    public static function text(mixed $value): ?string
    {
        return is_string($value) && '' !== trim($value) ? $value : null;
    }
}
