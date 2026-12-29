<?php

declare(strict_types=1);

namespace App\Live\Source;

use App\Live\Model\ChargingSite;
use App\Live\Model\ChargingStatus;
use App\Live\Model\SolarNow;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * Solar estimate, charging sites and plants from Singoldstrom (docs/PLAN.md 3.2).
 */
class SingoldstromClient
{
    public function __construct(
        private readonly JsonFetcher $fetcher,
        #[Autowire('%app.source.singoldstrom%')]
        private readonly string $baseUri,
    ) {}

    public function now(): SolarNow
    {
        return SolarNow::fromPayload($this->fetcher->get($this->baseUri . '/api/now'));
    }

    /**
     * GeoJSON with one feature per site (Singoldstrom ChargingProvider): properties.live holds the points per state, or
     * is null when the site reports nothing; then all its chargePoints have no live state. Named by street, without the
     * operator. Sites without a usable position are skipped, because they could not be drawn anyway.
     *
     * The totals over all sites are read from "totals", which Singoldstrom counts once on its server (since
     * 29.12.2026). Nothing is counted here instead: an answer without the field or with a number missing fails the
     * fetch (docs/DECISIONS.md). The numbers per site still come from its feature. liveSource.fetchedAt says how old
     * the states are.
     */
    public function chargingStations(): ChargingStatus
    {
        $data = $this->fetcher->get($this->baseUri . '/api/charging-stations');
        $sites = [];
        foreach (Json::requireList($data, 'features') as $feature) {
            $coordinates = Json::listOf(Json::at($feature, 'geometry', 'coordinates'));
            $lon = Json::float($coordinates[0] ?? null);
            $lat = Json::float($coordinates[1] ?? null);
            if (null === $lon || null === $lat) {
                continue;
            }
            $properties = Json::at($feature, 'properties');
            $live = Json::at($properties, 'live');
            $states = [
                'available' => Json::int(Json::at($live, 'available')) ?? 0,
                'occupied' => Json::int(Json::at($live, 'occupied')) ?? 0,
                'outOfService' => Json::int(Json::at($live, 'outOfService')) ?? 0,
                'unknown' => Json::int(Json::at($live, 'unknown')) ?? 0,
            ];
            // Per site the larger number of register and live source counts; a site is at least one point
            $reported = array_sum($states);
            $points = max(1, $reported, Json::int(Json::at($properties, 'chargePoints')) ?? 0);
            $sites[] = [
                'id' => Json::string(Json::at($feature, 'id')) ?? sprintf('%.5f,%.5f', $lat, $lon),
                'name' => Json::string(Json::at($properties, 'street')),
                'lon' => $lon,
                'lat' => $lat,
                ...$states,
                'withoutLive' => $points - $reported,
                'powerKw' => Json::float(Json::at($properties, 'powerKw')),
                'connectors' => ChargingSite::connectors(Json::at($properties, 'connectors')),
            ];
        }
        usort($sites, static fn(array $a, array $b): int => strcmp($a['id'], $b['id']));

        return ChargingStatus::fromPayload([
            'sites' => $sites,
            'totals' => Json::at($data, 'totals'),
            'liveFetchedAt' => Json::at($data, 'liveSource', 'fetchedAt'),
        ]);
    }

    /**
     * Plants that may be shown one by one. Passed on as Singoldstrom delivers them; only the outer shape is checked.
     *
     * @return array<array-key, mixed>
     */
    public function plants(): array
    {
        $data = $this->fetcher->get($this->baseUri . '/api/plants');
        if (array_is_list($data) || is_array($data['features'] ?? null) || is_array($data['plants'] ?? null)) {
            return $data;
        }

        throw new SourceException('Singoldstrom /api/plants: neither a list nor "features" or "plants".');
    }
}
