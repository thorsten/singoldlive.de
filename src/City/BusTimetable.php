<?php

declare(strict_types=1);

namespace App\City;

use DateTimeImmutable;
use DateTimeZone;
use JsonException;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * Validity of the bus timetable in public/city/stops-avv.json (scripts/city/FORMAT.md). The file comes from the city
 * build; without it there are no bus lines. An expired timetable is a notice in /api/status, not an error: the
 * stops stay, the page shows "Fahrplan abgelaufen" instead of lines.
 */
final readonly class BusTimetable
{
    public function __construct(
        #[Autowire('%kernel.project_dir%/public/city/stops-avv.json')]
        private string $file,
        #[Autowire('%app.timezone%')]
        private string $timezone,
    ) {}

    /**
     * First and last day of the timetable, whether it has expired on the local day of $now; null without a file.
     *
     * @return array{validFrom: string, validTo: string, expired: bool}|null
     */
    public function state(DateTimeImmutable $now): ?array
    {
        $content = is_file($this->file) ? file_get_contents($this->file) : false;
        if (false === $content) {
            return null;
        }
        try {
            $data = json_decode($content, true, 8, JSON_THROW_ON_ERROR);
        } catch (JsonException) {
            return null;
        }
        $from = is_array($data) ? $data['validFrom'] ?? null : null;
        $to = is_array($data) ? $data['validTo'] ?? null : null;
        if (!is_string($from) || !is_string($to) || 1 !== preg_match('/^\d{4}-\d{2}-\d{2}$/', $to)) {
            return null;
        }
        $today = $now->setTimezone(new DateTimeZone($this->timezone))->format('Y-m-d');

        return ['validFrom' => $from, 'validTo' => $to, 'expired' => $to < $today];
    }
}
