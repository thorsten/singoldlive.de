# Fixtures für Vitest, Playwright und Lighthouse

`live.json`, `events.json` und `status.json` sind Antworten der eigenen API (`/api/live`, `/api/events`, `/api/status`),
erzeugt am 22.12.2026 aus dem Backend im Testmodus: Uhr 21.12.2026, 19:15 Uhr Ortszeit, ein Lauf der Cronjobs `live` und
`daily` gegen die Quell-Fixtures in `tests/Fixtures/sources`, wie sie bis zum Commit `076ae4d` dort lagen. Züge waren
damals schon echt (Singoldtakt, 21.12.2026), Solar, Ladesäulen und Wetter aber **selbst gebaut** (erfundene Zahlen und
Namen in der Form der echten Antworten, mit Schneefall). Seit dem 22.12.2026 sind die Quell-Fixtures alle echt; diese
drei Dateien sind noch nicht daraus neu erzeugt (offen, siehe `docs/DECISIONS.md`). Ändert sich die Form einer Antwort,
die Dateien neu erzeugen statt sie von Hand anzupassen. Ausnahme: Das Feld `generatedAt` in `live.json` (seit Phase 8
in `/api/live`) ist von Hand ergänzt, mit der Uhr des damaligen Laufs. Der Testserver (`e2e/server.mjs`) setzt es beim
Ausliefern auf die Uhr des Rechners, wie das Backend.

`plants.json` (`/api/plants`) ist eine echte Antwort von `https://singoldlive.de/api/plants` vom 22.12.2026, 12:19 Uhr
UTC, gekürzt wie `tests/Fixtures/sources/real-singoldstrom-plants.json` (11 von 62 Anlagen).
