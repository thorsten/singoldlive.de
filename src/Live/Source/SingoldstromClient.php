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
     * is null when the site reports nothing; then all its chargePoints count as unknown. Named by street, without the
     * operator. Sites without a usable position are skipped, because they could not be drawn anyway.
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
            $sites[] = [
                'id' => Json::string(Json::at($feature, 'id')) ?? sprintf('%.5f,%.5f', $lat, $lon),
                'name' => Json::string(Json::at($properties, 'street')),
                'lon' => $lon,
                'lat' => $lat,
                'available' => Json::int(Json::at($live, 'available')) ?? 0,
                'occupied' => Json::int(Json::at($live, 'occupied')) ?? 0,
                'outOfService' => Json::int(Json::at($live, 'outOfService')) ?? 0,
                'unknown' => is_array($live)
                    ? Json::int(Json::at($live, 'unknown')) ?? 0
                    : max(1, Json::int(Json::at($properties, 'chargePoints')) ?? 1),
                'powerKw' => Json::float(Json::at($properties, 'powerKw')),
                'connectors' => ChargingSite::connectors(Json::at($properties, 'connectors')),
            ];
        }
        usort($sites, static fn(array $a, array $b): int => strcmp($a['id'], $b['id']));

        return ChargingStatus::fromPayload(['sites' => $sites]);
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
