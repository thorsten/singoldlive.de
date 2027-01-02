# Antworten der Quellen für Tests

Alle HTTP-Aufrufe in Tests sind gemockt (`MockHttpClient`); ein Test, der trotzdem ins Netz will, scheitert
(`tests/Support/NoNetwork.php`). Die Dateien hier sind die Antworten dafür. Alle sind echt (`real-*`). Selbst gebaut
sind nur Fälle, die die echten Antworten nicht enthalten; sie liegen nicht hier, sondern im Code (siehe unten).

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
- `real-open-meteo-current.json`: `GET https://api.open-meteo.com/v1/forecast?current=…&timezone=UTC`, unverändert. Ohne
  den Block `hourly`: Die Vorhersage je Stunde fragt SingoldLive erst seit dem 02.01.2027 ab.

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
`occupiedSite()`, `chargingTotals()`). Die Vorhersage je Stunde (`hourly`, 48 Stunden) ist ganz selbst gebaut
(`hourlyForecast()`), nach der Dokumentation von Open-Meteo und noch nicht gegen eine echte Antwort geprüft
(docs/DECISIONS.md, 02.01.2027). Das Ergebnis ist keine echte Antwort mehr; jeder dieser
Tests nennt, was er geändert hat. Die Form bleibt die der echten Antwort.

Aus diesen Antworten entstehen auch die Antworten der eigenen API für Vitest und Playwright
(`frontend/e2e/fixtures`, README dort): `FrontendFixtureTest` schreibt sie mit `UPDATE_FIXTURES=1` und prüft sonst,
dass das Backend noch genau sie liefert. Wer hier eine Antwort tauscht, erzeugt sie neu und zieht die Tests des
Frontends nach.

Neue Stichprobe: `make samples` (braucht Netzzugang) legt die Antworten in `var/samples` ab. Wer sie hierher kopiert,
stellt die Uhr in `LiveTestCase` nach und passt die erwarteten Werte in den Tests an.

## Regenradar und Wetterwarnungen: echt seit dem 29.12.2026

Drei Dateien stammen aus `make samples` vom 29.12.2026, 13:44 Uhr UTC. Sie sind eine Woche jünger als die Uhr der
Tests; Tests mit ihnen stellen die Uhr selbst auf diesen Tag.

- `real-brightsky-radar.json`: `GET https://api.brightsky.dev/radar` für Schwabmünchen, unverändert. 31 Bilder mit
  81 × 81 Zellen: sieben gemessene von 13:10 bis 13:40 Uhr UTC, danach zwei Stunden Vorhersage. Leichter Regen westlich
  der Stadt, in der Stadt keiner. `geometry.coordinates` ist eine flache Liste der vier Ecken ab Nordwesten (kein
  GeoJSON-Ring), `bbox` nennt oben, links, unten, rechts. `latlon_position` (39,816/40,167) zählt ab der Mitte der
  ersten Zelle; die Ecken spannen die Außenkanten auf, nach ihnen liegt die Stadt bei 40,316/40,665. Die Prüfung in
  `BrightSkyGeometry` zieht deshalb eine halbe Zelle ab.
- `real-dwd-warnings-town.json`: WFS des DWD, Layer `dwd:Warnungen_Gemeinden`, für die Warnzelle der Stadt,
  unverändert. Keine Warnung. `SourceResponses` liefert diese Antwort, wenn ein Test nichts anderes vorgibt.
- `real-dwd-warnings-bavaria.json`: derselbe Layer für Bayern, gekürzt auf die ersten vier der 40 geholten Warnungen
  (`totalFeatures`, `numberMatched` und `numberReturned` unverändert, also 213, 213 und 40). Alle vier warnen vor
  leichtem Frost ab 23:00 Uhr UTC: eine vom Typ „Alert“ für eine Gemeinde, drei vom Typ „Update“ mit derselben
  Kennung für drei andere Gemeinden. Eine Kennung steht also für viele Gemeinden; der Vorgänger eines „Update“ ist in
  der Antwort nicht mehr enthalten.

Das Schema des Layers (`var/samples/real-dwd-warnings-schema.json`, nicht hier abgelegt) nennt 37 Felder, darunter
keines für den Vorgänger einer Warnung (CAP `references`). Pflicht ist dort nur `IDENTIFIER`.

## Was diese Antworten nicht enthalten

Am 29.12.2026 gab es keine Warnung für die Stadt, in Bayern nur Frost der niedrigsten Stufe, und es regnete nicht in
der Stadt. Alles andere bauen die Tests selbst und nennen es so:

- `tests/Support/BuiltWarnings.php`: Warnung für die Stadt, laufende Warnung, Stufe 3, Updates, kaputte Antworten.
  Felder und Typen sind die einer echten Warnung (`WarningSetTest::testTheSelfMadeWarningsHaveTheFieldsOfARealOne`).
  Die Texte sind nach dem Muster des DWD selbst geschrieben; nichts davon ist eine Warnung des DWD.
- `SourceResponses::frostForOneMunicipality()`: die echten Warnungen aus Bayern, beschränkt auf eine Gemeinde, so
  wie eine Antwort für die Stadt aussähe. Die Gemeinde ist nicht Schwabmünchen.
- `tests/Support/BuiltRadar.php`: trocken, Front von Westen, Regen hört auf, Lücken. Form wie die echte Antwort. Die
  Ecken sind aus der veröffentlichten Projektion des DWD gerechnet und liegen eine halbe Zelle südöstlich der echten
  (Stadt bei 39,8/40,2 statt 40,3/40,7 ab Außenkante); die Tests zur Lage der Stadt im echten Raster nutzen die echte
  Antwort. Nichts davon ist eine Messung.
