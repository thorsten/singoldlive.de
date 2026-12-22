<?php

declare(strict_types=1);

namespace App\Live\Rule;

use DateTimeImmutable;
use DateTimeInterface;

/**
 * The one line on top of the page (docs/PLAN.md 5.5). The key names the basis (rule and subject), the text may change
 * while the key stays, e.g. the minutes until the next train.
 */
final readonly class Headline
{
    public function __construct(
        public int $rule,
        public string $key,
        public string $text,
        public DateTimeImmutable $since,
    ) {}

    /**
     * @param array<array-key, mixed> $data
     */
    public static function fromPayload(array $data): ?self
    {
        $rule = $data['rule'] ?? null;
        $key = $data['key'] ?? null;
        $text = $data['text'] ?? null;
        $since = $data['since'] ?? null;
        if (!is_int($rule) || !is_string($key) || !is_string($text) || !is_string($since)) {
            return null;
        }
        $time = DateTimeImmutable::createFromFormat(DateTimeInterface::ATOM, $since);

        return false === $time ? null : new self($rule, $key, $text, $time);
    }

    /**
     * @return array{rule: int, key: string, text: string, since: string}
     */
    public function toPayload(): array
    {
        return [
            'rule' => $this->rule,
            'key' => $this->key,
            'text' => $this->text,
            'since' => $this->since->format(DateTimeInterface::ATOM),
        ];
    }
}
