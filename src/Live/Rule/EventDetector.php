<?php

declare(strict_types=1);

namespace App\Live\Rule;

use App\Entity\Event;
use App\Live\Model\LiveState;
use DateTimeImmutable;
use DateTimeZone;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * Finds the events of docs/PLAN.md 5.6 by comparing the previous and the current state. Each case gets a dedupe key,
 * so it is stored once however often the collector sees it. Pure: no database, no clock.
 */
final readonly class EventDetector
{
    public const string TRAIN_DELAYED = 'train_delayed';
    public const string TRAIN_CANCELED = 'train_canceled';
    public const string SOLAR_FIRST = 'solar_first';
    public const string SOLAR_PEAK = 'solar_peak';
    public const string CHARGING_FULL = 'charging_full';
    public const string SNOW_START = 'snow_start';
    public const string SNOW_END = 'snow_end';
    public const string SUNRISE = 'sunrise';
    public const string SUNSET = 'sunset';
    public const string WARNING_START = WarningEvents::START;
    public const string WARNING_END = WarningEvents::END;

    /**
     * @param array{delay_minutes: int, evening_hour: int} $config
     */
    public function __construct(
        #[Autowire('%app.events%')]
        private array $config,
        #[Autowire('%app.timezone%')]
        private string $timezone,
        #[Autowire('%app.location.latitude%')]
        private float $latitude,
        #[Autowire('%app.location.longitude%')]
        private float $longitude,
    ) {}

    /**
     * @param array{kw: float, at: DateTimeImmutable}|null $todayPeak highest solar power of the local day so far
     *
     * @return list<Event>
     */
    public function detect(LiveState $previous, LiveState $current, ?array $todayPeak = null): array
    {
        return [
            ...$this->trains($current),
            ...$this->solar($previous, $current, $todayPeak),
            ...$this->charging($previous, $current),
            ...$this->snow($previous, $current),
            ...$this->sun($current),
            ...WarningEvents::detect($previous, $current, $this->timezone),
        ];
    }

    /**
     * @return list<Event>
     */
    private function trains(LiveState $current): array
    {
        $events = [];
        foreach ($current->trains->departures ?? [] as $departure) {
            $data = [
                'time' => $departure->planned->setTimezone(new DateTimeZone($this->timezone))->format('H:i'),
                'type' => $departure->type,
                'destination' => Wording::place($departure->destination),
                'delayMin' => $departure->delayMin,
            ];
            $type = match (true) {
                $departure->canceled => self::TRAIN_CANCELED,
                $departure->delayMin >= $this->config['delay_minutes'] => self::TRAIN_DELAYED,
                default => null,
            };
            if (null !== $type) {
                $events[] = new Event(
                    $type,
                    $current->now,
                    str_replace('_', '-', $type) . ':' . $departure->key(),
                    $data,
                );
            }
        }

        return $events;
    }

    /**
     * @param array{kw: float, at: DateTimeImmutable}|null $todayPeak
     *
     * @return list<Event>
     */
    private function solar(LiveState $previous, LiveState $current, ?array $todayPeak): array
    {
        $solar = $current->solar;
        if (null === $solar) {
            return [];
        }
        $events = [];
        $local = $solar->timestamp->setTimezone(new DateTimeZone($this->timezone));
        // First power of the day: only on the change from nothing to something, not when the collector starts at noon
        if (($solar->pvKw ?? 0.0) > 0.0 && null !== $previous->solar && ($previous->solar->pvKw ?? 0.0) <= 0.0) {
            $events[] = new Event(self::SOLAR_FIRST, $solar->timestamp, 'solar-first:' . $local->format('Y-m-d'), [
                'kw' => $solar->pvKw,
            ]);
        }
        $nowLocal = $current->now->setTimezone(new DateTimeZone($this->timezone));
        if (
            null !== $todayPeak
            && $todayPeak['kw'] > 0.0
            && (int) $nowLocal->format('G') >= $this->config['evening_hour']
        ) {
            $events[] = new Event(self::SOLAR_PEAK, $current->now, 'solar-peak:' . $nowLocal->format('Y-m-d'), [
                'kw' => $todayPeak['kw'],
                'time' => $todayPeak['at']->setTimezone(new DateTimeZone($this->timezone))->format('H:i'),
            ]);
        }

        return $events;
    }

    /**
     * @return list<Event>
     */
    private function charging(LiveState $previous, LiveState $current): array
    {
        if (
            true !== $current->charging?->allOccupied($current->now)
            || true === $previous->charging?->allOccupied($previous->now)
        ) {
            return [];
        }

        return [
            new Event(self::CHARGING_FULL, $current->now, 'charging-full:' . $current->now->format('YmdHi'), [
                'occupied' => $current->charging->totals->occupied,
            ]),
        ];
    }

    /**
     * @return list<Event>
     */
    private function snow(LiveState $previous, LiveState $current): array
    {
        // Radar while it is fresh, else Open-Meteo: the same answer as picture and headline
        $before = $previous->precipitation();
        $now = $current->precipitation();
        if (null === $before || null === $now || $before->snowing() === $now->snowing()) {
            return [];
        }
        $type = $now->snowing() ? self::SNOW_START : self::SNOW_END;
        $time = $now->time;

        return [new Event($type, $time, sprintf('%s:%s', $type, $time->format('YmdHi')), [])];
    }

    /**
     * Sunrise and sunset of today, once each, as soon as they have happened.
     *
     * @return list<Event>
     */
    private function sun(LiveState $current): array
    {
        $times = SunCalculator::times($current->now, $this->latitude, $this->longitude, $this->timezone);
        if (null === $times) {
            return [];
        }
        $events = [];
        foreach ([self::SUNRISE => $times['sunrise'], self::SUNSET => $times['sunset']] as $type => $time) {
            if ($time > $current->now) {
                continue;
            }
            $events[] = new Event(
                $type,
                $time,
                sprintf('%s:%s', $type, $time->setTimezone(new DateTimeZone($this->timezone))->format('Y-m-d')),
                ['time' => $time->setTimezone(new DateTimeZone($this->timezone))->format('H:i')],
            );
        }

        return $events;
    }
}
