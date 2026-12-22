# Antworten der Quellen für Tests

Alle HTTP-Aufrufe in Tests sind gemockt (`MockHttpClient`). Die Dateien hier sind die Antworten dafür.

## Echt (`real-*`)

- `real-singoldtakt-board.json`: echte Antwort von `GET https://singoldtakt.de/api/board` vom 21.12.2026, 19:13 Uhr,
  übernommen aus den Fixtures von Singoldtakt (`frontend/e2e/fixtures/board.json`). Gekürzt: Feld `minTrips` und je
  Abfahrt der Block `history` entfernt, beide nutzt Singoldlive nicht.
- `real-singoldtakt-meta.json`: echte Antwort von `GET https://singoldtakt.de/api/meta` zur selben Zeit, unverändert.
- `real-singoldstrom-plants.json`: echte Antwort von `GET https://singoldstrom.de/api/plants`, wie sie Singoldlive am
  22.12.2026 um 12:19 Uhr UTC im Feld `plants` von `https://singoldlive.de/api/plants` ausliefert (unverändert
  durchgereicht). Gekürzt auf 11 der 62 Anlagen: je ein Speicher, Wasserkraftwerk, thermisches Kraftwerk und eine
  Biomasseanlage, dazu sieben Dachanlagen, darunter je zwei mit derselben Koordinate (Kern Liebers, Demharter).
  `aggregate` unverändert.

## Selbst gebaut (`synthetic-*`)

Die Arbeitsumgebung, in der Phase 4 entstand, erreichte `singoldstrom.de` und `api.open-meteo.com` nicht (Proxy).
Diese Dateien sind deshalb **selbst gebaute Beispiele**, keine echten Antworten. Die Zahlen und Namen sind erfunden.
Die **Form** folgt dem Code von Singoldstrom (öffentliches Repository `thorsten/singoldstrom.de`, Stand 22.12.2026:
`src/Api/NowProvider.php`, `src/Api/ChargingProvider.php`, Typen in `frontend/src/api/types.ts`, Beispiele in
`frontend/src/test/fixtures.ts`) und der Dokumentation von Open-Meteo.

- `synthetic-singoldstrom-now.json`: `GET /api/now`; `selfSufficiencyNow` ist ein Anteil (1 = 100 %), Werte können null sein.
- `synthetic-singoldstrom-charging-stations.json`: `GET /api/charging-stations`, GeoJSON; `properties.live` ist null bei
  Standorten ohne Status, sonst Zählung je Zustand mit `points`; dazu ein Standort `origin: live` ohne Hausnummer.
- `synthetic-open-meteo-current.json`: `GET /v1/forecast?current=…&timezone=UTC`; Kopf (Koordinaten, Höhe) wie in den
  echten Open-Meteo-Antworten in den Fixtures von Singoldstrom.

Offen (`docs/DECISIONS.md`): durch echte, gekürzte Antworten ersetzen. `make samples` legt sie in `var/samples` ab
(Listen auf vier Einträge gekürzt); danach die Dateien hierher kopieren, die `synthetic-*`-Dateien löschen und die
Tests auf die echten Werte anpassen.
