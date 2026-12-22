# Antworten der Quellen für Tests

Alle HTTP-Aufrufe in Tests sind gemockt (`MockHttpClient`). Die Dateien hier sind die Antworten dafür.

## Echt (`real-*`)

- `real-singoldtakt-board.json`: echte Antwort von `GET https://singoldtakt.de/api/board` vom 21.12.2026, 19:13 Uhr,
  übernommen aus den Fixtures von Singoldtakt (`frontend/e2e/fixtures/board.json`). Gekürzt: Feld `minTrips` und je
  Abfahrt der Block `history` entfernt, beide nutzt Singoldlive nicht.
- `real-singoldtakt-meta.json`: echte Antwort von `GET https://singoldtakt.de/api/meta` zur selben Zeit, unverändert.

## Selbst gebaut (`synthetic-*`)

Die Arbeitsumgebung, in der Phase 4 entstand, erreichte `singoldstrom.de` und `api.open-meteo.com` nicht (Proxy).
Diese Dateien sind deshalb **selbst gebaute Beispiele** nach der Feldliste in `docs/PLAN.md` 3.2 und 3.3 und der
Dokumentation von Open-Meteo, keine echten Antworten. Die Zahlen sind erfunden und nur für Tests.

- `synthetic-singoldstrom-now.json`: Form von `GET /api/now`.
- `synthetic-singoldstrom-charging-stations.json`: GeoJSON wie `GET /api/charging-stations`, je Standort `live`;
  ein Standort ohne `live` steht für eine Säule ohne Status. Lage der Felder (`properties.live`) angenommen.
- `synthetic-singoldstrom-plants.json`: angenommene Form von `GET /api/plants` (GeoJSON).
- `synthetic-open-meteo-current.json`: Form von `GET /v1/forecast?current=…&timezone=UTC`.

Offen (`docs/DECISIONS.md`): durch echte, gekürzte Antworten ersetzen, sobald eine Umgebung mit Zugang sie abrufen kann.
