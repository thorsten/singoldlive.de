# Fixtures für Vitest, Playwright und Lighthouse

`live.json`, `events.json` und `status.json` sind Antworten der eigenen API (`/api/live`, `/api/events`, `/api/status`),
erzeugt am 22.12.2026 aus dem Backend im Testmodus: Uhr 21.12.2026, 19:15 Uhr Ortszeit, ein Lauf der Cronjobs `live` und
`daily` gegen die Quell-Fixtures in `tests/Fixtures/sources`, wie sie bis zum Commit `076ae4d` dort lagen. Züge waren
damals schon echt (Singoldtakt, 21.12.2026), Solar, Ladesäulen und Wetter aber **selbst gebaut** (erfundene Zahlen und
Namen in der Form der echten Antworten, mit Schneefall). Seit dem 22.12.2026 sind die Quell-Fixtures alle echt; diese
drei Dateien sind noch nicht daraus neu erzeugt (offen, siehe `docs/DECISIONS.md`). Ändert sich die Form einer Antwort,
die Dateien neu erzeugen statt sie von Hand anzupassen. Ausnahme: Das Feld `generatedAt` in `live.json` (seit Phase 8
in `/api/live`) ist von Hand ergänzt, mit der Uhr des damaligen Laufs. Der Testserver (`e2e/server.mjs`) setzt es beim
Ausliefern auf die Uhr des Rechners, wie das Backend. Zweite Ausnahme (29.12.2026): Der Block `charging` und der Wert
„Ladesäulen“ in `live.json` sind von Hand auf die Form mit den Summen von Singoldstrom gebracht (`chargePoints`,
`live`, `liveUpdatedAt`, `outOfService`, `unknown`, `withoutLive` statt `withoutStatus`; „1 von 8 frei“), weiter
**selbst gebaut**.

`plants.json` (`/api/plants`) ist eine echte Antwort von `https://singoldlive.de/api/plants` vom 22.12.2026, 12:19 Uhr
UTC, gekürzt wie `tests/Fixtures/sources/real-singoldstrom-plants.json` (11 von 62 Anlagen).

`radar-front.json` und `radar-none.json` sind Antworten von `/api/radar`, erzeugt aus dem Backend im Testmodus
(`UPDATE_FIXTURES=1 vendor/bin/phpunit --filter RadarFixtureTest`; derselbe Test prüft bei jedem Lauf, dass das Backend
noch genau diese Dateien liefert). Die Antwort von Bright Sky dahinter ist **selbst gebaut**
(`tests/Support/BuiltRadar.php`), keine Messung: `radar-front.json` ist eine Regenfront, die von Westen kommt und alle
fünf Minuten eine Zelle weiter nach Osten rückt (Lauf 21.12.2026, 19:15 Uhr Ortszeit, 31 Bilder), `radar-none.json` der
Stand vor dem ersten Abruf. Der Testserver liefert `radar-none.json`; `live.json` hat noch keinen Block `rain` (siehe
oben: nicht von Hand ergänzt), die Seite behandelt das wie „kein Radar“. Den Block `rain` und die Verschiebung der Front
auf den Mittag baut `e2e/radar.spec.ts` selbst und nennt das dort.

`meta.json` (`/api/meta`) ist eine Antwort der eigenen API, erzeugt am 24.12.2026 aus dem Backend im Testmodus (Kernel
`test`, echte Uhr) mit dem Fahrplan in `public/city/stops-avv.json` und dem Rufbus aus `config/packages/singoldlive.yaml`.
Der Fahrplan gilt bis 31.12.2025, `timetable.expired` ist deshalb `true`.

Wetterwarnungen: `live.json` hat keinen Block `warnings`. `e2e/warnings.spec.ts` setzt ihn je Test ein, **selbst
gebaut** aus `src/test/warnings.ts` in der Form, die `App\Live\View\WarningsView` liefert; echte Antworten des DWD
fehlen noch (`tests/Fixtures/sources/README.md`).
