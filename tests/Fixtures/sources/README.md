# Antworten der Quellen für Tests

Alle HTTP-Aufrufe in Tests sind gemockt (`MockHttpClient`); ein Test, der trotzdem ins Netz will, scheitert
(`tests/Support/NoNetwork.php`). Die Dateien hier sind die Antworten dafür. Alle sind echt (`real-*`). Selbst gebaut
ist nur das Regenradar, und das liegt nicht hier, sondern im Code (siehe unten).

## Echt (`real-*`)

Vier Dateien stammen aus einem Lauf von `make samples` am 22.12.2026 um 17:16 Uhr UTC (18:16 Uhr Ortszeit). Die Uhr
der Tests steht deshalb auf 17:17 Uhr UTC (`LiveTestCase`). `make samples` kürzt Listen auf vier Einträge.

- `real-singoldtakt-board.json`: `GET https://singoldtakt.de/api/board`. Zusätzlich gekürzt: Feld `minTrips` und je
  Abfahrt der Block `history` entfernt, beide nutzt SingoldLive nicht.
- `real-singoldtakt-meta.json`: `GET https://singoldtakt.de/api/meta`, unverändert.
- `real-singoldstrom-now.json`: `GET https://singoldstrom.de/api/now`, unverändert.
- `real-singoldstrom-charging-stations.json`: `GET https://singoldstrom.de/api/charging-stations`, die ersten vier
  Standorte. **Jünger als die anderen:** aus `make samples` vom 29.12.2026, 13:44 Uhr UTC, weil erst diese Antwort das
  Feld `totals` hat (73 Ladepunkte über alle Standorte, nicht nur die vier hier). Ihr Status (`liveSource.fetchedAt`,
  13:40 Uhr UTC) ist eine Woche jünger als die Uhr der Tests (liegt in ihrer Zukunft) und gilt dort als aktuell. Der Standort `1169668` meldet neun
  Ladepunkte, das Register nennt zwei (`chargePoints`); ein Standort hat `live: null`.
- `real-open-meteo-current.json`: `GET https://api.open-meteo.com/v1/forecast?current=…&timezone=UTC`, unverändert.

Älter ist nur:

- `real-singoldstrom-plants.json`: echte Antwort von `GET https://singoldstrom.de/api/plants`, wie sie SingoldLive am
  22.12.2026 um 12:19 Uhr UTC im Feld `plants` von `https://singoldlive.de/api/plants` ausliefert (unverändert
  durchgereicht). Gekürzt auf 11 der 62 Anlagen: je ein Speicher, Wasserkraftwerk, thermisches Kraftwerk und eine
  Biomasseanlage, dazu sieben Dachanlagen, darunter je zwei mit derselben Koordinate (Kern Liebers, Demharter).
  `aggregate` unverändert.

## Was die echten Antworten nicht enthalten

Am 22.12.2026 um 17:16 Uhr UTC war es neblig und dunkel, kein Zug hatte mehr als eine Minute Verspätung, und kein
Standort war voll belegt. Tests für Schneefall, einen verspäteten Zug, einen belegten Standort, einen Standort nur
aus der Live-Quelle und die Summen der Ladepunkte (`totals`, `liveSource.fetchedAt: null`) ändern deshalb einzelne
Felder einer echten Antwort im Test selbst (`SourceResponses::altered()`, `snowfall()`, `lateTrain()`,
`chargingTotals()`). Das Ergebnis ist keine echte Antwort mehr; jeder dieser
Tests nennt, was er geändert hat. Die Form bleibt die der echten Antwort.

Neue Stichprobe: `make samples` (braucht Netzzugang) legt die Antworten in `var/samples` ab. Wer sie hierher kopiert,
stellt die Uhr in `LiveTestCase` nach und passt die erwarteten Werte in den Tests an.

## Regenradar: selbst gebaut, echte Antwort fehlt noch

Für Bright Sky (`GET https://api.brightsky.dev/radar`, docs/PLAN.md 3.7) gibt es noch **keine echte Antwort**: Die
Umgebung, in der das Radar entstand, kam nicht ins Netz. Alle Radar-Antworten der Tests baut
`tests/Support/BuiltRadar.php` (trocken, Front von Westen, Regen hört auf, Lücken), in der Form, die die Dokumentation
von Bright Sky beschreibt: `radar[]` mit `timestamp`, `source` und `precipitation_5` (Base64, zlib, 2-Byte-Zahlen),
dazu `geometry`, `bbox` und `latlon_position`. Die Ecken sind aus der veröffentlichten Projektion des DWD für den
Ausschnitt gerechnet, nicht abgelesen. Nichts davon ist eine Messung.

Echte Antwort holen: `make samples` (oder `php bin/console app:live:fetch-samples`) legt sie ungekürzt als
`var/samples/real-brightsky-radar.json` ab. Danach hierher kopieren, einen Test gegen die Datei ergänzen und prüfen,
ob `geometry` und `bbox` so geschachtelt sind, wie `BrightSkyGeometry` sie liest (offener Punkt in
`docs/DECISIONS.md`).

## Wetterwarnungen: selbst gebaut, echte Antwort fehlt noch

Für den WFS des DWD (`dwd:Warnungen_Gemeinden`, docs/PLAN.md 3.9) gibt es noch **keine echte Antwort**: Die Umgebung,
in der die Warnungen entstanden, kam nicht ins Netz. Alle Antworten der Tests baut `tests/Support/BuiltWarnings.php`
als GeoJSON-`FeatureCollection` mit den Feldern aus dem Auftrag (`data/raw/warnungen/AUFTRAG.md`). Feldnamen,
Zeitformat und leere Felder sind Annahmen, die Texte sind nach dem Muster des DWD selbst geschrieben. Nichts davon ist
eine Warnung des DWD.

Echte Antworten holen: `make samples` legt sie ungekürzt nach `var/samples/` (`real-dwd-warnings-town.json`,
`real-dwd-warnings-bavaria.json` mit 40 Warnungen aus Bayern, `real-dwd-warnings-schema.json`). Danach gekürzt
hierher kopieren, Tests gegen die Dateien ergänzen (`tests/Unit/Live/Model/WarningSetTest.php`,
`tests/Functional/Live/WarningsTest.php`) und `App\Live\Source\DwdWarningReader` anpassen, wo die Annahmen nicht
stimmen.
