# SingoldLive – Projektplan

Schwabmünchen als lebendige 3D-Miniatur im Vollbild: Züge fahren ein, wenn sie wirklich kommen, Solardächer
leuchten, wenn die Sonne Strom macht, Ladesäulen zeigen, ob sie frei sind, und es schneit, wenn es schneit.
Drittes Projekt neben Singoldstrom und Singoldtakt, deren Daten es sichtbar macht.

Domain: `singoldlive.de`
Referenz-Entwurf: https://claude.ai/artifact/5SJUYxJb6vcp64WuFeQE1d (Beispieldaten, noch nicht live)
Code des Entwurfs und der Datenaufbereitung: `starter/`

Stand: 22.12.2026

---

## 1. Ziele

- **Die Stadt ist die Startseite:** ganz Schwabmünchen schräg von oben, mit amtlichen Gebäudehöhen und Dachformen.
- **Live:** Züge, Solarstrom, Ladesäulen, Wetter und Tageslicht verändern das Bild.
- **Eine Überschrift:** Sie nennt, was gerade am interessantesten ist.
- **Vier Werte:** Bahnhof, Dächer, Ladesäulen, Himmel. Ein Klick fliegt zum Ort und erklärt die Zahl.
- **Mein Haus:** Adresse suchen, hinfliegen, merken. Gespeichert wird nur im eigenen Browser.
- **Wege:** zwei Häuser oder Orte wählen, den Weg zu Fuß oder mit dem Rad in der Stadt sehen, Länge und Dauer lesen.
  „Zum Bahnhof“ sagt, wann man losgehen muss, um den nächsten Zug zu erreichen. Gerechnet wird nur im Browser.
- **Gerade passiert:** kurze, automatisch erzeugte Liste der letzten Ereignisse.
- **Was ist echt?** Auf einer Seite steht, was gemessen, geschätzt und nur gezeichnet ist.

Nicht-Ziele (vorerst): Nutzerkonten, Kommentare, Veranstaltungskalender, Straßenverkehr (auch keine Wege mit dem Auto), Kameras,
Solarmodule auf Privathäusern (außer selbst gesetzt, nur im eigenen Browser), Pegel der Singold (siehe 3.6).

### Tonfall

Wie Singoldtakt: Die Seite darf frech sein, aber jede Zeile ist durch eine Zahl auf derselben Seite gedeckt.
Keine Ursachen behaupten, keine Schuldzuweisung, kein Spott über Personal.

---

## 2. Stack

Wie Singoldstrom und Singoldtakt. Aufbau, Tooling, CI, Hooks und Deployment kommen aus
`thorsten/singoldtakt.de`; was dort gelöst ist, wird übernommen und nicht neu erfunden. Neu ist nur three.js.

| Bereich           | Wahl                                                                          |
|-------------------|-------------------------------------------------------------------------------|
| Backend           | Symfony 8, PHP 8.5, Doctrine ORM, reine JSON-API unter `/api`                 |
| Datenbank         | MariaDB                                                                       |
| Frontend          | React 19, TypeScript (strict), Tailwind CSS 4, Vite in `frontend/`            |
| 3D                | three.js als npm-Paket, ohne React-Wrapper                                    |
| Integration       | `pentatrion/vite-bundle`                                                      |
| Stadtdaten        | Python-Skripte in `scripts/city/`, von Hand oder als GitHub Action            |
| Tests Backend     | PHPUnit 13, Mago, Abdeckung ≥ 80 %                                            |
| Tests Frontend    | Vitest und Testing Library, Abdeckung ≥ 80 %, Playwright, Lighthouse          |
| Tests Stadtdaten  | pytest und die Prüfgrößen aus Abschnitt 6                                     |
| Lokal             | Docker Compose, `make help` zeigt alle Befehle                                |
| Commits           | Conventional Commits, commitlint lokal und in der CI                          |
| Hosting           | all-inkl, nur FTP, kein SSH. Cronjobs rufen URLs auf.                         |
| Build, Deploy     | ausschließlich GitHub Actions, FTP-Deployment bei Push auf `main`             |

Commit-Scopes: `api`, `live`, `city`, `engine`, `frontend`, `ui`, `docker`, `deploy`, `deps`.

### Aufbau

```
singoldtakt.de ─┐
singoldstrom.de ┼─► Cron: LiveCollector ─► MariaDB ─► /api/live ─► React ─► 3D-Engine
Open-Meteo ─────┘                                                               ▲
OSM + LoD2 ─► scripts/city ─► public/city/*.bin (statisch, versioniert) ────────┘
```

- **Der Browser spricht nur mit `singoldlive.de`.** Das Backend sammelt, speichert und liefert aus. Damit hängt die
  Last auf den Quellen nicht von der Besucherzahl ab, keine IP-Adresse geht an Dritte, und fällt eine Quelle aus,
  bleibt der letzte Stand mit Zeitangabe stehen. Singoldtakt braucht so auch keine CORS-Freigabe.
- **Engine getrennt von React.** Die Engine ist eine eigene Klasse mit kleiner Schnittstelle (`setLive`, `flyTo`,
  `select`, `setQuality`, `dispose`) und meldet Klicks als Ereignis. React zeichnet nur die Oberfläche darüber.
- **Rechnen getrennt von Zeichnen.** Zugposition, Sonnenstand, Dekodierung der Kacheln, Kamerafahrt und Auswahl der
  Überschrift sind reine Funktionen ohne WebGL und voll testbar. Nur der dünne WebGL-Teil ist von der
  Abdeckungsmessung ausgenommen und wird mit Playwright geprüft; jede Ausnahme steht in `docs/DECISIONS.md`.

---

## 3. Datenquellen

### 3.1 Singoldtakt (Züge)

- `GET https://singoldtakt.de/api/board`: `departures[]` mit `time`, `planned`, `expected`, `delayMin`, `timeType`
  (`SCHEDULE`, `PREVIEW`, `REAL`), `canceled`, `platform`, `platformChanged`, `type`, `number`, `line`, `destination`,
  `direction` (`augsburg`, `sued`), `history`.
- `GET https://singoldtakt.de/api/meta`: `collector.lastSuccess` und `collector.stale`.
- Der Sammler dort läuft alle fünf Minuten, genauer kann es hier nicht werden.
- Enthalten sind nur Züge, die in Schwabmünchen halten. Durchfahrten und Güterzüge fehlen und werden nicht gezeigt.
- Quelle im Footer: „Quelle: DB InfraGO AG, OpenBoards“. Ob die Weitergabe an eine zweite Seite erlaubt ist,
  ist offen (Abschnitt 10).

### 3.2 Singoldstrom (Solar, Ladesäulen, Anlagen)

- `GET /api/now`: `timestamp`, `pvKw`, `todayKwh`, `todayForecastKwh`, `installedKwp`, `selfSufficiencyNow`,
  `priceCtKwh`, `trafficLight`. Die Werte sind geschätzt, nicht gemessen. Höchstens eine Anfrage alle fünf Minuten.
- `GET /api/charging-stations`: GeoJSON, je Standort `live` mit `available`, `occupied`, `outOfService`, `unknown`.
  Aktualisiert alle zehn Minuten. Viele Säulen, zum Beispiel die der LEW, melden keinen Status: Sie bleiben grau
  und zählen nie als frei.
- `GET /api/plants`: nur Anlagen, die einzeln gezeigt werden dürfen. Stand 22.12.2026: 47 Dachanlagen, 4 Speicher,
  3 Wasserkraftwerke, 7 thermische Kraftwerke, 1 Biomasseanlage. Täglich abrufen reicht.
- Quellen im Footer: Marktstammdatenregister, Ladesäulenregister, Open-Meteo, Wortlaut wie bei Singoldstrom.

### 3.3 Open-Meteo (Wetter)

- Aktuelle Werte für 48,1785 N, 10,7625 E: `temperature_2m`, `weather_code`, `cloud_cover`, `precipitation`,
  `snowfall`, `snow_depth`, `wind_speed_10m`, `wind_direction_10m`, `visibility`, `is_day`.
- Im selben Abruf die Vorhersage je Stunde für zwei Tage (`hourly`, `forecast_days=2`): `temperature_2m`,
  `weather_code`, `cloud_cover`, `precipitation`, `snowfall`, `wind_speed_10m`, `wind_direction_10m`. `/api/live`
  liefert daraus die Stunden von 18 bis 24 Uhr Ortszeit des laufenden Tages (`weather.evening`); angezeigt wird das
  noch nirgends.
- CC BY 4.0, kostenlos nur für nicht kommerzielle Nutzung. Die Seite bleibt nicht kommerziell (Betreiber, 30.12.2026). Modellwerte, keine Messstation: So steht es auch auf der Seite.
- Der Sonnenstand wird selbst berechnet.

### 3.4 OpenStreetMap (Karte)

- Straßen, Wege, Gleise, Bahnsteige, Flächen, Wasser, einzelne Bäume, Adressen, Gebäude, die in LoD2 fehlen.
- Wegenetz für Wege zu Fuß und mit dem Rad (`public/city/osm/paths.bin`, Format in `scripts/city/FORMAT.md`): Knoten
  nur an Kreuzungen und Enden, je Kante Länge, Straßenname, Klasse, Belag, Licht, Treppe, Unterführung oder Brücke,
  Bahnübergang, Einbahn fürs Rad und Zugang (`access`, `foot`, `bicycle`). Höchstens 100 kB nach gzip, geladen erst
  mit der Routenplanung. Private Zufahrten nur als Anfang oder Ende einer Route.
- Straßennetz für die gezeichneten Autos (`public/city/osm/roads.bin`): öffentliche Straßen ohne Zufahrten und
  Parkplätze, Einbahn, Tempo aus `maxspeed` (sonst 50), verkehrsberuhigte Bereiche, zeitweises Tempo aus
  `maxspeed:conditional`. Höchstens 30 kB nach gzip, geladen nach dem ersten vollständigen Bild.
- ODbL. Footer: „© OpenStreetMap-Mitwirkende“ mit Link. Die daraus erzeugten Kartendateien stehen ebenfalls unter
  ODbL und werden so gekennzeichnet zum Herunterladen angeboten.

### 3.5 LoD2 der Bayerischen Vermessungsverwaltung (Gebäude)

- Sechs CityGML-Kacheln (Ostwert 628 und 630, Nordwert 5334, 5336, 5338), UTM 32. Dachformen und Höhen sind amtlich.
- CC BY 4.0. Footer: „Bayerische Vermessungsverwaltung – www.geodaten.bayern.de“ mit dem Hinweis „bearbeitet“.
- Rohdaten liegen auf dem Branch `daten-lod2` und kommen nicht nach `main`.
- Gebäude und OSM-Daten bleiben in getrennten Dateien, damit die Lizenzen nicht vermischt werden.

### 3.6 Bewusst nicht: Pegel der Singold

Der Hochwassernachrichtendienst darf nicht genutzt werden, und der Gewässerkundliche Dienst untersagt automatische
Abrufe (dokumentiert in `docs/DECISIONS.md` von Singoldstrom). Der Fluss wird deshalb nur gezeichnet, ohne Wert.
Das ändert sich erst mit einer Zustimmung des Landesamts für Umwelt.

### 3.7 Bright Sky (Regenradar des Deutschen Wetterdienstes)

- `GET https://api.brightsky.dev/radar?lat=48.1785&lon=10.7625&distance=40000&date=<UTC>&last_date=<UTC>`, Format
  `compressed` (Base64, zlib, 2-Byte-Zahlen, Little Endian). `date` ist jetzt minus 30 Minuten, abgerundet auf fünf
  Minuten, `last_date` jetzt plus zwei Stunden: höchstens 31 Bilder mit 81 × 81 Zellen, es können weniger sein.
- Messung und Vorhersage stehen in einer Liste. `source` nennt den Lauf (`RADARCOMP::RV::<Zeit>`); Bilder nach dem
  jüngsten Lauf sind Vorhersage.
- Werte in 0,01 mm je fünf Minuten: mm je Stunde = Wert × 0,12.
- Das Raster ist polarstereografisch, eine Zelle rund 0,935 km, leicht gegen Norden gedreht. Ein Ort wird bilinear
  aus den vier Ecken (`geometry`: Nordwest, Südwest, Südost, Nordost) bestimmt; die Stadtmitte liegt bei Spalte 39,8
  und Zeile 40,2 (`latlon_position`).
- Das Radar unterscheidet Regen und Schnee nicht: Die Art kommt aus Open-Meteo.
- Daten des DWD, CC BY 4.0. Im Footer und auf `/methodik`: „Radardaten: Deutscher Wetterdienst, bearbeitet“, mit Link
  zum DWD und zur Lizenz, dazu „über Bright Sky“.
- Gespeichert wird nur der letzte Stand (`live_snapshot`), keine Zeitreihe.

### 3.8 Fahrplan des AVV (Buslinien)

- GTFS-Feed des Augsburger Verkehrs- und Tarifverbunds (`GTFS_AVV.zip`), CC BY 4.0. Liegt lokal in
  `data/raw/avv/`, für den Workflow auf dem Branch `daten-lod2` unter `avv/GTFS_AVV.zip`, nie auf `main`.
- Gelesen werden Haltestellen, Linien, Fahrten, Halte und Kalender (`calendar`, `calendar_dates`). Daraus entsteht
  `public/city/stops-avv.json`: je Haltestelle die Linien mit bis zu zwei Zielen und „nur an Schultagen“, dazu die
  Gültigkeit. Lage und Name der Haltestellen kommen aus OpenStreetMap (`stops-osm.json`); beide Dateien bleiben
  getrennt, der Browser verbindet sie über die Haltestellennummer (Format in `scripts/city/FORMAT.md`).
- Abfahrtszeiten liest das Skript mit ein, die Seite zeigt sie noch nicht (Phase 9).
- Namensnennung auf `/ueber#quellen`, in `/api/meta` und in der Karte der Haltestelle: „Augsburger Verkehrs- und Tarifverbund GmbH (AVV), CC BY
  4.0, bearbeitet“. Nach jedem Fahrplanwechsel neu einlesen (`docs/CITY-DATA.md`); ein abgelaufener Fahrplan ist ein
  Hinweis in `/api/status`, kein 503.
- Rufbus AktiVVo: Angaben samt Prüfdatum in `config/packages/singoldlive.yaml` (`app.rufbus`), nicht im Code.

### 3.9 Wetterwarnungen des Deutschen Wetterdienstes

- `GET https://maps.dwd.de/geoserver/dwd/ows?service=WFS&version=2.0.0&request=GetFeature&typeName=dwd:Warnungen_Gemeinden&outputFormat=application/json&CQL_FILTER=WARNCELLID=809772200&propertyName=…`
  (`App\Live\Source\DwdWarningsQuery`). Warnzelle 809772200 ist „Stadt Schwabmünchen“. `propertyName` nennt nur die
  Felder, die gebraucht werden, ohne Geometrie: `IDENTIFIER`, `SENT`, `STATUS`, `MSGTYPE`, `EVENT`, `SEVERITY`,
  `URGENCY`, `CERTAINTY`, `RESPONSETYPE`, `EC_II`, `EC_GROUP`, `EFFECTIVE`, `ONSET`, `EXPIRES`, `SENDERNAME`,
  `HEADLINE`, `DESCRIPTION`, `INSTRUCTION`, `WEB`, `PARAMETERNAME`, `PARAMETERVALUE`.
- Gültig ist eine Warnung von `ONSET` (fehlt es: `EFFECTIVE`) bis `EXPIRES`. Gezeigt wird nur `STATUS` „Actual“ mit
  `MSGTYPE` „Alert“ oder „Update“. Gleiche `IDENTIFIER` zählen einmal, eine neuere Meldung zum selben Ereignis ersetzt
  die ältere (Abschnitt 5.9).
- Texte (`HEADLINE`, `DESCRIPTION`, `INSTRUCTION`) gehen unverändert durch, als Text, nie als HTML.
- Daten des DWD, CC BY 4.0. Quellenvermerk: „Wetterwarnungen: Deutscher Wetterdienst, CC BY 4.0“, mit Link zum DWD
  und zur Lizenz. Ob „bearbeitet“ dazugehört, ist offen (`docs/DECISIONS.md`).
- Gespeichert wird nur der letzte Stand (`live_snapshot`), keine Zeitreihe.
- **Nicht gebaut:** Warnungen des Bevölkerungsschutzes (NINA, BBK), bis das BBK schriftlich zustimmt; der Betreiber
  hat am 28.12.2026 angefragt (Abschnitt 10). Hochwasser bleibt draußen (Abschnitt 3.6).
- **Offen:** Die Antworten in den Tests sind selbst gebaut; echte Muster holt `make samples` (`docs/DECISIONS.md`).

---

## 4. Datenmodell

| Tabelle         | Zweck                                | Wichtige Felder                                                                      |
|-----------------|--------------------------------------|--------------------------------------------------------------------------------------|
| `live_snapshot` | letzter gültiger Stand je Quelle     | `source` (eindeutig), `fetched_at`, `source_time`, `payload` (JSON)                  |
| `live_metric`   | Zeitreihe für Vergleiche             | `metric`, `measured_at`, `value`; eindeutig je `metric` und `measured_at`            |
| `event`         | „Gerade passiert“                    | `type`, `occurred_at`, `dedupe_key` (eindeutig), `data` (JSON)                       |
| `fetch_log`     | Betrieb und Statusseite              | `source`, `started_at`, `status`, `duration_ms`, `error`                             |

- Aufbewahrung: `event` 90 Tage, `fetch_log` 30 Tage, `live_metric` 13 Monate. Der Cron räumt auf.
- Zeiten in UTC speichern, in `Europe/Berlin` anzeigen.
- Keine personenbezogenen Daten, keine Suchanfragen, keine gemerkten Adressen. Einzige Ausnahme: eine Meldung über
  „Fehler gefunden?“ (`POST /api/report`). Sie geht als E-Mail an den Betreiber und wird auf dem Server nicht
  gespeichert; Name, E-Mail und Adresse nur, wenn die Person sie selbst einträgt oder einschaltet (`docs/DECISIONS.md`).

### API

| Endpunkt                      | Inhalt                                                                                         |
|-------------------------------|------------------------------------------------------------------------------------------------|
| `GET /api/live`               | Überschrift, vier Werte, Züge, Ladesäulen, Wetter (mit `evening`: Vorhersage je Stunde von 18 bis 24 Uhr), Block `rain` des Radars, Block `warnings` der Wetterwarnungen; je Block `updatedAt`, `stale`, `source` |
| `GET /api/radar`              | Raster des Regenradars: Stufen 0 bis 7 je Zelle (Bytes in Base64), Zeiten, Messung oder Vorhersage, Ecken; `ETag` |
| `GET /api/events`             | die letzten 20 Ereignisse                                                                      |
| `GET /api/plants`             | einzeln darstellbare Anlagen, täglich aktualisiert                                             |
| `GET /api/meta`               | Version, Stand der Stadtdaten, Quellen und Lizenzen; `report`: Versand eingerichtet, Stempel des Formulars |
| `POST /api/report`            | „Fehler gefunden?“ als E-Mail an den Betreiber, nichts gespeichert; `no-store`, Limits je Absender |
| `GET /api/status`             | Alter und letzter Fehler je Quelle; HTTP 503, wenn eine Pflichtquelle veraltet ist             |
| `/api/internal/cron/live`     | sammelt Züge, Solar, Ladesäulen, Wetter, Regenradar und Wetterwarnungen; nur mit `CRON_TOKEN`  |
| `/api/internal/cron/daily`    | holt Anlagen und räumt auf; nur mit `CRON_TOKEN`                                               |

Jede Arbeit des Crons steckt in einem Service, den auch ein Console-Command aufruft (`app:live:collect`, `app:daily`).
Jede Quelle wird für sich abgefragt: Fällt eine aus, laufen die anderen weiter. `/api/live` antwortet mit `ETag` und
`Cache-Control: public, max-age=30`. Der Browser fragt jede Minute und pausiert, wenn der Tab nicht sichtbar ist.
`/api/radar` lädt er nur, wenn der Block `rain` Niederschlag meldet oder ankündigt oder jemand die Ansicht „Himmel“
öffnet. Die Antwort bleibt nach gzip unter 60 kB; sonst liefert sie nur jedes zweite Bild (alle zehn Minuten).

---

## 5. Definitionen

### 5.1 Frisch und veraltet

| Quelle       | Abruf         | Veraltet nach | Dann                                                              |
|--------------|---------------|---------------|-------------------------------------------------------------------|
| Züge         | 5 Minuten     | 15 Minuten    | keine Zugbewegung, Wert „keine aktuellen Daten“                   |
| Solar        | 5 Minuten     | 45 Minuten    | Module neutral, Wert mit Uhrzeit                                  |
| Ladesäulen   | 10 Minuten    | 45 Minuten    | alle Säulen grau                                                  |
| Wetter       | 15 Minuten    | 90 Minuten    | klarer Himmel nach Sonnenstand, Wert „keine aktuellen Daten“      |
| Regenradar   | 5 Minuten     | 20 Minuten    | Regen und Schneefall nach dem Wetter; Karte „Keine aktuellen Radardaten.“ |
| Wetterwarnungen | 5 Minuten  | 15 Minuten    | „Wetterwarnungen gerade nicht abrufbar.“ mit Link zum DWD, nie „keine Warnung“ |

Bei den Zügen zählt zusätzlich `collector.stale` von Singoldtakt. Die Grenzen liegen in der Config. Das Regenradar
ist keine Pflichtquelle: Fehlt es, bleibt `/api/status` bei 200. Die Wetterwarnungen sind Pflichtquelle: Sind sie
veraltet, antwortet `/api/status` mit 503, und der Watchdog meldet es. Die Antwort des DWD nennt keinen eigenen
Stand; als Stand zählt der letzte gelungene Abruf.

### 5.2 Züge

- Ein Zug erscheint, wenn `expected` (sonst `planned`) weniger als 90 Sekunden entfernt ist, steht am Bahnsteig bis
  zur Abfahrtszeit und fährt dann aus dem Bild. Die Zeit am Bahnsteig stammt aus den Daten, die Fahrt davor und
  danach ist Animation.
- **Rechtsverkehr:** Richtung Augsburg (Norden) auf dem östlichen Gleis, Gleis 3. Richtung Süden auf dem westlichen, Gleis 1.
  Maßgeblich ist `platform` aus den Daten, die Richtung nur Rückfall.
- Ausgefallene Züge fahren nicht; am Bahnsteig steht ein Schild „fällt aus“.
- Beschriftung: Zugart und Ziel, keine Betreiberfirma. Lackierung neutral, keine Logos.

### 5.3 Solar

- Alle gezeigten Module leuchten gleich stark: `pvKw` geteilt durch `installedKwp`. Einzelwerte je Dach gibt es nicht.
- Auf Dächern erscheinen nur Anlagen aus `/api/plants`. Zuordnung: nächstes Gebäude zur Koordinate bis 45 Meter;
  findet sich keines, wird die Anlage weggelassen. Lage der Module auf dem Dach ist gezeichnet.
- Große Anlagen: Passt der Rest ab 50 Modulen (20 kW) nicht auf dieses Gebäude, geht er auf die nächsten Dächer bis
  45 Meter um die Koordinate, die mindestens 100 m² taugliche Fläche haben, noch keine Anlage tragen und keine fremde
  Adresse haben. Ein Klick auf ein Dach mit Anlage nennt Name, Leistung und Inbetriebnahme aus `/api/plants`.
- Private Anlagen stecken nur im Gesamtwert. Wer sein Haus gemerkt hat, kann selbst Module setzen (nur `localStorage`).

### 5.4 Ladesäulen

Grün: mindestens ein Punkt frei. Rot: alle belegt. Grau: kein Status oder außer Betrieb. Der Wert unten nennt die
freien von allen Ladepunkten („12 von 47 frei“) und dazu, wie viele belegt, außer Betrieb oder ohne Status sind. Die
Summen zählt Singoldstrom (`totals`, seit 29.12.2026), SingoldLive liest sie nur. Ist der Status dort älter als 30
Minuten, bleibt nur die Zahl der Ladepunkte mit „Status gerade nicht abrufbar“ (`docs/DECISIONS.md`, „Summen der
Ladepunkte“).

### 5.5 Überschrift

Regeln in fester Reihenfolge, die erste zutreffende gewinnt. Die Schwellen liegen in der Config, die Texte im Backend.

| Rang | Regel                                                         | Beispiel                                                    |
|------|---------------------------------------------------------------|-------------------------------------------------------------|
| 1    | amtliche Wetterwarnung gilt gerade, Stufe mindestens „Severe“ | Überschrift des DWD im Wortlaut, dazu „bis Dienstag 04:00 Uhr.“ |
| 2    | nächster Zug in höchstens 20 Minuten fällt aus                | „Der 07:00 nach Augsburg fällt aus.“                        |
| 3    | Zug fährt gerade ein, mindestens 5 Minuten zu spät            | „Der 07:00 nach Augsburg rollt ein. Sechs Minuten zu spät.“ |
| 4    | Schneefall oder starker Regen                                 | „Es schneit in Schwabmünchen.“                              |
| 5    | Niederschlag beginnt laut Radar in höchstens 30 Minuten       | „Regen in etwa 20 Minuten.“, „Schnee in etwa 20 Minuten.“   |
| 6    | Solarstrom deckt rechnerisch den Verbrauch                    | „Die Sonne versorgt gerade die ganze Stadt.“                |
| 7    | alle Ladepunkte mit Status belegt                             | „Alle gemeldeten Ladepunkte sind belegt.“                   |
| 8    | sonst nach Tageszeit                                          | „Der nächste Zug nach Augsburg kommt in 12 Minuten.“        |

Regel 1 greift nur nach einem frischen Abruf und nur für Warnungen, die schon begonnen haben; die Schwelle steht in
der Config (`app.warnings.headline_severity`).

Eine Überschrift bleibt mindestens zwei Minuten stehen, außer ihre Grundlage stimmt nicht mehr.

### 5.6 Ereignisse

Nur bei Zustandswechseln, je Fall einmal (`dedupe_key`): Zug ab 5 Minuten Verspätung oder Ausfall, erster Solarstrom
des Tages, neuer Höchstwert des Tages am Abend, alle Ladepunkte belegt, Schneefall beginnt oder endet, Sonnenauf- und -untergang, amtliche Wetterwarnung beginnt
oder gilt nicht mehr (abgelaufen oder vom DWD zurückgenommen).

### 5.7 Gemessen, geschätzt, gezeichnet

| Einstufung | Was                                                                                                     |
|------------|---------------------------------------------------------------------------------------------------------|
| Gemessen   | Gebäudehöhen, Dachformen und Bodenhöhe je Gebäude (amtlich), Standort und Höhe der Bäume ab 5,5 m (amtlich), Zugzeiten, Status der Ladesäulen, Regenradar bis zum jüngsten Lauf |
| Geschätzt  | Solarleistung, Wetter (Modell); die Vorhersage des Regenradars ist gerechnet; Gelände zwischen den Gebäuden (berechnet); Kronenbreite der Bäume (aus der Höhe) |
| Gezeichnet | Farben, Fenster, Lage der Module, Form und Farbe der Bäume, wenige Bäume im Wald ohne amtliche Messung, Fahrt der Züge außerhalb des Halts, Menschen, Autos, Tropfen, Flocken, Regenschleier und Wolken |

Autos und Menschen im Bild sind Dekoration. Ihre Menge ändert sich nie so, dass sie wie eine Messung wirkt.

**Gelände** (seit 23.12.2026 für alle, `docs/DECISIONS.md`): Maßstab 1:1. Höhenraster (10 m) aus den amtlichen
Bodenhöhen der LoD2-Gebäude (CC BY 4.0, bearbeitet), dazwischen berechnet; an Wiesen, Fluss und Gleisen ungenau. Im
Browser zusätzlich geformt: Gleise höchstens 1 % Steigung, Wasser nie bergauf und quer waagerecht, ebene Zellen (10 cm)
zu Blöcken zusammengefasst (höchstens 20 cm neben dem Raster). Raster im Manifest (`terrain`, Prüfsumme, Lizenz), im
Cache des Service Workers und im Budget des ersten Blicks. Lädt es nicht, bleibt die Stadt flach. DGM1 ist nicht
eingebaut; das Einlesen ist so getrennt, dass es dasselbe Raster schreiben kann (`scripts/city/terrain.py`).

### 5.8 Regenradar

- **Eine Wahrheit:** Solange das Radar frisch ist, entscheidet es, ob und wie stark es in der Stadt fällt: für das
  Bild, den Wert „Himmel“, die Überschrift und die Ereignisse. Sonst gilt Open-Meteo. Die Art (Regen, Schnee) kommt
  immer aus Open-Meteo.
- **Stadt:** Mittel der 3 × 3 Zellen um die Stadtmitte. Niederschlag ab 0,25 mm je Stunde in mindestens zwei Bildern
  nacheinander. Zustand `dry`, `falling` oder `coming`, dazu Beginn, Ende und stärkster Wert. Zeiten auf fünf Minuten
  gerundet, immer „etwa“. Ein Beginn wird nur genannt, wenn er höchstens 60 Minuten entfernt ist.
- **Bild:** Regen und Schnee fallen nur, wo die Zelle etwas zeigt, weich überblendet zwischen Bildern und
  Nachbarzellen. Bis zwei Kilometer außerhalb der Stadt Regenschleier, wo das Radar dort etwas zeigt, weiter außen
  nichts. Wolken über nassen Zellen dunkler. Die Uhr entscheidet über das Bild, notfalls aus der Vorhersage. Die
  Grenzen aus `sky.ts` (Zahl der Tropfen, Bildrate, `prefers-reduced-motion`) gelten weiter.
- **Karte:** in der Ansicht „Himmel“, Norden oben, Schwabmünchen in der Mitte, Augsburg und Landsberg am Lech als
  Punkte, Schieber von minus 30 Minuten bis plus zwei Stunden, Vorhersage als solche beschriftet, Legende in mm je
  Stunde, derselbe Inhalt als Satz.

---

### 5.9 Amtliche Wetterwarnungen

- **Drei Zustände.** „keine“ (frischer Abruf ohne gültige Warnung), „aktiv“ (mindestens eine gültige Warnung),
  „unbekannt“ (Quelle veraltet, nicht erreichbar oder Antwort kaputt). Bei „unbekannt“ steht nirgends „keine Warnung“,
  sondern „Wetterwarnungen gerade nicht abrufbar.“ mit Link zu `dwd.de/warnungen`. Warnungen aus dem letzten Abruf
  bleiben stehen, solange sie nach ihrer eigenen Zeit gelten, mit dem Hinweis auf den letzten Stand.
- **Abgelaufen** ist eine Warnung ab `EXPIRES`, auch wenn die Quelle hängt; der Browser prüft das zusätzlich selbst.
- **Kaputte Antwort.** Fehlt ein Pflichtfeld oder ist eine Zeit nicht lesbar, gilt der ganze Abruf als gescheitert:
  lieber „nicht abrufbar“ als eine Warnung stillschweigend weglassen.
- **Ersetzen.** Die Feldliste des Layers nennt keinen Vorgänger. Eigene Regel: gleiches Ereignis (`EC_II`, sonst
  `EVENT`), früher gesendet, Zeiträume überschneiden sich: Dann zählt nur die jüngere Meldung.
- **Stufe.** `SEVERITY` Minor 1, Moderate 2, Severe 3, Extreme 4, sonst „ohne Stufe“; gezeigt als „Stufe 3 von 4“ und
  als Ziffer im Zeichen, mit eigenen Farben. Reihenfolge: höchste Stufe, dann früherer Beginn.
- **Band.** Unter der Überschrift, am Telefon unter der Kopfleiste: Überschrift des DWD, Stufe, „bis …“ oder „ab …“,
  „und 2 weitere“. Es bewegt sich nicht, blinkt nicht, sperrt seine Fläche für Schilder. „Nur Stadt“ blendet es ab
  „Severe“ nicht aus. Ein Tipp öffnet die Karte mit dem Wortlaut. Im Kiosk steht es ohne Bedienung im Kopf.
- **Kein Warndienst.** Die Karte sagt: „SingoldLive ist kein Warndienst und meldet sich nicht von selbst. Für
  Warnungen aufs Telefon: Warn-App NINA oder WarnWetter. Im Notfall 112.“

---

## 6. Ergebnisse des Prototyps (Prüfgrößen)

Werte aus dem Entwurf vom 22.12.2026, die Einzelbäume vom 27.12.2026 (`var/trees-report.md`). Sie prüfen die
Datenaufbereitung und sind keine Anzeigewerte.

| Größe                                         | Wert                                        |
|-----------------------------------------------|---------------------------------------------|
| LoD2-Gebäude in allen sechs Kacheln           | 11 638                                      |
| davon im Ausschnitt                           | 9 426                                       |
| Gebäude nur aus OpenStreetMap                 | 135                                         |
| Gebäude mit Adresse                           | 4 366                                       |
| Straßennamen                                  | 239                                         |
| Ladestandorte                                 | 17                                          |
| Bäume ohne amtliche Einzelbäume (gemessen und ergänzt) | 23 323                             |
| Amtliche Einzelbäume im Ausschnitt (Los 126027, Aktualität 2026) | 26 238, Höhe 5,5 bis 38,6 m |
| davon übernommen (7 im Grundriss eines Gebäudes) | 26 231                                   |
| Einzelbäume aus OSM: übernommen, durch amtliche ersetzt | 6, 18                              |
| Gezeichnete Bäume (Wald und Gebüsch ohne amtlichen Baum) | 6                                  |
| Höhe St. Michael                              | 68,8 m                                      |
| Höhe Wasserturm                               | 42,3 m                                      |
| Nullpunkt                                     | 48,1785 N, 10,7625 E (x = Ost, z = Süd)     |
| Ausschnitt in Metern                          | x −2560 bis 1000, z −2378 bis 2043          |
| Datenmenge als JSON                           | 3,8 MB, 1,2 MB mit gzip (davon Gebäude 0,93) |

Erkenntnisse, die der Umbau behalten muss:

- Kacheln von 400 m mit zusammengefasster Geometrie, sonst zu viele Zeichenaufrufe.
- Fenster und Bäume je nach Entfernung ein- und ausblenden, Bäume als `InstancedMesh`.
- Die Schattenkamera folgt dem Blickpunkt.
- Wände und Dächer brauchen einheitliche Umlaufrichtung, sonst werden Dächer schwarz.
- Geschätzte Dächer lagen bei einzelnen Häusern um 90 Grad falsch. Deshalb LoD2, Schätzung nur für die 135 übrigen.
- **Noch nie geprüft:** Geschwindigkeit auf echten Telefonen. Alle Tests liefen mit Software-Rendering.

---

## 7. Seiten

| Pfad            | Inhalt                                                                                       |
|-----------------|----------------------------------------------------------------------------------------------|
| `/`             | die Stadt im Vollbild mit Überschrift, vier Werten, Suche                                    |
| `/methodik`     | „Was ist echt?“ nach 5.7, Regeln der Überschrift, Quellen, Lizenzen                          |
| `/status`       | Alter und Zustand jeder Quelle                                                               |
| `/impressum`    | wie bei den Schwesterseiten                                                                  |
| `/datenschutz`  | wie bei den Schwesterseiten, ergänzt um `localStorage` für „Mein Haus“                       |
| `/kiosk`        | Rundflug für Bildschirme ohne Bedienung; in keinem Menü, nicht in der Sitemap, `noindex`     |

### Oberfläche

- Oben links Überschrift und Suche, unten vier Werte, darunter eine schmale Quellenzeile, rechts „Nur Stadt“ und „Vollbild“.
  Die Umschalter für Tageszeit und Winter im Entwurf sind Vorführhilfen und bleiben nur in der Entwicklung.
- Auf dem Telefon sind die vier Werte ohne Wischen sichtbar (zwei mal zwei). Im Entwurf ist der vierte abgeschnitten.
- Bedienung: ziehen, zoomen, drehen mit Maus, Finger und Tastatur. Klick auf ein Haus zeigt Adresse und Höhe, sonst nichts.
- Farben und Schrift wie bei den Schwesterseiten: Dunkelblau `#1B2A5E`, Hellgrün `#ABC950`, Rot `#C93A32`,
  Prompt für Überschriften, Nunito Sans für Text, beide selbst gehostet.

### Ohne 3D und barrierefrei

- Die vier Werte, die nächsten Züge und die Ladesäulen stehen immer auch als Text im HTML.
- Ohne WebGL erscheint ein Standbild der Stadt mit derselben Oberfläche.
- `prefers-reduced-motion`: keine Kamerafahrten, Züge springen statt zu fahren, kein Schneetreiben.
- Neue Überschriften höchstens als `aria-live="polite"`, Farben nie als einziges Merkmal.

### Leistungsbudget

| Größe                                   | Ziel                                                                  |
|-----------------------------------------|-----------------------------------------------------------------------|
| LCP (Lighthouse, mobil)                 | höchstens 2,5 s, getragen von der Überschrift im ausgelieferten HTML  |
| Erster Aufruf, bevor die Stadt lädt     | höchstens 350 kB                                                      |
| Alles zusammen beim ersten Blick        | höchstens 1,4 MB                                                      |
| Bildrate                                | mindestens 30 Bilder pro Sekunde auf einem drei Jahre alten Telefon   |
| Ruhe                                    | kein Zeichnen im unsichtbaren Tab, ohne Bewegung nur bei Bedarf       |

Drei Qualitätsstufen (Schatten, Fenster, Bäume, Pixeldichte), automatisch nach gemessener Bildrate, von Hand umschaltbar.

---

## 8. Phasen

### Phase 0: Gerüst
- [x] `main` als Hauptbranch anlegen und auf GitHub als Standard setzen; `daten-lod2` bleibt reiner Datenbranch
- [x] Gerüst aus Singoldtakt übernehmen (Symfony, Docker Compose, Makefile, Mago, PHPUnit, Vite, Hooks, commitlint,
      CI-, Deploy- und Watchdog-Workflow), alles Fachliche entfernen
- [x] `CLAUDE.md` nach dem Vorbild der Schwestern mit den Scopes und Regeln dieses Projekts
- [x] `docs/DECISIONS.md`, `docs/DEPLOYMENT.md`, `docs/DESIGN.md` anlegen
- [x] `make check` läuft grün auf dem leeren Gerüst
- [x] Domain, Datenbank, FTP-Zugang und GitHub-Secrets einrichten
- [x] Platzhalterseite mit Impressum und Datenschutz, Deploy-Workflow für die Action
- [x] Erster Deploy aus der Action (am 22.12.2026 mit `lftp mirror`, nach zwei abgebrochenen Läufen mit der
      FTP-Deploy-Action, siehe `docs/DECISIONS.md`)
- **Meilenstein:** `singoldlive.de` zeigt die Platzhalterseite, die CI ist grün.

### Phase 1: Leistung auf echten Geräten (Abbruchkriterium)
- [x] Entwurf auf mindestens einem iPhone, einem Android-Telefon, einem iPad und einem älteren Laptop öffnen
      (abweichend: Mac mini, iPhone 17 Pro, iPad mini 6; Android und älterer Laptop folgen mit der Engine)
- [x] Bildrate, Ladezeit und Speicher notieren, in `docs/DECISIONS.md` festhalten
- [x] Entscheiden: ganze Stadt, kleinerer Startausschnitt auf Telefonen oder weniger Details
- **Meilenstein:** Es ist belegt, welche Qualitätsstufe welches Gerät schafft. Erst danach wird die Engine gebaut.

### Phase 2: Stadtdaten
- [x] `starter/lies.py`, `lod2.py`, `baue.py` nach `scripts/city/` überführen: Pfade als Argumente, feste Zufallszahlen,
      englische Bezeichner, Typen, pytest
- [x] Ausgabe als quantisierte Binärkacheln (400 m) mit `manifest.json` (Version, Prüfsummen, Grenzen, Lizenzen);
      Gebäude (CC BY 4.0) und OSM (ODbL) getrennt (Format in `scripts/city/FORMAT.md`)
- [x] Adressverzeichnis als eigene Datei, die erst bei der Suche lädt (zwei Dateien, je Lizenz eine)
- [x] Anlagen und Ladesäulen nicht mehr einbacken, sie kommen aus der API
- [x] Prüfgrößen aus Abschnitt 6 als Test
- [x] Workflow `build-city.yml`, von Hand gestartet, liest `daten-lod2` und öffnet einen Pull Request mit den Kacheln
      (geschrieben und mit actionlint geprüft; der erste Lauf auf GitHub steht aus, siehe `docs/DECISIONS.md`)
- **Meilenstein:** Zwei Läufe liefern bytegleiche Dateien, alle Prüfgrößen stimmen, die Kacheln des Startblicks
  bleiben unter 700 kB (gzip).

### Phase 3: 3D-Engine
- [x] Engine aus `starter/stadt.js` in Module zerlegen: Kacheln, Geometrie, Kamera, Licht, Auswahl, Qualität
      (Solarmodule, Züge, Wolken und Schnee folgen mit Phase 5)
- [x] Kacheln nach Entfernung nachladen und wieder freigeben, Dekodierung im Web Worker
- [x] Kamera mit Grenzen, Flug zu Zielen, Tastatur, Touch
- [x] Sonnenstand und Tageslicht aus Datum und Uhrzeit, nachts beleuchtete Fenster
- [x] Qualitätsstufen und `prefers-reduced-motion`
- [x] Standbild und Oberfläche ohne WebGL, Verhalten bei verlorenem WebGL-Kontext
- [x] Unit-Tests der reinen Module, Playwright mit Screenshots (Start, Bahnhof, Nacht, Telefon)
- **Meilenstein:** Die Stadt läuft in der App ohne Live-Daten im Leistungsbudget auf den Geräten aus Phase 1.

### Phase 4: Live-Backend
- [x] Entities und Migrationen für `live_snapshot`, `live_metric`, `event`, `fetch_log`
- [x] Clients für Singoldtakt, Singoldstrom und Open-Meteo mit Timeout, Prüfung der Antwort und User-Agent mit Kontakt
- [x] Alle HTTP-Aufrufe in Tests gemockt; Fixtures von Singoldtakt aus echten, gekürzten Antworten; `make samples`
      speichert echte, gekürzte Antworten aller Quellen
- [x] Fixtures von Singoldstrom und Open-Meteo aus echten Antworten (`make samples` vom 22.12.2026, siehe
      `docs/DECISIONS.md`)
- [x] `LiveCollector` mit Command und Endpunkt, Abrufabstand je Quelle nach 5.1, Sperre gegen parallele Läufe
- [x] `HeadlineSelector` nach 5.5 und `EventDetector` nach 5.6 als reine Klassen
- [x] Öffentliche Endpunkte aus Abschnitt 4
- [x] Cronjobs im KAS
- **Meilenstein:** 24 Stunden Betrieb ohne Lücke in `fetch_log`; Stichprobe von zehn Zügen gegen `singoldtakt.de`.
  (Stichprobe vom Betreiber bestätigt, 28.12.2026; offen: 24 Stunden ohne Lücke, siehe `docs/DECISIONS.md`)

### Phase 5: Die Stadt lebt
- [x] Züge nach 5.2 auf dem richtigen Gleis, mit Verspätung am Zug
- [x] Ladesäulen mit Farbe und Zeichen nach 5.4
- [x] Solaranlagen aus `/api/plants` auf die Dächer, Leuchten nach 5.3
- [x] Himmel: Wolken, Regen, Schnee, Nebel, Windrichtung; Schneedecke nach `snow_depth`
- [x] Verhalten bei veralteten Daten nach 5.1, für jede Quelle getestet
- **Meilenstein:** Am Bahnhof stehen, die Seite öffnen: Der Zug kommt im Bild auf dem richtigen Gleis und zur gemeldeten Zeit. (vom Betreiber bestätigt, 23.12.2026)

### Phase 6: Oberfläche
- [x] Überschrift und vier Werte, serverseitig im ersten HTML
- [x] Ansichten für Bahnhof, Dächer, Ladesäulen und Himmel mit Erklärung und Quelle
- [x] Adresssuche (Tippfehler, „str.“ und „straße“), „Mein Haus“ mit Dach- und Solareinstellung in `localStorage`
- [x] „Gerade passiert“ (seit 30.12.2026 auch als Karte über der Stadt: Tipp auf die Überschrift, `docs/DECISIONS.md`)
- [x] „Nur Stadt“, Vollbild, Telefonansicht mit vier sichtbaren Werten
- **Meilenstein:** Drei Leute aus Schwabmünchen finden ohne Hilfe ihr Haus und den nächsten Zug. (vom Betreiber bestätigt, 28.12.2026: Nachbarn haben es ausprobiert)

### Phase 7: Weitere Seiten, Zugänglichkeit, Recht
- [x] `/methodik`, `/status`, Footer mit allen Quellen und Hinweis „kein Angebot der Bahn, der BRB oder der Stadt“
- [ ] Vollständige Bedienung mit Tastatur, Prüfung mit Screenreader und axe
      (axe und Tastatur in Playwright, auch für die 3D-Stadt; offen: Prüfung mit echtem Screenreader, siehe `docs/DECISIONS.md`)
- [x] Lighthouse-Budget in der CI
- [x] Vorschaubild für geteilte Links, `robots.txt`, `sitemap.xml`
- [ ] Offene Lizenzfragen aus Abschnitt 10 geklärt (geklärt am 30.12.2026: Die Seite bleibt nicht kommerziell, Open-Meteo
      bleibt beim kostenlosen Zugang, der Wortlaut der Quellenangaben für LoD2 und ODbL steht fest; offen: Antwort der DB,
      siehe `docs/DECISIONS.md`)
- **Meilenstein:** Öffentlicher Start.

### Phase 8: Betrieb
- [x] Watchdog-Workflow fragt `/api/status` ab, Warnmail bei veralteten Daten (GitHub meldet den fehlgeschlagenen
      Lauf per Mail; aktiv seit 22.12.2026)
- [x] PWA mit Offline-Stadt: Kacheln im Cache, Live-Werte dann klar als alt gekennzeichnet
- [x] Datenbank-Backup wie bei den Schwesterprojekten (all-inkl sichert die Datenbank, kein eigenes Backup; siehe
      `docs/DECISIONS.md`)
- [x] Jährliche Aktualisierung von OSM und LoD2 dokumentieren (`docs/CITY-DATA.md`)

### Phase 8a: Wege durch die Stadt (Auftrag vom 23.12.2026)
- [x] Wegenetz aus OSM in `scripts/city/paths.py`, im Manifest und in `FORMAT.md`; Prüfgrößen (10 589 Knoten zu Fuß,
      4 398 Kreuzungen und Enden, 277 km, größter Teil 98 %, 1 679 private Wege) in pytest auf 3 %
- [x] A* im Browser (`frontend/src/engine/route/`): zu Fuß 4,8 km/h, Rad 15 km/h, Treppen langsamer, 30 s am
      Bahnübergang, beleuchtete und befestigte Wege leicht bevorzugt (höchstens 15 % länger), private Zufahrt nie als
      Abkürzung, Rad nie über Treppen, Einbahn fürs Rad; Prüfroute Bahnhof–(−900, 900) 2 055 m
- [x] „Zum Bahnhof“: Bahnsteig als Ziel (Gleis 3 Richtung Augsburg, Gleis 1 Richtung Süden), nächster erreichbarer Zug
      mit 3 Minuten Puffer nach Plan, Verspätung nur daneben, ausgefallene Züge übersprungen, bei alten Daten nur Weg und Dauer
- [x] Oberfläche (abgelöst durch die Hauskarte, docs/DESIGN.md): „Von hier“, „Hierher“, „Zum Bahnhof“ in der Karte eines Hauses, „Mein Haus“ als Vorschlag für den
      Start, Orte aus `places-osm.json` in der Suche, zu Fuß und Rad, Wegbeschreibung als Liste; keine eigene Tafel
- [x] Engine: helles Band über den Wegen (auf dem Gelände), in Unterführungen gestrichelt, Schilder an Start und Ziel,
      Kamera zeigt die ganze Route, kleine Figur läuft einmal (nicht bei `prefers-reduced-motion`)
- [x] Playwright: Haus wählen, „Zum Bahnhof“, Bildschirmfoto Desktop und Telefon, keine Adresse im Netzwerkprotokoll
- [x] Fünf Routen aus Ortskenntnis prüfen (Betreiber; mehrere Routen ausprobiert, bestätigt am 28.12.2026)

### Phase 8b: Gelände für alle (Auftrag vom 23.12.2026)
- [x] Gelände als Normalfall in der ausgelieferten Seite; Schalter, Ausschnitt, Statuszeile und URL-Parameter des
      Versuchs entfernt, intern abschaltbar (`VITE_TERRAIN=0`)
- [x] Eine Bodenhöhe für Hauptthread und Worker (`engine/groundModel.ts`): Züge samt Schildern, Bahnsteige, Ladesäulen,
      Ortsschilder, „Mein Haus“, Route, Solarmodule
- [x] Kamera relativ zum Boden (Blickziele, Startansicht, `houseView`, `clampView`, `targetCorrection`), nie unter dem Boden
- [x] Schatten, Grundplatte, Regen, Schnee und Schleier relativ zum Boden am Blickpunkt; Grundplatte als grobes Netz
      knapp unter dem Gelände, ohne Kante zu noch nicht geladenen Kacheln
- [x] Gleise geglättet (höchstens 1 %), Bahnsteige und Züge darauf, Gelände angeschlossen
- [x] Wasser nie bergauf, quer waagerecht (Wasserläufe in `osm/water.bin`)
- [x] Höhenraster im Manifest mit Prüfsumme und Lizenz, im Service Worker und im Budget; ohne Raster flach
- [x] Ebene Zellen nicht zerschneiden: +14,1 % gezeichnete Dreiecke (Ziel höchstens 15 %)
- [x] Standbild neu, Vorschaubild geprüft (enthält keine Stadt), Startkacheln geprüft
- [x] `/methodik`, Plan und Entscheidungen
- **Meilenstein:** Das Gelände ist für alle sichtbar; Tests zeigen, dass nichts unter dem Boden liegt.

### Phase 8c: Schilder und Überblick (Auftrag `data/raw/schilder/AUFTRAG.md`, 26.12.2026)
- [x] Eine Rechnung für alle Schilder (`engine/signLayout.ts`): Rang, 6 px Luft, kein Schild unter einer Tafel,
      kleines Zeichen vor dem Weichen, kein Flackern, lange Namen gekürzt, Fokus bleibt
- [x] Tafeln als gemessene Rechtecke (`data-block`), neu bei Größe, Karte auf oder zu; nicht bei „Nur Stadt“
- [x] „Ladesäulen“: Überblick über alle Standorte in der Stadt, Gruppen, Liste, „Außerhalb der Karte“, „Lage ungefähr“
- [x] „Dächer“: Überblick über alle einzeln ausgewiesenen Dachanlagen mit installierter Leistung, ohne Namen
- [x] Feste Blicke `PLACES.charging` und `PLACES.roofs` entfernt; „Bahnhof“ und „Himmel“ unverändert
- [x] Playwright: keine Überdeckung in sechs Zuständen und vier Fenstergrößen, kein Flackern beim Drehen, Tastatur, axe
- [x] `/methodik`, Design, Plan und Entscheidungen
- [x] Mögliche doppelte Einträge bei den Ladesäulen in Singoldstrom geklärt (29.12.2026): keine Dopplung belegt, ein
      Fall nicht entscheidbar, nichts wird zusammengeführt (`docs/DECISIONS.md`, „Schilder und Überblick“)
- [x] Summen der Ladepunkte aus `totals` von Singoldstrom lesen statt selbst zählen, Status nur bis 30 Minuten nach
      dem letzten Abruf dort (29.12.2026, `docs/DECISIONS.md`, „Summen der Ladepunkte“)

### Phase 9: Später
- [x] Kioskmodus unter `/kiosk` für Bildschirme: langsamer Rundflug, keine Bedienung (28.12.2026): Schleife von 280 s
      einmal um die Stadt, dabei näher zum Bahnhof und zur Stadtmitte (`engine/tour.ts`); Überschrift, Uhrzeit, vier
      Werte und Quellenzeile in einer Schrift, die mit dem Bildschirm wächst; kein Knopf, kein Link, Stadt `inert`;
      Bildschirm bleibt an, Neuladen einmal nachts (`lib/kiosk.ts`); `/methodik#kiosk`, `/datenschutz`,
      `e2e/kiosk.spec.ts`
- [x] Kioskmodus auf einem echten Bildschirm ansehen: Schriftgröße aus der Ferne, Last und Wärme im Dauerbetrieb,
      bleibt der Bildschirm an (Betreiber, `docs/DECISIONS.md`; vom Betreiber bestätigt, 29.12.2026: läuft auf einem
      27-Zoll-Monitor)
- [x] Regenradar des Deutschen Wetterdienstes über der Stadt (Abschnitte 3.7 und 5.8)
- [x] Amtliche Wetterwarnungen des Deutschen Wetterdienstes (Auftrag `data/raw/warnungen/AUFTRAG.md`, 28.12.2026):
      Abruf alle fünf Minuten für die Warnzelle der Stadt (Abschnitt 3.9), Block `warnings` in `/api/live`, Band, Karte,
      Zeile in „Himmel“, Textfassung und erstes HTML, Regel 1 der Überschrift, Einträge in „Gerade passiert“, Kiosk
      (Abschnitt 5.9), `/methodik#warnungen`, `/ueber#quellen`, `e2e/warnings.spec.ts`
- [x] Wetterwarnungen: echte Muster holen (`make samples`, 29.12.2026), Tests gegen sie ergänzen, selbst gebaute
      Antworten ersetzen, wo die echten den Fall enthalten (`tests/Fixtures/sources/README.md`); dasselbe für das
      Regenradar
- [ ] Wetterwarnungen: Bedeutung der Felder an der CAP-Beschreibung des DWD belegen (Betreiber, `docs/DECISIONS.md`)
- [x] Wetterwarnungen: Abruf vom Server bei all-inkl nach dem Deploy nachsehen (`/api/status`, `docs/DECISIONS.md`;
      vom Betreiber bestätigt, 29.12.2026: `stale: false`, `lastAttempt.status: ok`)
- [ ] Warnungen des Bevölkerungsschutzes (NINA): erst bauen, wenn das BBK schriftlich zustimmt; Anfrage des
      Betreibers per Mail vom 28.12.2026, Antwort steht aus (Abschnitt 10). Hochwasser bleibt draußen (Abschnitt 3.6)
- [x] Bushaltestellen in der Stadt (Auftrag `data/raw/avv/AUFTRAG.md`, 24.12.2026): Schild je Haltestelle aus
      OpenStreetMap, Linien aus dem Fahrplan des AVV (Abschnitt 3.8), Karte mit Rufbus AktiVVo, Haltestellen in der Suche
- [x] Linien und Rufbus aus Ortskenntnis prüfen (Betreiber, Prüfbericht `var/stops-report.md` aus `make city`; bestätigt am 24.12.2026)
- [x] Was hat gerade offen? (Auftrag `data/raw/offen/AUFTRAG.md`, 24.12.2026): Läden, Lokale, Praxen und Orte des
      Alltags aus OpenStreetMap (`pois-osm.json`), eigener Parser für Öffnungszeiten mit Feiertagen in Bayern, Filter
      „Orte“ mit fünf Gruppen, Liste, Karte des Orts und Suche; ohne Filter kein neues Schild
- [ ] Defibrillatoren vor Ort bestätigen und den Schalter einschalten (Betreiber, `frontend/src/places/config.ts`)
- [ ] Notdienstsuche der Apotheken: Adresse und Nummer auf der offiziellen Seite prüfen und eintragen (Betreiber)
- [ ] Busse in Bewegung und Abfahrtszeiten, wenn der AVV Echtzeitdaten mit passender Lizenz anbietet; reine
      Fahrplanfahrten wären als solche zu kennzeichnen
- [x] Autos als Dekoration (Auftrag vom 25.12.2026): Straßennetz aus OpenStreetMap (`osm/roads.bin`,
      `scripts/city/roads.py`) mit Einbahnstraßen, Tempo aus `maxspeed` (30er-Zonen), Schritttempo in
      verkehrsberuhigten Bereichen und zeitweisem Tempo 30; feste Tageskurve mit Berufsverkehr morgens und abends;
      Licht bei Dunkelheit; `/methodik`, Prüfgrößen (927 Kanten, 90,2 km, davon 34,4 km Tempo 30 und 5,7 km
      verkehrsberuhigt)
- [x] Menschen als Dekoration (Auftrag vom 28.12.2026): gehen auf den öffentlichen Fußwegen aus `osm/paths.bin`
      (`engine/people.ts`, `webgl/People.ts`), feste Tageskurve ohne Messwert, nur aus der Nähe (bis 400 m), Wegenetz
      lädt beim ersten nahen Blick; `/methodik`, `/datenschutz`, `e2e/people.spec.ts`
- [ ] Verkehr auf der B17, falls eine frei nutzbare Quelle gefunden wird
- [x] „Fehler gefunden?“ mit Formular (Auftrag `data/raw/fehler/AUFTRAG.md`, 25.12.2026): Menüpunkt und „Stimmt etwas
      nicht?“ in den Karten, natives `<dialog>`, Bild der Stadt aus der Zeichenfläche, `POST /api/report` als E-Mail ohne
      Speicherung, Bild neu als JPEG ohne Metadaten, Falle, Stempel, Herkunft, Limits; `/datenschutz`
- [x] Seite „Über das Projekt“ (`/ueber`) und kleines Menü (Auftrag `data/raw/ueber/AUFTRAG.md`, 26.12.2026): alle
      Quellen einmal unter `/ueber#quellen`, Menü mit vier Einträgen und einer kleinen Zeile (248 × 268 px), Hinweis
      zum Merken am Stern der Hauskarte, `docs/DECISIONS.md`
- [x] Echte Bäume (Auftrag `data/raw/baeume/AUFTRAG.md`, 27.12.2026): Einzelbäume der Bayerischen
      Vermessungsverwaltung (CC BY 4.0) als eigene Kacheln `trees/`, Höhe im Bild gleich gemessener Höhe, Krone aus der
      Höhe geschätzt und neben Häusern schmaler, drei Kronenformen ohne Baumart; gezeichnet nur noch im Wald ohne
      amtlichen Baum; Prüfbericht `var/trees-report.md`, Zuschnitt `make trees-crop`, `/methodik`, `/ueber#quellen`
- [x] „Wann habe ich Sonne?“ (Auftrag `data/raw/sonne/AUFTRAG.md`, 28.12.2026): Stelle in der Stadt antippen (Boden,
      Wand, Dach), ein Satz, Balken über den Tag, Heute, 21. Juni, 21. Dezember, Tag wählen; Regler stellt Licht und
      Schatten der Stadt als Vorschau; Rechnung im eigenen Worker aus Gebäuden, Gelände und amtlichen Bäumen
      (`engine/shade/`), drei Zustände; `/methodik#sonne`, `/datenschutz`, `e2e/sun.spec.ts`, `e2e/sun-picture.spec.ts`
- [ ] „Wann habe ich Sonne?“ an drei Stellen an einem sonnigen Tag nachprüfen (Betreiber, Zeiten in `docs/DECISIONS.md`)
- [x] Zugeschnittene Einzelbäume `baeume/schwabmuenchen-baeume.gpkg` auf `daten-lod2` legen (Betreiber, `docs/CITY-DATA.md`; liegt dort seit 27.12.2026, Commit `22e2ea5`)
- [x] „Fehler gefunden?“ einrichten: Postfach, drei Zeilen in `.env.local`, Probemeldung (Betreiber, `docs/DEPLOYMENT.md`; läuft, bestätigt am 28.12.2026)
- [x] Löschfrist der Meldungen festlegen (Betreiber, 29.12.2026: nach Erledigung, spätestens nach sechs Monaten;
      steht auf `/datenschutz`)

---

## 9. Regeln

- Sprache in UI und Doku Deutsch; Code, Bezeichner und Commits Englisch.
- Conventional Commits, eine logische Änderung je Commit, keine `Co-Authored-By`-Zeile, kein „Generated with Claude Code“.
- `make precommit` vor jedem Commit, `make check` vor jedem Push. Abdeckung ≥ 80 % in Backend und Frontend. Kein `any`.
- Externe HTTP-Aufrufe in Tests immer mocken.
- Keine Daten erfinden. Was nur gezeichnet ist, steht auf `/methodik`; fehlt ein Wert, steht dort „keine aktuellen Daten“.
- Solaranlagen einzeln nur aus `/api/plants`, nie private.
- Kein Cookie, kein Tracking, keine Drittanbieter-Skripte, keine extern geladenen Fonts, kein CDN für three.js.
- Keine Logos von Bahn, BRB, Stadt oder Geschäften, auch nicht an Gebäuden. Kein Stadtwappen.
- Interne Endpunkte nur mit Token, Vergleich mit `hash_equals`.
- Zugangsdaten nur in `.env.local` und in den Secrets von GitHub.
- Vor Unumkehrbarem fragen: Repository veröffentlichen, auf `main` pushen, deployen, Daten löschen.

---

## 10. Offene Punkte

| Frage                                                                                              | Wer      | Blockiert     |
|----------------------------------------------------------------------------------------------------|----------|---------------|
| Läuft die ganze Stadt auf normalen Telefonen flüssig?                                              | Thorsten | Phase 3       |
| Dürfen OpenBoards-Daten auf einer zweiten Seite erscheinen? Mail an die DB vom 22.12.2026 läuft; diese Nutzung dort ergänzen. | DB | Phase 7 |
| Welchen kürzesten Cron-Abstand erlaubt der Tarif im KAS?                                           | Thorsten | Phase 4       |
| Genauer Wortlaut der Quellenangaben für LoD2 und die ODbL-Kartendateien: geklärt am 30.12.2026 (`docs/DECISIONS.md`, „Wortlaut der Quellenangaben“) | Thorsten | nichts mehr |
| Landesamt für Umwelt um Zustimmung für den Singold-Pegel bitten?                                   | Thorsten | nichts        |
| Stimmt das BBK schriftlich zu, dass die Seite Warnungen aus NINA zeigt? Mail des Betreibers vom 28.12.2026 läuft. | BBK | NINA (Phase 9) |
| Gehört „bearbeitet“ zum Quellenvermerk der Wetterwarnungen? An den Vorlagen des DWD prüfen, einheitlich mit dem Radar. | Thorsten | nichts |
