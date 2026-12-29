<?php

declare(strict_types=1);

namespace App\Tests\Support;

use Symfony\Component\HttpClient\Response\MockResponse;

/**
 * Self-made answers of the warnings WFS of the Deutscher Wetterdienst (synthetic, not real data), for what the real
 * answers of 29.12.2026 do not contain: a warning for the town, one in force, a severe one, updates, broken ones
 * (tests/Fixtures/sources/README.md). The form is that of the real answers: GeoJSON as GeoServer writes it without the
 * geometry, the same fields with the same types (WarningSetTest checks that against a real warning).
 * The example values (WINDBÖEN, Minor, "Amtliche WARNUNG vor WINDBÖEN") were seen in the layer on 28.12.2026; sender
 * and link are self-made, the real ones read "Deutscher Wetterdienst" and "https://dwd.de/warnungen".
 * Times fit the clock of LiveTestCase (22.12.2026, 17:17 UTC, a Tuesday).
 */
final class BuiltWarnings
{
    public const string URL = 'https://dwd.test/geoserver/dwd/ows';

    /**
     * The properties of one warning: gusts of wind, lowest level, in force since 17:00 UTC until 03:00 UTC.
     *
     * @param array<array-key, mixed> $changes
     *
     * @return array<array-key, mixed>
     */
    public static function warning(array $changes = []): array
    {
        return $changes
        + [
            'WARNCELLID' => 809_772_200,
            'IDENTIFIER' => '2.49.0.0.276.0.DWD.PVW.1798562400000.built-wind-1',
            'SENT' => '2026-12-22T16:40:00Z',
            'STATUS' => 'Actual',
            'MSGTYPE' => 'Alert',
            'EVENT' => 'WINDBÖEN',
            'RESPONSETYPE' => 'Prepare',
            'URGENCY' => 'Immediate',
            'SEVERITY' => 'Minor',
            'CERTAINTY' => 'Likely',
            'EC_II' => '51',
            'EC_GROUP' => 'WIND',
            'EFFECTIVE' => '2026-12-22T16:40:00Z',
            'ONSET' => '2026-12-22T17:00:00Z',
            'EXPIRES' => '2026-12-23T03:00:00Z',
            'SENDERNAME' => 'DWD / Nationales Warnzentrum Offenbach',
            'HEADLINE' => 'Amtliche WARNUNG vor WINDBÖEN',
            'DESCRIPTION' => 'Es treten Windböen mit Geschwindigkeiten um 55 km/h (15 m/s, 30 kn, Bft 7) aus westlicher Richtung auf.',
            'INSTRUCTION' => null,
            'WEB' => 'https://www.wettergefahren.de',
            'PARAMETERNAME' => 'Böen;Windrichtung',
            'PARAMETERVALUE' => '~55 [km/h];west',
        ];
    }

    /**
     * A severe one (level 3 of 4): self-made, in the wording the Deutscher Wetterdienst uses for such headlines.
     *
     * @param array<array-key, mixed> $changes
     *
     * @return array<array-key, mixed>
     */
    public static function severe(array $changes = []): array
    {
        return self::warning(
            $changes
            + [
                'IDENTIFIER' => '2.49.0.0.276.0.DWD.PVW.1798562400000.built-storm-1',
                'EVENT' => 'ORKANARTIGE BÖEN',
                'SEVERITY' => 'Severe',
                'EC_II' => '54',
                'HEADLINE' => 'Amtliche UNWETTERWARNUNG vor ORKANARTIGEN BÖEN',
                'DESCRIPTION' => "Es treten orkanartige Böen mit Geschwindigkeiten bis 110 km/h auf.\n\nIn Schauernähe sind Orkanböen möglich.",
                'INSTRUCTION' => "ACHTUNG! Hinweis auf mögliche Gefahren: Es können zum Beispiel Bäume entwurzelt werden.\nSchließen Sie alle Fenster und Türen!",
            ],
        );
    }

    /**
     * @param array<array-key, mixed> ...$warnings properties of each warning
     *
     * @return array<string, mixed>
     */
    public static function answer(array ...$warnings): array
    {
        $features = [];
        foreach (array_values($warnings) as $index => $properties) {
            $features[] = [
                'type' => 'Feature',
                'id' => 'Warnungen_Gemeinden.fid-built-' . $index,
                'geometry' => null,
                'properties' => $properties,
            ];
        }

        return [
            'type' => 'FeatureCollection',
            'features' => $features,
            'totalFeatures' => count($features),
            'numberMatched' => count($features),
            'numberReturned' => count($features),
            'timeStamp' => '2026-12-22T17:17:00.000Z',
            'crs' => null,
        ];
    }

    /**
     * @param array<array-key, mixed> ...$warnings
     */
    public static function response(array ...$warnings): MockResponse
    {
        return new MockResponse(json_encode(self::answer(...$warnings), JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE));
    }
}
