# Fixtures für Vitest, Playwright und Lighthouse

`live.json`, `events.json` und `status.json` sind Antworten der eigenen API (`/api/live`, `/api/events`, `/api/status`),
erzeugt am 22.12.2026 aus dem Backend im Testmodus: Uhr 21.12.2026, 19:15 Uhr Ortszeit, ein Lauf der Cronjobs `live` und
`daily` gegen die Quell-Fixtures in `tests/Fixtures/sources`. Züge sind dort echt (Singoldtakt), Solar, Ladesäulen,
Anlagen und Wetter selbst gebaut (siehe README dort). Ändert sich die Form einer Antwort, die Dateien neu erzeugen statt
sie von Hand anzupassen.

`plants.json` (`/api/plants`) ist eine echte Antwort von `https://singoldlive.de/api/plants` vom 22.12.2026, 12:19 Uhr
UTC, gekürzt wie `tests/Fixtures/sources/real-singoldstrom-plants.json` (11 von 62 Anlagen).
