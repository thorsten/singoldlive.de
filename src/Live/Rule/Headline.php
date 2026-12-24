<?php

declare(strict_types=1);

namespace App\Live\Rule;

use DateTimeImmutable;
use DateTimeInterface;

/**
 * The one line on top of the page (docs/PLAN.md 5.5). The key names the basis (rule and subject), the text may change
 * while the key stays, e.g. the minutes until the next train. The short text is the same message in one line without a
 * full stop, for the head of the page while a card is open (docs/DESIGN.md); each rule writes it, the browser never shortens.
 */
final readonly class Headline
{
    public function __construct(
        public int $rule,
        public string $key,
        public string $text,
        public DateTimeImmutable $since,
        ?string $short = null,
    ) {
        $this->short = $short ?? $text;
    }

    public string $short;

    /**
     * @param array<array-key, mixed> $data
     */
    public static function fromPayload(array $data): ?self
    {
        $rule = $data['rule'] ?? null;
        $key = $data['key'] ?? null;
        $text = $data['text'] ?? null;
        $since = $data['since'] ?? null;
        // Snapshots written before the short text existed fall back to the long one
        $short = $data['short'] ?? null;
        if (!is_int($rule) || !is_string($key) || !is_string($text) || !is_string($since)) {
            return null;
        }
        $time = DateTimeImmutable::createFromFormat(DateTimeInterface::ATOM, $since);

        return false === $time ? null : new self($rule, $key, $text, $time, is_string($short) ? $short : null);
    }

    /**
     * @return array{rule: int, key: string, text: string, short: string, since: string}
     */
    public function toPayload(): array
    {
        return [
            'rule' => $this->rule,
            'key' => $this->key,
            'text' => $this->text,
            'short' => $this->short,
            'since' => $this->since->format(DateTimeInterface::ATOM),
        ];
    }
}
