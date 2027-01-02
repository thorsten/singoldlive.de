# Fixtures für Vitest, Playwright und Lighthouse

`live.json`, `events.json` und `status.json` sind Antworten der eigenen API (`/api/live`, `/api/events`, `/api/status`),
erzeugt aus dem Backend im Testmodus: Uhr 22.12.2026, 18:17 Uhr Ortszeit (17:17 Uhr UTC, wie `LiveTestCase`), ein Lauf
der Cronjobs `live` und `daily` gegen die echten Antworten der Quellen in `tests/Fixtures/sources` (README dort). Neu
schreiben: `UPDATE_FIXTURES=1 vendor/bin/phpunit --filter FrontendFixtureTest`; derselbe Test prüft bei jedem Lauf, dass
das Backend noch genau diese Dateien liefert. Nichts daran ist von Hand geändert. Ändert sich die Form einer Antwort,
die Dateien neu erzeugen statt sie von Hand anzupassen. Der Testserver (`e2e/server.mjs`) setzt `generatedAt` beim
Ausliefern auf die Uhr des Rechners, wie das Backend.

Was sie zeigen: Nebel bei −0,6 °C, pünktliche Züge, „25 von 73 frei“ (die Summen von Singoldstrom über alle Standorte;
die Liste nennt die vier Standorte der gekürzten Antwort), keine Wetterwarnung, keine Vorhersage für den Abend (`weather.evening` leer, die echte
Antwort von Open-Meteo hat den Block `hourly` noch nicht). Nicht echt ist darin nur der Block
`rain`: Die Antwort des Radars dahinter ist **selbst gebaut** (`BuiltRadar::dry`, trocken), weil die echte Antwort von
Bright Sky eine Woche jünger ist als die Uhr. Auch der Status der Ladepunkte und die Antwort des DWD sind vom
29.12.2026 (`liveUpdatedAt` liegt deshalb nach der Uhr).

`live-altered.json` und `events-altered.json` sind derselbe Lauf mit **abgewandelten** Antworten der Quellen, für das,
was die echten nicht enthalten: Schneefall mit 4 cm Schnee (`SourceResponses::snowfall()`), der RE nach Kempten sieben
Minuten zu spät (`lateTrain()`), der Standort Augsburger Str. 82 voll belegt (`occupiedSite()`); das Radar antwortet
dort nicht, damit der Schneefall des Wettermodells gilt. Einzelne Felder echter Antworten sind geändert, das Ergebnis
ist **keine echte Antwort** mehr. Der Testserver liefert sie nicht; ein Test, der sie braucht, setzt sie selbst ein
(`altered()` in `src/test/api.ts`, `serveAltered()` in `e2e/support.ts`) und sagt das.

`plants.json` (`/api/plants`) ist eine echte Antwort von `https://singoldlive.de/api/plants` vom 22.12.2026, 12:19 Uhr
UTC, gekürzt wie `tests/Fixtures/sources/real-singoldstrom-plants.json` (11 von 62 Anlagen).

`radar-front.json` und `radar-none.json` sind Antworten von `/api/radar`, erzeugt aus dem Backend im Testmodus
(`UPDATE_FIXTURES=1 vendor/bin/phpunit --filter RadarFixtureTest`; derselbe Test prüft bei jedem Lauf, dass das Backend
noch genau diese Dateien liefert). Die Antwort von Bright Sky dahinter ist **selbst gebaut**
(`tests/Support/BuiltRadar.php`), keine Messung: `radar-front.json` ist eine Regenfront, die von Westen kommt und alle
fünf Minuten eine Zelle weiter nach Osten rückt (Lauf 22.12.2026, 18:15 Uhr Ortszeit, 31 Bilder), `radar-none.json` der
Stand vor dem ersten Abruf. Der Testserver liefert `radar-none.json`. Den Block `rain` zur Front und ihre
Verschiebung auf den Mittag baut `e2e/radar.spec.ts` selbst und nennt das dort.

`meta.json` (`/api/meta`) ist eine Antwort der eigenen API, erzeugt am 24.12.2026 aus dem Backend im Testmodus (Kernel
`test`, echte Uhr) mit dem Fahrplan in `public/city/stops-avv.json` und dem Rufbus aus `config/packages/singoldlive.yaml`.
Der Fahrplan gilt bis 31.12.2025, `timetable.expired` ist deshalb `true`.

Wetterwarnungen: `live.json` hat den echten Block `warnings` ohne Warnung. `e2e/warnings.spec.ts` ersetzt ihn je Test,
**selbst gebaut** aus `src/test/warnings.ts` in der Form, die `App\Live\View\WarningsView` liefert; die echten Antworten
des DWD vom 29.12.2026 enthalten keine Warnung für die Stadt (`tests/Fixtures/sources/README.md`).
