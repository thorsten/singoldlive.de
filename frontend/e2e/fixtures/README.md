# Fixtures für Vitest, Playwright und Lighthouse

`live.json`, `events.json` und `status.json` sind Antworten der eigenen API (`/api/live`, `/api/events`, `/api/status`),
erzeugt am 22.12.2026 aus dem Backend im Testmodus: Uhr 21.12.2026, 19:15 Uhr Ortszeit, ein Lauf der Cronjobs `live` und
`daily` gegen die Quell-Fixtures in `tests/Fixtures/sources`. Züge sind dort echt (Singoldtakt), Solar, Ladesäulen,
Anlagen und Wetter selbst gebaut (siehe README dort). Ändert sich die Form einer Antwort, die Dateien neu erzeugen statt
sie von Hand anzupassen.

`plants.json` (`/api/plants`) ist **von Hand** in der Form von `PlantsController` gebaut: die selbst gebaute Quell-Fixture
`tests/Fixtures/sources/synthetic-singoldstrom-plants.json`, ergänzt um eine erfundene Dachanlage auf einem Haus beim
Bahnhof (`SEE900000000401`, 9,6 kW), damit der Test „Solarmodule“ etwas im Bild hat. Zu ersetzen, sobald eine echte,
gekürzte Antwort vorliegt (docs/DECISIONS.md).
