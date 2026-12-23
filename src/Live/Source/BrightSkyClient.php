<?php

declare(strict_types=1);

namespace App\Live\Source;

use App\Live\Model\RadarSeries;
use DateTimeImmutable;
use DateTimeInterface;
use DateTimeZone;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * Radar of the DWD through Bright Sky (docs/PLAN.md 3.7): no key, free for every use, data under the terms of the DWD
 * (CC BY 4.0). The answer mixes measurement and forecast, in 0.01 mm per 5 minutes, on a polar stereographic grid.
 */
class BrightSkyClient
{
    /** Asked for: this long before now (rounded down to five minutes) and this long ahead */
    public const int BACK_MINUTES = 30;
    public const int AHEAD_MINUTES = 120;

    public function __construct(
        private readonly JsonFetcher $fetcher,
        #[Autowire('%app.source.bright_sky%')]
        private readonly string $baseUri,
        #[Autowire('%app.location.latitude%')]
        private readonly float $latitude,
        #[Autowire('%app.location.longitude%')]
        private readonly float $longitude,
        #[Autowire('%app.radar.distance%')]
        private readonly int $distance,
    ) {}

    /**
     * Without "date" the answer starts an hour before the last measurement and reaches only one hour ahead, so both
     * ends are named. Less may come back.
     *
     * @return array<string, string>
     */
    public function query(DateTimeImmutable $now): array
    {
        $utc = $now->setTimezone(new DateTimeZone('UTC'));
        $from = $utc->modify(sprintf('-%d minutes', self::BACK_MINUTES));
        $from = $from->setTime((int) $from->format('G'), intdiv((int) $from->format('i'), 5) * 5);

        return [
            'lat' => (string) $this->latitude,
            'lon' => (string) $this->longitude,
            'distance' => (string) $this->distance,
            'date' => $from->format(DateTimeInterface::ATOM),
            'last_date' => $utc->modify(sprintf('+%d minutes', self::AHEAD_MINUTES))->format(DateTimeInterface::ATOM),
        ];
    }

    public function radar(DateTimeImmutable $now): RadarSeries
    {
        return $this->read($this->fetcher->get($this->baseUri . '/radar', $this->query($now)));
    }

    /**
     * @param array<array-key, mixed> $data the decoded answer
     */
    public function read(array $data): RadarSeries
    {
        return BrightSkyAnswer::read($data, $this->longitude, $this->latitude);
    }
}
