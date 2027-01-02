# Entscheidungen

Abweichungen vom Plan (`docs/PLAN.md`) und Wahl zwischen Alternativen, jeweils mit Begründung. Offene Punkte für den
Betreiber stehen gesammelt am Anfang.

## Offen für Thorsten

Punkte, die ohne den Betreiber nicht zu erledigen sind. Die Haken in `docs/PLAN.md` fehlen genau dort.

| Punkt                                                                                                   | Phase |
|---------------------------------------------------------------------------------------------------------|-------|
| Meilenstein Phase 4: 24 Stunden Betrieb ohne Lücke in `fetch_log` (seit 22.12.2026) nachsehen. Die Stichprobe von zehn Zügen gegen `singoldtakt.de` ist bestätigt (28.12.2026) | 4     |
| PWA auf einem echten Android-Telefon: installieren, Flugmodus, App öffnen; Stadt und „Keine neuen Daten“ müssen erscheinen. Auf iOS klappt es (Betreiber, 29.12.2026) | 8     |
| Wortlaut der Quellenangaben wie bei Singoldstrom (`MetaController::SOURCES`)                              | 4, 7  |
| Nachmessen mit der Engine: Android-Telefon, älterer Laptop, iPad mini 6 mit Pixeldichte 1,5               | 1, 3  |
| Prüfung mit echtem Screenreader (VoiceOver, TalkBack): Textfassung, Tafeln und Tastaturbedienung der 3D-Stadt | 7     |
| Lizenzfragen aus Plan Abschnitt 10: Antwort der DB zu OpenBoards auf einer zweiten Seite (der Wortlaut der Quellenangaben für LoD2 und ODbL ist seit 30.12.2026 geklärt, siehe unten) | 7     |
| Akku und Wärme auf echten Telefonen bei Regen oder Schneefall (dann wird durchgehend gezeichnet, siehe unten)  | 5     |
| Links von `singoldstrom.de` und `singoldtakt.de` auf diese Seite setzen (dort, in den eigenen Repositories; Entscheidung vom 30.12.2026, siehe unten) | 6     |
| Wetterwarnungen: CAP-Beschreibung und Vorlagen des DWD für den Quellenvermerk lesen („bearbeitet“?, Namen der Stufen, `URGENCY`, Vorabinformation) | 9     |
| NINA: schriftliche Zustimmung des BBK steht aus (Mail des Betreibers vom 28.12.2026); vorher wird nichts gebaut | 9     |
| Freiflächenanlagen: Singoldstrom müsste sie in `/api/plants` einzeln ausweisen (heute nur `pv-roof`), am besten mit Umriss | 5     |
| „Fehler gefunden?“ läuft (bestätigt am 28.12.2026). Noch nachsehen: `upload_max_filesize` und `post_max_size` bei all-inkl (`docs/DEPLOYMENT.md`) | 9     |
| Überschrift öffnet „Gerade passiert“: Am Telefon zeigt nichts, dass sie tippbar ist. Kleiner Pfeil dazu? (siehe „Karte ‚Gerade passiert‘“) | 6     |
| Telefon: Im ersten Blick steht kein Schild ganz im Bild („Bahnhof“ ist links angeschnitten). Soll der erste Blick eines zeigen? (siehe „Fixtures des Frontends aus den echten Antworten“) | 6     |

## Vorlage: Singoldtakt aus `vorlage/` (Phase 0)

Übernommen wurde der Stand von Singoldtakt, wie er am 22.12.2026 unter `vorlage/` lag (nur gelesen, nicht versioniert).
Spätere Verbesserungen dort (Hooks, CI, Deploy) sind nicht automatisch hier und müssen bei Bedarf nachgezogen werden.

## Gerüst: Fachliches entfernt, Querschnitt behalten (Phase 0)

Behalten: Kernel (UTC, kürzeste Fließkommazahlen in JSON, Cache-Verzeichnis je Build), Token-Firewall für
`/api/internal/*`, Migrations-Endpoint für den Deploy, `DevNoCacheListener`, `FontPreloads`, Twig-Hülle, Hooks, CI,
Deploy, Watchdog, Makefile, Docker Compose, Mago, PHPUnit, Vitest, Playwright und Lighthouse.
Entfernt: Fahrplan, Archiv, Statistik, Anschlüsse, Rückblick, Sitemap und der Import-Workflow.

Vorerst weggelassen, weil die Platzhalterseite sie nicht braucht: Theme-Umschalter (die Stadt hat ein eigenes Licht
nach Tageszeit), Service Worker und Web-App-Manifest (Phase 8, PWA), Vorschaubild (Phase 7), Sitemap (Phase 7).
`frontend/package-lock.json` stammt aus Singoldtakt und ist für den neuen Paketnamen neu geschrieben.

Die Watchdog-Action prüft statt `/api/meta` den Endpunkt `/api/status`, der laut Plan mit HTTP 503 antwortet, sobald
eine Pflichtquelle veraltet ist. Sie bleibt aus, bis die Repository-Variable `WATCHDOG` auf `on` steht.

## Zwei Tokens wie bei den Schwestern (Phase 0)

`CRON_TOKEN` steht als Query-Parameter in der Cron-URL und damit in Logs des KAS; `IMPORT_TOKEN` (Bearer-Header)
schützt die Migration. Getrennte Werte begrenzen den Schaden, falls die Cron-URL bekannt wird. Der Dev-Wert von
`APP_SECRET` in `.env.dev` ist neu erzeugt und nicht der von Singoldtakt.

## Impressum und Datenschutz schon in Phase 0

Die Platzhalterseite ist öffentlich und braucht deshalb Impressum (§ 5 DDG) und Datenschutzerklärung, übernommen aus
Singoldtakt. Kontaktadresse seit dem 22.12.2026 `thorsten@singoldlive.de`.
Der Abschnitt zu `localStorage` für „Mein Haus“ kommt mit Phase 6 dazu.

## Prüfen ohne Docker (Sandbox)

In der Arbeitsumgebung von Claude gibt es weder Docker noch MariaDB. Die Checks laufen dort mit `LOCAL=1`:

- PHPUnit und `migrations-check` gegen SQLite über `.env.test.local` (nicht versioniert) mit
  `DATABASE_URL=sqlite:///%kernel.project_dir%/var/data_test.db`; `tests/bootstrap.php` lässt das zu.
  Ob die Migrationen auf MariaDB laufen und `doctrine:schema:validate` dort passt, prüft erst die CI.
- Playwright und Lighthouse mit dem Chromium des Systems (`CHROME_PATH=/usr/bin/chromium`).
- Die Hooks laufen mit `LOCAL=1 git commit`.

## Stadtdaten (Phase 2)

**Portierung.** `scripts/city/` (`osm.py`, `lod2.py`, `scene.py`, `tiles.py`, `addresses.py`, `startview.py`,
`build.py`) übernimmt die Geometrie des Entwurfs unverändert: LoD2 ersetzt OSM-Umrisse, die zu mehr als einem Viertel
überdeckt sind, OSM-Adressen wandern an das LoD2-Modell, die übrigen 135 OSM-Gebäude bekommen geschätzte Höhe und
Dachform, Flächen, Wege, Bahnsteige, Zugwege und Bäume nach denselben Regeln. Zufallszahlen kommen aus einem
`random.Random(4)` in derselben Reihenfolge wie im Entwurf. Ein Vergleichslauf gegen die `daten.json` des Entwurfs
(mit dessen Skripten aus `starter/` auf denselben Rohdaten erzeugt) ergab gleiche Werte für alle 9 426 Modelle,
135 Häuser, 563 Flächen, 4 720 Wege, 23 323 Bäume, beide Zugwege, Silos und Schlote. LoD2 wird direkt aus dem Zip gelesen.

Kleine Abweichungen, alle ohne Wirkung auf die heutigen Daten:

- Silos und Schlote außerhalb des Ausschnitts werden übersprungen (mit Warnung), statt mitgeschrieben; heute keine.
- Ist ein Zugweg nicht verbunden, bricht der Lauf nicht mehr ab (Warnung, kurzer Weg).
- In der Rechteckzerlegung werden Zellen sortiert summiert, damit das Ergebnis nicht von der Reihenfolge einer Menge abhängt.
- Die OSM-Kennungen zweier Häuser, die der Entwurf mitschrieb, fehlen; die Engine nutzte sie nicht.
- Ladesäulen und Anlagen sind nicht mehr in den Daten (Ladesäulen werden nur noch als Prüfgröße gezählt).
  Anlagen standen im Entwurf ohnehin in `stadt.js`, nicht in `daten.json`.

**Format.** Eigenes Binärformat mit LEB128-Varints, Zickzack und Deltas, beschrieben in `scripts/city/FORMAT.md`.
Quantisierung auf Dezimeter wie im Entwurf. JSON wäre doppelt so groß, glTF passt nicht zu Flächen, Wegen und
Bäumen, die die Engine erst selbst zu Geometrie macht. Ein Decoder ist eine kurze Schleife über ein `Uint8Array` und
läuft im Web Worker (Phase 3); `decode_tile` in `tiles.py` ist die Referenz. Gebäude, Bäume, Silos und Schlote
gehören zur Kachel ihres Ankerpunkts; Flächen, Bahnsteige und Wege sind am Kachelrand abgeschnitten, damit eine
Kachel allein freigegeben werden kann. Folge für Phase 3: Die Linien, die der Entwurf um Rasenplätze zieht, entstehen
an einem Kachelrand auch dort, wo der Platz geteilt ist (heute selten). Leere Kacheln fehlen; 120 Kacheln haben
OSM-Inhalt, 79 auch LoD2-Gebäude. `dataDate` ist der jüngste Zeitstempel im OSM-Auszug, nicht die Bauzeit, damit zwei
Läufe bytegleich sind; `dataVersion` ist ein Hash über alle Dateien.

**Startblick.** Die Kacheln des Startblicks sind die, die der Sichtkegel der beiden Startkameras des Entwurfs
(`START` in `starter/stadt.js`, 30° Öffnung) auf dem Boden trifft: Desktop bei 16:9 und Telefon hochkant bei 9:19,5
(mit der Streckung aus `lage`). Das sind 18 Kacheln mit 408 kB (gzip, Stufe 9, mit `osm/trains.bin`), dazu 13 kB für
`manifest.json`. Die Stadt dahinter lädt die Engine nach. Damit die Kacheln auf dem Server komprimiert ankommen,
liefert `public/.htaccess` `*.bin` mit `mod_deflate` aus.

**Adressen und Lizenzen.** Zwei Dateien statt einer gemischten: `addresses-lod2.json` (amtliche xAL-Adressen, CC BY 4.0,
3 583 Einträge) und `addresses-osm.json` (alles aus OSM, ODbL, 803 Einträge, davon 783 an LoD2-Gebäuden). Die
Kacheln selbst enthalten keine Adressen; jeder Eintrag verweist über Datensatz, Kachel und Index auf sein Gebäude.
Die Engine lädt beide Dateien bei der ersten Suche oder beim ersten Klick auf ein Haus. Vier amtliche Adressen
entfallen wie im Entwurf, weil sie an Garagen hängen.

**Prüfgrößen.** Alle Werte aus Abschnitt 6 kommen exakt heraus (11 638, 9 426, 135, 4 366, 239, 17, 23 323, 68,8 m,
42,3 m, Nullpunkt, Ausschnitt). Die 239 Straßennamen zählen wie im Entwurf alle Namen, die beim Zusammenführen
vorkommen, auch an OSM-Umrissen, die danach durch LoD2 ersetzt werden; in den beiden Adressdateien stehen zusammen
238 verschiedene Namen. „Datenmenge als JSON“ gilt nicht mehr: alle Dateien zusammen 1,56 MB, 1,01 MB mit gzip
(LoD2-Kacheln 1,13 MB / 0,76 MB, OSM-Kacheln 0,20 / 0,18 MB, Adressen 0,18 / 0,05 MB). Die Tests mit Rohdaten laufen
lokal mit `data/raw` oder `CITY_RAW_DIR=…`; in der CI fehlen die Rohdaten, dort laufen nur die Unit-Tests auf
selbst gebauten Beispielen.

**Workflow `build-city.yml`.** Holt `schwabmuenchen-lod2.zip` vom Branch `daten-lod2`. Den OSM-Auszug nimmt er von
dort, falls `map.osm` dort liegt, sonst von der Overpass API mit demselben Rechteck (48,16 bis 48,20 N, 10,728 bis
10,776 E) und einer Abfrage, die dem API-Export entspricht (Knoten im Rechteck, Wege daran mit allen Knoten, Relationen
mit diesen Knoten oder Wegen), mit generischem User-Agent. Mit frischen OSM-Daten weichen die OSM-Prüfgrößen
(Bäume, Straßen, OSM-Gebäude, Ladesäulen) erwartbar ab: Der Pull Request entsteht trotzdem, das pytest-Ergebnis steht
in seiner Beschreibung, und der Lauf endet rot. Ein Pull Request, den der Workflow mit `GITHUB_TOKEN` öffnet, startet
die CI nicht von selbst; zum Prüfen den Pull Request einmal schließen und wieder öffnen. Der Workflow ist mit
actionlint geprüft, gelaufen ist er noch nicht (offen, siehe oben).

**Python-Umgebung.** `make city` und `make city-test` legen `var/venv` aus `scripts/city/requirements.txt` an
(Versionen fest). Abweichend vom Entwurf des Makefile-Blocks mit `python3 -m venv --copies`: Sonst ist
`var/venv/bin/python` ein Symlink auf das System-Python, und `touch` scheitert daran oder setzt dessen Zeitstempel.
In der Sandbox fehlt `ensurepip`; dort entstand die Umgebung mit `python3 -m venv --copies --without-pip var/venv` und
`python3 -m pip --python var/venv/bin/python install pip -r scripts/city/requirements.txt`. Der OSM-Auszug wird mit
der Standardbibliothek gelesen: Er ist eine vertrauenswürdige Eingabe des Builds, externe Entitäten werden nicht
aufgelöst.

## Stand der Einrichtung (22.12.2026)

Der Betreiber hat `build` nach `main` gebracht und gepusht, `main` auf GitHub als Standard gesetzt, Domain, PHP,
Datenbank, `.env.local` auf dem Server und die Secrets eingerichtet und die Cronjobs `live` und `daily` im KAS angelegt.
Der erste Deploy brach beim FTP-Upload ab (`Client is closed because read ECONNRESET (data socket)` beim Anlegen von
`bin/`), nach erfolgreicher Anmeldung. Zu prüfen: Lauf wiederholen, `FTP_SERVER` nur als Hostname, Startverzeichnis des
FTP-Benutzers (`FTP_SERVER_DIR`), gleichzeitige FTP-Verbindungen des Kontos. Die Meldung zur fehlerhaften `.env.local`
im Arbeitsverzeichnis war vorübergehend; die Datei ist in Ordnung.

## Zusammengesetzte Punkte im Plan aufgeteilt (Phasen 0 und 4)

Zwei Punkte in `docs/PLAN.md` waren nur zum Teil ohne den Betreiber zu erledigen. Sie sind am 22.12.2026 aufgeteilt,
damit der Haken zeigt, was fertig ist, und offen bleibt, was fehlt: Phase 0 „Platzhalterseite … Deployment aus der
Action“ in Seite mit Workflow (erledigt) und ersten Deploy (offen); Phase 4 „Fixtures aus echten Antworten, alle
HTTP-Aufrufe gemockt“ in Mocks, echte Singoldtakt-Fixtures und `make samples` (erledigt) sowie echte Fixtures von
Singoldstrom und Open-Meteo (offen, kein Netzzugang aus der Sandbox).

## Live-Backend (Phase 4)

**Fixtures.** Die Sandbox erreichte `singoldtakt.de`, `singoldstrom.de` und `api.open-meteo.com` nicht (Proxy, HTTP 403).
Echt sind deshalb nur die Antworten von Singoldtakt (`/api/board`, `/api/meta` vom 21.12.2026, aus den Fixtures von
Singoldtakt übernommen und gekürzt). Die Antworten von Singoldstrom und Open-Meteo sind selbst gebaut, als `synthetic-*`
benannt und in `tests/Fixtures/sources/README.md` gekennzeichnet. Der Punkt in `docs/PLAN.md` bleibt deshalb offen.

Erledigt am 22.12.2026: Der Betreiber hat `make samples` mit Netzzugang ausgeführt (17:16 Uhr UTC). Die drei
`synthetic-*`-Dateien sind gelöscht, alle Quell-Fixtures sind echte Antworten.
- Auch die Tafel und `/api/meta` von Singoldtakt stammen jetzt aus diesem Lauf, nicht mehr vom 21.12.2026. Grund: Die
  Aktualität hängt an den Zeitstempeln der Quellen. Mit der alten Tafel hätten Solar und Wetter einen Tag in der Zukunft
  der Testuhr gelegen. Die Uhr der Tests steht auf 17:17 Uhr UTC.
- Die echten Antworten zeigen Nebel, pünktliche Züge und freie Ladepunkte. Schneefall, ein Zug mit sieben Minuten
  Verspätung, ein voll belegter Standort und ein Standort nur aus der Live-Quelle sind deshalb Abwandlungen im Test
  (`SourceResponses::altered()`): einzelne Felder einer echten Antwort geändert, im Test benannt. Als Dateien liegen
  keine selbst gebauten Antworten mehr im Repository.
- Befund aus den echten Daten: Der Standort `1169668` meldet neun Ladepunkte, das Register nennt zwei. Gezählt wird
  nach der Meldung, die Summe „frei von“ kann also über der Zahl aus dem Register liegen. Die Annahmen zur Form
  (Anteil bei `selfSufficiencyNow`, `live: null`, GeoJSON) haben sich bestätigt; am Code war nichts zu ändern.
- Nicht neu erzeugt sind die Fixtures des Frontends (`frontend/e2e/fixtures/live.json`, `events.json`,
  `status.json`). Sie stammen aus dem Backend gegen die alten Quell-Fixtures und sind dort als selbst gebaut
  gekennzeichnet. Vitest und Playwright prüfen damit Schneefall und einen verspäteten Zug; beides käme in einer neu
  erzeugten Fassung nicht mehr vor. Ob neu erzeugt wird, entscheidet der Betreiber. Nachtrag 30.12.2026: neu erzeugt,
  siehe „Fixtures des Frontends aus den echten Antworten“.
Die Form der Antworten von Singoldstrom ist dagegen belegt: Sie folgt dem Code im öffentlichen Repository
`thorsten/singoldstrom.de` (Stand 22.12.2026, `NowProvider`, `ChargingProvider`, `frontend/src/api/types.ts`), das über
GitHub erreichbar war. Daraus folgt:
- `selfSufficiencyNow` ist ein Anteil (Solar durch Verbrauch, 1 = 100 %, auch darüber). Regel 4 greift ab 1,0
  (`solar_full_share`). Ein erster Entwurf hatte Prozent angenommen; die Regel hätte nie gegriffen.
- `pvKw`, `installedKwp` und die übrigen Werte können `null` sein. Dann gibt es kein Leuchten und keinen Messwert.
- Ladesäulen: GeoJSON, `properties.live` ist `null` bei Standorten ohne Status; dann zählen alle `chargePoints` als
  „kein Status“. Benannt wird ein Standort nach `street`, nicht nach dem Betreiber.
- `/api/plants` ist GeoJSON mit `aggregate` und wird unverändert weitergereicht.

**User-Agent.** `Singoldlive/1.0 (+https://singoldlive.de; info@singoldlive.de)`: Kontakt über die Projektseite mit
Impressum und über die Mailadresse, die der Betreiber am 23.12.2026 genannt hat (`app.http.user_agent`).

**Snapshots in eigener Form.** `live_snapshot.payload` speichert nicht die Rohantwort, sondern die geprüften Modelle
(`App\Live\Model`). So lesen Sammler, Überschrift und API dieselben Felder, und eine geänderte Quelle fällt beim
Abruf auf (`SourceException`, Eintrag in `fetch_log`), nicht erst in der Oberfläche. Ausnahme: die Anlagen.

**Abrufabstand.** Maßgeblich ist der letzte Versuch je Quelle in `fetch_log`, nicht der letzte Erfolg: Eine ausgefallene
Quelle wird so nicht bei jedem Cronlauf erneut abgefragt. 30 Sekunden Toleranz fangen das Schwanken des Crons ab.
`--force` am Command fragt alles sofort ab. Die Sperre gegen parallele Läufe nutzt `symfony/lock` mit `flock`
(`LOCK_DSN=flock`, Dateien in `var/`), das läuft auch bei all-inkl ohne weitere Dienste.

**Veraltet.** Gemessen am Zeitstempel der Quelle (Singoldtakt: `collector.lastSuccess`, Solar: `timestamp`, Wetter:
`current.time`), bei den Ladesäulen am eigenen Abruf, weil die Antwort keinen hat. Züge gelten zusätzlich als veraltet,
wenn Singoldtakt selbst `collector.stale` meldet. Pflichtquellen für `/api/status` sind Züge, Solar, Ladesäulen und Wetter,
nicht die Anlagen.

**Überschrift.** Regeln in fester Reihenfolge (`TrainHeadlines` für 1, 2 und 6, `HeadlineRules` für 3 bis 5,
`HeadlineSelector` wählt). Festgelegt, wo der Plan nichts sagt:
- „fährt gerade ein“: 90 Sekunden vor der erwarteten Abfahrt bis zur Abfahrt, wie das Erscheinen des Zugs in 5.2.
- „starker Regen“: ab 2,5 mm in der Viertelstunde von Open-Meteo (rund 10 mm pro Stunde, die Schwelle des DWD für
  starken Regen); Schnee: Neuschnee oder ein Schnee-Code (WMO 71–77, 85, 86).
- Regel 6 nennt bis 12 Uhr den nächsten Zug nach Augsburg, danach den nächsten überhaupt; ohne Zugdaten
  „Gerade keine aktuellen Zugdaten.“, ohne Zug in der Tafel (drei Stunden) „In den nächsten Stunden fährt kein Zug“.
- Uhrzeiten nach Plan, Ziele ohne „Hbf“ („Kempten(Allgäu)Hbf“ wird „Kempten“). Zugart und Ziel, keine Betreiber.
- Die Zwei-Minuten-Regel gilt über Anfragen hinweg: Die letzte Überschrift liegt als Snapshot `headline` in der Datenbank.
  Die Überschrift entsteht beim Abruf von `/api/live`, weil Texte wie „in zwölf Minuten“ von der Uhrzeit abhängen.

**Ereignisse.** „Erster Solarstrom“ nur beim Wechsel von 0 auf mehr als 0, nicht beim ersten Lauf des Sammlers am
Mittag. „Höchstwert des Tages am Abend“: ab 18 Uhr einmal der höchste Wert aus `live_metric`. Verspätung und Ausfall je
Fahrt einmal. Sonnenauf- und -untergang aus `SunCalculator` (Formeln der NOAA), einmal je Tag, sobald vorbei.

**Ersatz für `migrations-check` in der Sandbox.** Ohne MariaDB prüft `make migrations-check` das Mapping
(`doctrine:schema:validate --skip-sync`) und `tests/Functional/Migrations/MigrationsTest.php`: Der Test erzeugt aus dem
Mapping das DDL für MariaDB 11.8 und verlangt jede Anweisung wörtlich in genau einer Migration. Er läuft auch in der CI.
Dass die Migrationen auf einem echten MariaDB-Server laufen, prüft nur die CI.

**Stadtdaten im Sandbox-venv.** `python3 -m venv` scheitert hier (kein `ensurepip`). `var/venv` entstand mit
`--copies --without-pip`, die Pakete mit `pip --python var/venv/bin/python install -r scripts/city/requirements.txt`.
Das Make-Ziel `var/venv/bin/python` selbst lief hier nicht.

## Messungen auf echten Geräten (Phase 1)

Gemessen mit dem Entwurf aus `starter/` auf den echten Rohdaten (`make prototype`, `make prototype-serve`) und der
Messanzeige `scripts/prototype/messung.js`. Bilder/s: Mittel der letzten 10 s und schlechteste Sekunde der letzten 60 s.
Zeichenfläche: Fenster in CSS-Pixeln mal Pixeldichte; der Entwurf begrenzt die Pixeldichte auf 2 (Telefon 1,75).

| Datum      | Gerät                  | Browser | Fenster (CSS) | Pixeldichte | Zeichenfläche | Bedienung | Bilder/s Mittel | schlechteste s | Bildzeit p95 | Laden | Speicher |
|------------|------------------------|---------|---------------|-------------|---------------|-----------|-----------------|----------------|--------------|-------|----------|
| 22.12.2026 | Mac mini M4 (2025)     | Brave   | 2560×1222     | 2           | 12,5 MP       | gedreht   | 27              | 9              | 49 ms        | 0,8 s (lokal, Cache) | 105 MB |
| 22.12.2026 | Mac mini M4 (2025)     | Brave   | 1067×778      | 2           | 3,3 MP        | gedreht   | 60 (Bildschirmtakt) | 23         | 18 ms        | 0,8 s (lokal, Cache) | 103 MB |
| 22.12.2026 | iPhone 17 Pro (iOS 27.3) | Edge (WebKit) | 402×690 | 3, begrenzt auf 1,75 | 0,85 MP | nicht angegeben | 60 (Bildschirmtakt) | 54 | 17 ms | 4,6 s (WLAN, `daten.json` ungepackt) | – |
| 22.12.2026 | iPad mini 6 (2021, A15) | Chrome (WebKit) | 1133×612 (quer) | 2 | 2,8 MP | nicht angegeben | 43 | 21 | 26 ms | 7,2 s (WLAN, `daten.json` ungepackt) | – |

- Mac mini M4: Die Pixelmenge bremst, nicht die Geometrie. Bei 12,5 MP 27 Bilder/s, bei 3,3 MP die vollen 60 bei
  18 ms p95. Für große Bildschirme heißt das: Pixeldichte begrenzen (Qualitätsstufe), nicht die Stadt verkleinern.
  Die schlechteste Sekunde (23) fiel vermutlich in den Start nach dem Neuladen; einzeln nachmessen, falls sie bleibt.
- iPhone 17 Pro: volle Bildrate mit Luft. Es ist aber ein aktuelles Spitzengerät; das Budget des Plans gilt für ein
  drei Jahre altes Telefon. Die Ladezeit ist nicht aussagekräftig: Der Entwurf lädt `daten.json` (3,8 MB) ungepackt
  über `python -m http.server`, die Seite später binäre Kacheln mit gzip (Startblick etwa 420 kB).
- iPad mini 6: gleicher Chip wie das iPhone 13 (2021), also nah am drei Jahre alten Telefon des Plans. Im Mittel
  über 30 Bilder/s, aber Einbrüche bis 21. Es zeichnet mit Pixeldichte 2 gut dreimal so viele Pixel wie das iPhone 17 Pro.
  Wie beim Mac deutet alles auf die Pixelmenge: Pixeldichte 1,5 ergäbe etwa 1,6 MP.
- Noch zu messen: ein älteres Telefon (iPhone oder Android, etwa drei Jahre alt), iPad, älterer Laptop, je still und
  gedreht.

## Oberfläche ohne 3D vor der Engine (Phasen 6 und 7, vorgezogen)

Auf Wunsch des Betreibers am 22.12.2026 vorgezogen, weil sie nicht vom Ergebnis der Gerätemessung (Phase 1) abhängt:
Überschrift und vier Werte im ersten HTML, Züge, Ladesäulen und „Gerade passiert“ als Text, `/methodik`, `/status` und
der Footer mit allen Quellen. Diese Fassung bleibt die Seite ohne WebGL; die Stadt kommt mit Phase 3 darüber.

- Die vier Werte formatiert nur das Backend (`App\Live\View\ValueTexts`, Block `values` in `/api/live`). Twig und React
  drucken denselben Text, nichts wird doppelt gerechnet.
- Das Markup von Kopf, Überschrift und Werten steht dreimal: `templates/_live_hero.html.twig` (Server),
  `frontend/src/components/live/LiveHero.tsx` (React) und `frontend/e2e/server.mjs` (Testserver). Gleich gehalten, damit
  React es ohne Sprung ersetzt (CLS); Lighthouse prüft das.
- Die Startseite ist 30 Sekunden öffentlich cachebar wie `/api/live`, die übrigen Seiten fünf Minuten.
- Die Schwellen auf `/methodik` stehen als Text und müssen bei Änderungen in `config/packages/singoldlive.yaml`
  nachgezogen werden.
- Die Fixtures für Vitest, Playwright und Lighthouse (`frontend/e2e/fixtures`) sind Antworten des eigenen Backends im
  Testmodus gegen die Quell-Fixtures.

## Reine Module der Engine vor der Gerätemessung (Phase 3, vorgezogen)

Auf Wunsch des Betreibers am 22.12.2026 vorgezogen, weil sie nicht vom Ergebnis von Phase 1 abhängen. Die Engine selbst
(Geometrie, Kamera, Licht, Qualitätsstufen) wartet weiter auf die Messung. In `frontend/src/engine/`:

- `decode.ts` liest die Kacheln in ganzen Dezimetern wie die Python-Referenz. `city-digest.json` hält Zählwerte und
  Prüfsummen aller 200 Dateien aus `decode_tile`; der Vitest-Test verlangt Gleichheit für jede Datei, und
  `scripts/city/tests/test_digest.py` hält die Datei im Takt mit `public/city` (`make city` und `build-city.yml`
  schreiben sie neu).
- `geo.ts` (Länge/Breite zu Metern der Stadt) und `sun.ts` (Sonnenstand, gleiche Formeln wie `SunCalculator.php`).
- `tileWorker.ts`, `tileLoader.ts`, `tilePlan.ts`: Laden und Dekodieren im Web Worker mit Übergabe der Felder ohne
  Kopie, Zuordnung der Antworten, Auswahl der Kacheln nach Entfernung mit Freigabe ab dem 1,5-fachen Radius. Den Radius
  legt später die Qualitätsstufe fest.
- `tileWorker.entry.ts` bindet nur `handle()` an `onmessage` und hat keinen eigenen Test; die Logik ist in
  `tileWorker.ts` getestet. Noch nirgends eingebunden: Erst die Engine startet den Worker.

Seit dem 22.12.2026 nutzt die Engine diese Module (siehe unten).

## Adresssuche und „Mein Haus“ (Phase 6, vorgezogen)

- Gesucht wird im Browser über beide Adressdateien (`addresses-lod2.json`, `addresses-osm.json`); sie laden erst beim
  ersten Tippen (zusammen etwa 54 kB mit gzip). Es geht keine Suchanfrage an den Server.
- Beide Dateien verweisen oft auf dasselbe Gebäude. Je Straße und Hausnummer gibt es einen Eintrag; er nennt alle
  Quellen, aus denen die Adresse stammt (Namensnennung LoD2 und OSM).
- Tippfehler: ein Fehler je angefangene fünf Zeichen (Editierabstand mit Vertauschung), zusätzlich Ergänzung beim
  Tippen und Teilwörter. „Straße“, „strasse“, „str.“, Umlaute und Bindestriche zählen gleich.
- „Mein Haus“ speichert die gefundene Adresse samt Gebäudeverweisen unter `singoldlive-home` im `localStorage`. Die
  Höhe kommt aus der dekodierten Kachel. Hinfliegen, eigene Module und Dachform sind mit der Engine dazugekommen
  (Abschnitt „Ansichten, Mein Haus und Tastatur“).

## Vorschaubild, Sitemap und Barrierefreiheit (Phase 7, vorgezogen)

- `public/og-image.png` ohne Zahlen, damit es nie veraltet; erzeugt mit `frontend/scripts/og-image.mjs` (`make og-image`).
- `/sitemap.xml` listet jede Seite der Hülle aus den Routen von `FrontendController::page`; `robots.txt` verweist darauf.
- `frontend/e2e/a11y.spec.ts` prüft jede Seite mit axe (WCAG 2.1 A und AA) auf Desktop und Telefon sowie die Bedienung
  mit der Tastatur. Das ersetzt keine Prüfung mit einem echten Screenreader; die steht aus (offen, siehe oben). Die
  3D-Stadt kommt mit Phase 3 dazu und braucht dann eigene Tastaturbedienung.
- Das Lighthouse-Budget lief schon seit Phase 0 in der CI (`.github/workflows/ci.yml`, Job „Frontend“).

### Entscheidung Phase 1 (22.12.2026, Betreiber)

**Ganze Stadt, kein kleinerer Startausschnitt, keine geringeren Details.** Gebremst hat auf allen Geräten die
Pixelmenge, nicht die Geometrie: Der Mac mini M4 kam bei 12,5 MP auf 27 Bilder/s und bei 3,3 MP auf volle 60; das
iPhone 17 Pro hält bei 0,85 MP volle 60; das iPad mini 6 (A15, wie das iPhone 13) schafft bei 2,8 MP im Mittel 43,
fällt aber in einzelnen Sekunden auf 21.

Daraus für die Engine (Phase 3):
- Die Qualitätsstufen regeln vor allem die Pixeldichte: hoch 2, mittel 1,5, niedrig 1 (dazu Schatten, Fenster und
  Bäume nach Plan). Begonnen wird mittel; die Stufe sinkt, wenn die Bildrate einige Sekunden unter 30 liegt, und steigt,
  wenn sie lange bei der Bildwiederholrate liegt.
- Eine Obergrenze für die Pixel je Bild (etwa 3 MP) verhindert große Fenster am Desktop wie im ersten Mac-Lauf.
- Seit 22.12.2026 hat jede Stufe ihre eigene Obergrenze: niedrig 1,5 MP, mittel 3 MP, hoch 6 MP. Mit einer Grenze für
  alle landeten im großen Fenster (2560×1222) alle drei Stufen bei Pixeldichte 0,98; die Auswahl „Bildqualität“ änderte
  dort sichtbar nichts (Meldung des Betreibers). Mittel, die Stufe zum Start, bleibt bei 3 MP. 6 MP sind nicht
  gemessen: Aus den zwei Messpunkten des Mac mini geschätzt liegen sie über 30 Bildern/s; reicht es auf einem Gerät
  nicht, senkt die Automatik die Stufe. Nachmessen mit den übrigen Geräten (offen, siehe oben).

Abweichend vom Plan nicht gemessen: ein Android-Telefon und ein älterer Laptop; die Messung des iPad mini 6 mit
Pixeldichte 1,5 steht ebenfalls aus. Der Betreiber hat das Ergebnis so akzeptiert. Nachgeholt wird mit der Engine, die
die Stufen selbst misst und anzeigt.

## Engine, erster Stand (Phase 3)

- `frontend/src/engine/geometry/` baut aus einer dekodierten Kachel Boden, Wege, Gleise, Bahnsteige, LoD2-Gebäude und
  die Häuser nur aus OSM (Satteldach geschätzt), rein und getestet; Farben hängen am Ort, nicht an der Ladereihenfolge.
  Jede Ecke hat eine Sommer- und eine Winterfarbe. Nicht ganz ebene LoD2-Dachflächen ergeben vereinzelt winzige gekippte
  Dreiecke (zwei mit 0,2 und 0,3 m² in der Altstadt-Kachel); Dächer werden deshalb beidseitig gezeichnet wie im Entwurf.
- `camera.ts` (Blicke, Grenzen, Flüge) und `quality.ts` (Stufen nach Phase 1) sind rein und getestet.
- `frontend/src/engine/webgl/Engine.ts` ist der einzige WebGL-Teil und wie `tileWorker.entry.ts` von der Abdeckung
  ausgenommen (`frontend/vite.config.ts`). Geprüft wird er mit Playwright (`frontend/e2e/city.spec.ts`): Kacheln laden,
  Flug zum Bahnhof, keine Fehler in der Konsole, Bildschirmfotos für Start, Bahnhof, Nacht, Mittag und Telefon.
- Eingebunden als eigener Abschnitt unter Überschrift und Werten (`CityView`): So bleibt das vom Server vorgerenderte
  Markup unverändert. Die Stadt als Vollbild hinter der Oberfläche (Plan Abschnitt 7) folgt mit Phase 6.
- three.js lädt als eigenes Paket nach dem ersten Bild: zuerst 80 kB gzip, die Engine 150 kB. Lighthouse bleibt im Budget.
- Die Geometrie wird im Worker gebaut, gleich nach dem Dekodieren; zurück gehen nur fertige Felder als Transferables.
  Zuerst lief sie im Hauptthread; mit Fenstern und dem Ladekreis in Blickrichtung lagen dort lange Aufgaben bis 0,9 s.
- Noch nicht übernommen aus dem Entwurf: Solarmodule, Züge, Autos, Menschen, Wolken,
  Schneefall, Laternen, Schilder, Auswahl per Klick, Standbild ohne WebGL, Umschalter der Qualität.

## Kamera: Verschieben, Zoom und Nachladen (Phase 3)

Rückmeldung des Betreibers: Am Rand ließ sich nicht hineinzoomen, der Norden blieb leer. Ursachen und Änderungen:
- Verschieben lief in der Bildebene (Standard der OrbitControls). Nach oben ziehen hob den Blickpunkt in die Luft
  statt ihn nach Norden zu schieben; der Mindestabstand galt dann zu einem Punkt weit über oder unter dem Boden.
  Jetzt gleitet das Verschieben über den Boden (`screenSpacePanning: false`), und `targetCorrection` in `camera.ts`
  hält den Blickpunkt in der Stadt und zwischen 0 und 80 m Höhe.
- Gezoomt wird dorthin, wo Maus oder Finger sind (`zoomToCursor`), nicht zur Bildmitte.
- Nachtrag (Rückmeldung: nicht an jedes Haus heran, nah sehr langsam): `zoomToCursor` schiebt den Blickpunkt in der
  Ebene senkrecht zur Blickrichtung, bei schrägem Blick also in die Luft (gemessen: bis zur Grenze von 80 m; die Kamera
  stand dann 20 m vor dem Blickpunkt, aber 91 m über dem Boden). Verschieben richtet sich nach dem Abstand zum
  Blickpunkt, deshalb glitt der Boden viel langsamer als die Maus. Jetzt liegt der Blickpunkt vor jedem Mausradschritt
  hinein auf der Blickachse in der Tiefe der Fläche unter dem Zeiger (`focusAlongView`); gemessen: 20 m vor dem Haus,
  Kamera 14 m hoch. Pinch-Zoom auf dem Telefon nutzt das noch nicht.
- Nachtrag (Rückmeldung vom 23.12.2026: nah herangezoomt, Ziehen dreht die Stadt, statt sie heranzuholen): Die linke
  Maustaste und ein Finger drehten um den Blickpunkt (Standard der OrbitControls); gemessen im Test: ein Zug über ein
  Fünftel des Bildes drehte um 128°. Jetzt gilt die Belegung einer Karte: Ziehen verschiebt, die rechte Maustaste, Umschalt
  und Ziehen oder zwei Finger drehen und neigen (wie Umschalt und Pfeiltasten). Der Test in `frontend/e2e/city.spec.ts`
  prüft die Maus; die Belegung für Finger ist nicht automatisch geprüft.
- `PCFSoftShadowMap` gibt es in der verwendeten three.js-Version nicht mehr (Warnung in der Konsole der Live-Seite);
  die Engine nutzt `PCFShadowMap`.
- Mindestabstand 20 m statt 45 m aus dem Entwurf: genug für ein einzelnes Haus, die Kamera fährt nicht in Wände.
- Kacheln laden im Kreis um einen Punkt vor dem Blickpunkt (`tileCentre`): um den halben Radius in Blickrichtung
  verschoben, je flacher der Blick, desto weiter. Vorher lag bei flachem Blick der sichtbare Teil außerhalb des Kreises.

## Bilder nur nach Fertigmeldung der Grafik (Phase 3)

Im Test „Mein Haus“ hing in Docker das Neuladen der Seite bis zum Zeitlimit. Gemessen: Neuladen während der
Kamerafahrt zum Haus 4,8 s, danach 0,35 s, ohne Haus 0,16 s. Der Server antwortete nach 2 ms, die neue Seite begann
aber erst nach 5,6 s. Ohne Grafikkarte (SwiftShader) stapelte die Engine während der Fahrt Bilder in der Warteschlange
der Grafik, schneller als sie gezeichnet wurden, und die alte Seite gab erst frei, als alle fertig waren. Den Kontext
beim Verlassen der Seite freizugeben (`pagehide`) half nicht.

Jetzt setzt die Engine nach jedem Bild einen Fence (WebGL2 `fenceSync`) und zeichnet das nächste erst, wenn er erreicht
ist; das Abfragen blockiert nicht. Neuladen während der Fahrt: 0,11 s. Der Stadttest am Desktop braucht 6 s statt 33 s,
die ganze Suite 26 s. Unter künstlicher Last (10 Worker auf 5 Kernen, jeder Test zweimal) scheitert 1 von 60 Tests
statt 8. Mit Grafikkarte ist das vorige Bild fast immer fertig; die Bildrate misst nur gezeichnete Bilder, so sieht die
Qualitätsregelung auch einen Stau.

## Züge (Phase 5)

- Rechnen in `frontend/src/engine/trains.ts` (rein, getestet), Zeichnen in `engine/webgl/Trains.ts`. Je Gleis höchstens
  ein Zug: die Abfahrt, deren Zeit (`expected`, sonst `planned`) am nächsten liegt. 90 s vor der Abfahrt fährt er ein
  (45 s, gebremst), steht bis zur Abfahrtszeit und fährt in 40 s aus dem Bild. Mit reduzierter Bewegung steht er nur am
  Bahnsteig, ohne Fahrt. Bei veralteten Daten (`trains.stale`) fährt nichts.
- Das Gleis kommt aus dem Backend (`track` in `/api/live`, aus `platform`, sonst aus der Richtung). Welcher der zwei
  Zugwege aus `osm/trains.bin` östlich liegt, entscheidet die Lage am Bahnhof, nicht die Reihenfolge in der Datei.
- Gehalten wird mit der Zugmitte am Bahnhofspunkt des Entwurfs (494, −112). Mit der Spitze dort, wie im Entwurf, ragte
  der Zug nach Süden 39 m über den Bahnsteig hinaus.
- Vier Wagen, Lackierung neutral (weiß, grauer Streifen), keine Logos. Schild über dem zweiten Wagen: Zugart, Ziel,
  „pünktlich“ oder „+n min“. Ausgefallene Züge fahren nicht; am Bahnsteig steht „RE … fällt aus“ bis zur Abfahrtszeit.
- Schilder sind HTML über dem Canvas (`CSS2DRenderer` aus three.js), also scharf und für den Screenreader lesbar.
- Gezeichnet wird nur, solange ein Zug fährt; sonst prüft die Engine einmal je Sekunde, ob ein Zug erscheint oder
  verschwindet, und zeichnet nur dann ein Bild.
- Die Wagen bleiben dieselben für RE und BRB; Zuglänge und Wagenzahl stehen nicht in den Daten.

## Startseite nach der Vorlage (Phase 6)

Rückmeldung des Betreibers mit Screenshot der Vorlage aus Claude Design: Die Seite sah nicht so aus. Bis dahin stand
die Stadt als Abschnitt unter Überschrift und Werten (Entscheidung aus Phase 3). Jetzt wie die Vorlage und Plan
Abschnitt 7, Einzelheiten in `docs/DESIGN.md`:
- Die Stadt füllt den ersten Bildschirm, Tafeln liegen darüber (`components/stage/`). Die Seite scrollt weiter zu
  Zügen, Ladesäulen, Ereignissen und Footer; der Text trägt alles auch ohne 3D.
- Der Server schreibt Bühne, Tafel mit Überschrift und Uhrzeit, Suchfeld, Werte und Quellenzeile ins erste HTML
  (`templates/_live_hero.html.twig`, gleich in `frontend/e2e/server.mjs`). Lighthouse: LCP höchstens 2,0 s, CLS 0,006.
- Die Leiste „Orte in der Stadt“ entfällt; die vier Werte sind Knöpfe („Bahnhof zeigen“ …), ein Klick aufs Zeichen
  zeigt die ganze Stadt. Die Knöpfe stehen in eigenen `dd`, weil in einer `dl` nur `dt` und `dd` erlaubt sind.
- Das angeklickte Haus erscheint in der Tafel oben links (`PickedHouse`), nicht mehr über der Stadt.
- Ortsschilder aus dem Entwurf (`engine/landmarks.ts`) und „Mein Haus“ als Knöpfe über der Stadt; „Nur Stadt“ blendet
  Tafeln und Schilder aus (`data-pure` an der Bühne).
- Abweichend von der Vorlage: Unter jedem Wert steht die Erklärzeile (Plan 5.4 verlangt bei den Ladesäulen, dass die
  Punkte ohne Status genannt werden); die Werte sind dadurch höher, auf dem Telefon stehen die Knöpfe oben rechts
  deshalb höher als in der Vorlage. Eine Unterzeile unter der Überschrift („Dafür scheint die Sonne.“) gibt es nicht,
  weil die Überschrift nach Plan 5.5 nur einen Satz liefert. Die Bildqualität steht unter „Nur Stadt“ und „Vollbild“,
  wo in der Vorlage die Vorführknöpfe für die Tageszeit standen.
- Nachtrag (Wunsch des Betreibers vom 23.12.2026): Eine fest gewählte Bildqualität merkt sich der Browser im
  `localStorage` unter `singoldlive-quality` (`loadQuality`, `saveQuality` in `engine/quality.ts`); „automatisch“ löscht
  den Eintrag. Steht auf `/datenschutz`.
- Die bildschirmfüllende Stadt kostet ohne Grafikkarte mehr Zeit: In Docker brauchte der axe-Test auf `/` über 30 s
  (Laden 7 s, Sichtbarkeit 8 s, axe 11 s). Er hat dort jetzt 60 s; die Stadt bleibt an, damit axe Schilder und Knöpfe
  über ihr mitprüft.

## Solarmodule (Phase 5)

- Die Geometrie gibt je Gebäude seine Dachflächen mit (`geometry/roofFaces.ts`, nur Wohnhaus, großer Bau, Wohnblock,
  Bahnhof; LoD2 und die geschätzten Dächer aus OSM). `engine/solar.ts` ordnet jede Dachanlage aus `/api/plants` dem
  nächsten Gebäude aller geladenen Kacheln zu (Abstand zur Dachfläche von oben, 0 innen), höchstens 45 m, sonst fällt
  sie weg. Gesucht wird über alle Kacheln, weil Gebäude zur Kachel ihres Ankerpunkts gehören.
- Zahl der Module: etwa eines je 400 W (mindestens vier), so viele, wie mit 40 cm Rand auf die sonnigsten Flächen passen
  (Süd vor Ost und West; Nordseiten nie; flache Dächer ab 30 m²). Lage und Zahl sind gezeichnet und stehen so auf
  `/methodik`. Beispiel Bahnhofstraße 43 in der e2e-Fixture: 9,6 kW, 24 Module gewünscht, 13 passen.
- Leuchten: alle Module gleich, `glow` aus `/api/live` (pvKw / installedKwp); bei veralteten Daten liefert das Backend
  `null`, dann bleiben sie neutral (5.1).
- Die Module werden neu gelegt, wenn Anlagen oder Kacheln sich ändern, höchstens etwa einmal je Sekunde.

Die Form von `/api/plants` ist am 22.12.2026 mit einer echten Antwort abgeglichen (GeoJSON, `properties.kind`
`pv-roof`, `storage`, `hydro`, `thermal`, `biomass`, dazu `kw`); die Fixtures sind jetzt echt und gekürzt. Dabei fiel
auf: Mehrere Anlagen teilen sich oft eine Koordinate (bis zu drei, etwa Demharter, fagus, Ritter). Sie würden ihre
Module übereinander legen; deshalb zählt die Stadt die Leistung aller Anlagen eines Gebäudes zusammen und legt die
Module einmal.

## Ladesäulen (Phase 5)

- Je Standort aus `/api/live` eine Säule mit farbigem Kopf (`engine/charging.ts`): grün frei, rot belegt, grau kein
  Status; bei veralteten Daten alle grau. Vor einer belegten Säule steht ein Auto (neutral lackiert), wie im Entwurf.
- „Zeichen“ nach Plan ist ein Wort: In der Nähe (Kamera höchstens 450 m entfernt) steht „Ladesäule: frei“, „belegt“
  oder „kein Status“ über der Säule, damit die Farbe nicht das einzige Merkmal ist. In der Übersicht fehlen die Wörter,
  sonst wäre das Bild zugeschildert.
- Ein `CSS2DRenderer` in der Engine zeichnet alle Schilder (Züge und Säulen); zwei würden sich die Schilder gegenseitig
  wegnehmen.
- Der Status gilt je Standort, wie ihn Singoldstrom liefert; einzelne Ladepunkte zeigt die Stadt nicht.
- Nachtrag 22.12.2026: Die Säule ist 1 × 4 m groß und war in der Übersicht nicht zu sehen (Hinweis des Betreibers).
  Ab 300 m Abstand der Kamera wächst deshalb eine Stecknadel über ihr: Stab und Würfel in der Farbe des Kopfes, bis
  zur sechsfachen Größe ab 1 800 m (`pinScale` in `engine/charging.ts`). In der Nähe verschwindet sie, dort stehen
  Säule und Wort. In der Übersicht trägt damit nur die Farbe den Status; die Wörter stehen in der Textfassung.
- Nachtrag 23.12.2026: Die Stecknadel war dem Betreiber zu groß (Würfel bis 21 m Kante, höher als die Häuser), ließ
  sich nicht anklicken und nannte nichts. Sie ist weg. Ab 450 m Abstand steht stattdessen ein Zeichen fester Größe
  über der Säule (Knopf 28 px, Zeichen 14 px, `chargingSign` in `engine/charging.ts`): Kreis frei, Quadrat belegt,
  Ring kein Status, wie in der Textfassung; die Form trägt den Status neben der Farbe. Zeichen, Schild und Säule lassen
  sich anklicken (Ereignis `chargingpick` am Canvas); ein Klick auf das Zeichen fliegt hin. Die Tafel oben links nennt
  dann Standort, Status, Ladepunkte, Quelle und Stand (`components/stage/ChargingCard.tsx`).
- Dafür liefert `/api/live` je Standort `available`, `occupied` und `withoutStatus` (außer Betrieb und ohne Status
  zusammen), bei veralteten Daten `null`. Dazu `powerKw` und `connectors` aus dem Register (auf Wunsch des
  Betreibers, 23.12.2026); sie bleiben auch bei veralteten Daten stehen, weil sie kein Live-Wert sind. Die Tafel nennt
  sie wörtlich mit „Laut Ladesäulenregister“: Die Leistung gilt für den Registereintrag, nicht je Ladepunkt, und
  Register und Live-Quelle sind sich nicht immer einig (Standort `1169668`: Register zwei Ladepunkte, live neun).
  Nicht übernommen: Betreiber (Standorte heißen nach der Straße) und Preise je Ladepunkt. `frontend/e2e/fixtures/live.json` hat die Felder noch nicht (nicht von Hand ergänzt,
  siehe dort); der Test in `e2e/city.spec.ts` setzt sie selbst und nennt das.

## Himmel und veraltete Daten (Phase 5)

Gerechnet wird in `frontend/src/engine/sky.ts` (rein, getestet), gezeichnet in `frontend/src/engine/webgl/Sky.ts`
(wie `Engine.ts` von der Abdeckung ausgenommen, geprüft mit `frontend/e2e/sky.spec.ts`). Die Werte kommen unverändert
aus dem Wetterblock von `/api/live`; das Backend brauchte keine Änderung. Alle Schwellen sind Zeichenentscheidungen und
stehen auf `/methodik` unter „Himmel“.

- Wolken: 96 feste Plätze über der Stadt, sichtbar ist der Anteil nach `cloudCover`. Ein Netz mit Instanzen, sie werfen
  Schatten. Unter Wolken sinkt das direkte Licht auf bis zu 45 %, das Himmelslicht bleibt.
- Regen und Schneefall: Schnee nach `snowing` des Backends, Regen nach Wettercode (WMO 51 bis 67, 80 bis 82, 95 bis 99)
  oder Niederschlag über null. Menge nach Niederschlag und Qualitätsstufe (1.200, 2.500, 5.000). Zwei Lagen desselben
  Netzes fallen als Ganzes, verschoben und geschert über eine Matrix; kein Feld wird je Bild neu gefüllt. Fallgeschwindigkeit
  gezeichnet (Regen 110 m/s, Schnee 18 m/s, im Entwurf 14 bis 22), die Schräge aus Wind und echter Fallgeschwindigkeit.
- Wind: Wolken ziehen mit echter Geschwindigkeit in die Richtung, in die der Wind weht.
- Nebel: unter 10 km Sichtweite linearer Nebel bis zur Sichtweite. Abweichung von der Wirklichkeit: Am Blickpunkt bleibt
  mindestens gut die Hälfte sichtbar (`fogRange`), sonst wäre das Bild bei 700 m Sicht aus 1.000 m Abstand leer.
  Wettercode 45 oder 48 ohne Sichtweite zählt als 1.000 m.
- Schneedecke: ab 1 cm `snowDepth`, nicht mehr nach Schneefall; ohne gemeldete Schneehöhe zählt der Schneefall. Auch die
  Grundplatte wird weiß, vorher blieb sie grün. Baumkronen bleiben grün.
- Bildrate: Die Engine zeichnet sonst nur bei Änderungen. Niederschlag zeichnet mit höchstens 30 Bildern je Sekunde
  (Stufe niedrig: 10), ziehende Wolken alle 250 ms (niedrig: jede Sekunde). Solche Bilder zählen nicht für die
  Qualitätsstufe. Nicht gemessen: Akku und Wärme auf echten Telefonen bei Dauerregen (offen, mit der Nachmessung zu Phase 1).
- `prefers-reduced-motion`: kein fallender Regen oder Schnee, Wolken stehen still (Plan Abschnitt 7).
- Veraltet oder ohne Daten: `skyState` liefert `CLEAR`, also klarer Himmel nach Sonnenstand.

Veraltete Daten nach 5.1 sind je Quelle auf drei Ebenen geprüft: am Backend (`ApiTest::testStaleSourcesAfterPlan51`), in
den reinen Modulen (`trains.test.ts`, `charging.test.ts`, `sky.test.ts`, `CityView.test.tsx`) und im Browser
(`sky.spec.ts`: kein Zug, alle Säulen grau, Module neutral, klarer Himmel). Dafür trägt das Canvas `data-sky` und `data-glow`.

## Standbild ohne WebGL (Phase 3)

Ohne WebGL, wenn die Engine nicht startet oder der Kontext verloren geht, zeigt die Startseite statt der 3D-Stadt ein
Standbild der Startansicht (`public/city/still.webp`, 1600 × 680, etwa 180 kB) mit dem Hinweis „Standbild: Dieser
Browser zeigt die Stadt nicht in 3D“. Überschrift, Werte und Listen bleiben wie sonst. Das Bild lädt nur in diesem Fall
und erst, wenn es in die Nähe des Sichtfelds kommt (`loading="lazy"`); fehlt es, bleibt die Seite reiner Text.
Lighthouse lädt es nicht (der Browser dort hat WebGL), das Budget bleibt unverändert.

Gezeichnet wird es mit der eigenen Engine von `frontend/scripts/still.mjs`: Startansicht, Qualität hoch, Sommer
vormittag (21.6., 10:30 Uhr), ohne Live-Daten, also ohne Schnee; Bedienelemente ausgeblendet; WebP kodiert der Browser.
Auf Wunsch des Betreibers entsteht es im Workflow `build-city.yml` nach den Kacheln und kommt mit in den Pull Request;
von Hand mit `npm run still` (Voraussetzung: Build in `E2E_BUILD`). Anders als die Kacheln ist es nicht bytegleich
reproduzierbar (Software-Rendering, WebP-Kodierung); es zeigt nur, was die Kacheln enthalten. Das erste Bild ist am
22.12.2026 in der Arbeitsumgebung entstanden.

Nebenbefund: Der Testserver bettet die Live-Daten der Fixture ins HTML ein (`id="live-data"`), und die meldet Schnee.
Alle Bildschirmfotos der e2e-Tests zeigen deshalb die Winterfarben (weiße Dächer, graue Felder). Das Skript entfernt die
eingebetteten Daten.

## Auswahl per Klick (Phase 3)

Ein Klick oder Tippen ohne Ziehen (höchstens 6 Pixel) wählt ein Haus. Jedes Dreieck von Wand und Dach trägt die Marke
seines Gebäudes (`tags` in `MeshBuilder`: LoD2-Index, OSM-Gebäude ab `OSM_TAG`); die Engine sucht per Raycast das
getroffene Dreieck und meldet das Gebäude als Ereignis `buildingpick` am Canvas. Die Adresse kommt über den Verweis
`set/i/j/index` aus den Adressdateien, die erst beim ersten Klick laden; ein Haus kann mehrere Adressen tragen.
Angezeigt werden nur Adresse und Höhe (Plan Abschnitt 7). Häuser nur aus OSM zeigen „etwa … m hoch (geschätzt)“; das
steht jetzt auch auf `/methodik` unter „Geschätzt“. Bäume verdecken beim Klicken nicht, der Strahl trifft das Haus
dahinter. Das gewählte Haus wird im Bild nicht hervorgehoben.

Die Suche („Mein Haus“) zeigt den Hinweis „geschätzt“ seit Phase 6 ebenso (`buildingHeight` liefert ihn mit).

## Qualität von Hand (Phase 3)

Oben rechts in der Stadt wählt ein Auswahlfeld „Bildqualität“ zwischen automatisch, niedrig, mittel und hoch. Bei
„automatisch“ steht die gerade gemessene Stufe dabei (die Engine meldet jeden Wechsel als Ereignis `qualitychange` am
Canvas). Die Wahl gilt nur für den Besuch und wird nicht gespeichert: so bleibt `localStorage` auf „Mein Haus“
beschränkt, und an der Datenschutzerklärung ändert sich nichts.

## Zwei Testläufe im selben Checkout

Docker (`make e2e`) und die Arbeitsumgebung von Claude nutzen dasselbe Verzeichnis. Ein zweiter Playwright-Lauf leerte
`e2e/.results` und baute `e2e/.build` neu, während der erste noch lief; der erste scheiterte an fehlenden Dateien.
Port, Build und Ergebnisse lassen sich deshalb umlenken (`E2E_PORT`, `E2E_BUILD`, `E2E_RESULTS`). Agenten testen mit
eigenen Werten, zum Beispiel `E2E_PORT=4273 E2E_BUILD=/tmp/e2e-build E2E_RESULTS=/tmp/e2e-results`.

## Fenster und Nacht (Phase 3)

- Fenster sind gezeichnet, nicht gemessen (steht so auf `/methodik`). `frontend/src/engine/geometry/windows.ts` setzt sie
  wie `fensterReihe()` im Entwurf: alle 3,4 m ein Fenster, alle 2,9 m ein Stockwerk, 12 % Lücken. Auf amtlichen Wänden
  (Wohnhaus, großer Bau, Wohnblock, Bahnhof) bis zur Traufe und bei hohen Giebeln eine kurze Reihe darin; auf Häusern nur
  aus OSM an allen Wänden außer bei Garagen. Die Zufallszahlen hängen am Ort, getrennt von denen der Farben.
- Nachts leuchten 45 % der Fenster, immer dieselben (fest am Ort, eigenes Netz mit eigenem Material). Wie hell, folgt
  dem Sonnenstand (`windowGlow` in `sun.ts`): ab 2° Sonnenhöhe aus, bei −6° (bürgerliche Dämmerung) voll. Der Entwurf
  ließ alle Fenster gleich leuchten; einzelne dunkle Fenster sehen nach einer bewohnten Stadt aus.
- Fenster sind nur in der Nähe sichtbar: Abstand der Kamera zur Kachel höchstens doppelt `detailDistance` der
  Qualitätsstufe (niedrig 1000 m, mittel 1600 m, hoch 2200 m; im Entwurf 1300 m am Telefon, sonst 2100 m).
- Sonne und Fenster werden jetzt einmal je Minute nach der Uhr gestellt; vorher nur beim Start und bei Wetterwechsel.
- Ohne Grafikkarte startet die Engine in der Stufe niedrig statt mittel (`startLevel` in `quality.ts`, erkannt am Namen
  des Renderers: SwiftShader, llvmpipe, Basic Render Driver). Anlass: Mit den Fenstern liefen in Docker zwei
  Playwright-Tests in ihr Zeitlimit, weil jede Seite die Stadt in Software rendert und die parallelen Tests sich die
  CPU teilen. Unter künstlicher Last (10 Worker auf 5 Kernen, jeder Test zweimal) scheiterten vor den Fenstern 8 von 60
  Tests, mit Fenstern 18, mit Startstufe niedrig wieder 8. Echte Rechner ohne Grafikkarte profitieren genauso. Die
  Stufe steht für Tests im Attribut `data-quality` des Canvas.

## Deploy mit lftp statt FTP-Deploy-Action (Abweichung von Singoldtakt)

Der erste Deploy brach zweimal beim FTP-Upload ab (`ECONNRESET` am Datenkanal, später `Timeout when trying to open data
connection`), einmal nach Tausenden Dateien. Die FTP-Deploy-Action schreibt ihren Stand erst am Ende auf den Server;
jeder neue Versuch fing bei null an. Bei rund 5.700 Dateien kam der Deploy so nie durch.

`.github/workflows/deploy.yml` lädt jetzt mit `lftp mirror` über FTPS (Zertifikat geprüft, Passwort über die
Umgebung, nie auf der Kommandozeile), drei parallele Verbindungen, Wiederholungen bei Abbrüchen, drei Versuche je Lauf:
- `vendor/` und `public/build/` werden nach Größe verglichen (`--ignore-time`, nach jedem Checkout sind alle
  Zeitstempel neu). Ein abgebrochener Lauf setzt beim nächsten fort. Build-Dateien tragen einen Hash im Namen.
  `vendor/composer/` (Autoloader) geht immer ganz hoch. Restrisiko: eine Paketdatei, die sich ohne Größenänderung ändert.
- Der übrige Code (einige hundert Dateien) geht bei jedem Deploy ganz hoch, damit jede Änderung sicher ankommt.
- `public/build/.vite/` (Manifest und Entrypoints) geht immer ganz hoch. Beide Dateien tragen keinen Hash im Namen und
  bleiben gleich groß, wenn sich nur Hashes ändern; der Größenvergleich ließ sie liegen, und die Seite lud nach einem
  Deploy weiter das alte JavaScript (bemerkt am 22.12.2026: `/api/meta` nannte den neuen Build, das Layout war alt).
- Gelöscht wird auf dem Server nichts (`.env.local`, `var/` und die Sync-Datei der alten Action bleiben unberührt).
  Entfernte Dateien bleiben liegen, bis jemand sie per FTP löscht.

Die Ausschlussliste ist dieselbe wie zuvor. Geprüft hier: YAML gültig, das erzeugte lftp-Skript stimmt; lftp selbst
läuft erst in der Action (in der Sandbox nicht vorhanden).

Der erste Deploy mit lftp ist am 22.12.2026 durchgelaufen (Rückmeldung des Betreibers). Am selben Tag lieferten die
Cron-Endpunkte `live` und `daily`, von Hand aufgerufen, alle fünf Quellen; seitdem steht `WATCHDOG` auf `on`.

## Schnellerer Hook vor dem Push

Der Hook `pre-push` lief minutenlang, während Git die SSH-Verbindung zu GitHub schon offen hielt; am 22.12.2026 schloss
GitHub sie, bevor der Push begann (`Connection to github.com closed by remote host`), obwohl `make check` grün war.

- `make check` schreibt nach Erfolg den Tree von `HEAD` nach `var/check-passed`, aber nur bei sauberem Arbeitsbaum und
  nicht mit `LOCAL=1` (Ersatzchecks ohne Docker). Der Hook überspringt `make check`, wenn jeder gepushte Stand genau
  diesen Tree hat; commitlint läuft immer. Geprüft wird also weiterhin jeder Stand, nur nicht zweimal.
- In `make check` baut Vite einmal (`check-browser`: Build nach `frontend/e2e/.build`, darauf Playwright und Lighthouse)
  statt dreimal. Der getrennte Build in ein temporäres Verzeichnis (`make npm-build`) entfällt dort; es ist derselbe
  Build mit anderem Ziel.
- Lighthouse läuft in `make check` je Seite einmal statt dreimal (`LH_RUNS`). Die CI behält drei Läufe. Ein einzelner
  Lauf streut mehr; scheitert er knapp am Budget, `LH_RUNS=3 make check`.
- Nicht gemacht: Schritte parallel. Playwright und Lighthouse rendern die Stadt beide in Software und stören sich.

## Node-Container auf Debian statt Alpine

Die Tests der 3D-Stadt brauchen WebGL. Ohne Grafikkarte rendert Chromium es in Software (SwiftShader über ANGLE,
`frontend/playwright.config.ts`). Das Chromium aus Alpine bringt SwiftShader nicht mit; im Container fehlte WebGL, und
`make check` scheiterte an `e2e/city.spec.ts`. `docker/node/Dockerfile` nutzt deshalb `node:26-slim` (Debian) mit
Chromium aus Debian, dieselbe Kombination, mit der die Tests in der Arbeitsumgebung von Claude laufen. Die CI nimmt
weiter das Chromium von Playwright unter Ubuntu.

Nach dem Wechsel einmal das Image neu bauen und das Volume mit `node_modules` neu anlegen: Die nativen Bindings von
Alpine (musl) passen nicht zu Debian (glibc).

## Ansichten, Mein Haus und Tastatur (Phasen 6 und 7)

**Ansichten.** Ein Klick auf einen der vier Werte fliegt hin und zeigt in der Tafel oben links Wert, Erklärung, Quelle
und Stand (`components/stage/PlaceCard.tsx`). Die Quelle ist `source` des Blocks aus `/api/live`, der Stand sein
`updatedAt`; veraltete und fehlende Daten stehen als solche da. Die Erklärtexte stehen im Frontend und nennen nur, was
die Engine heute zeichnet. Beim Himmel seit Phase 5 auch Wolken, Regen, Schneefall, Nebel und Wind. Die Höhe des Turms
von St. Michael aus dem Entwurf steht nicht im Text, weil sie auf der Seite sonst nirgends belegt ist. Ein angeklicktes Haus geht der
Ansicht vor.

**Mein Haus.** Eigene Module und das gedrehte Dach liegen im selben Eintrag `singoldlive-home` wie die Adresse
(`solar` als Bits 1 Sonnenseite, 2 andere Seite; `roofTurned`), kein zweiter Schlüssel wie `singoldlive-daecher` im
Entwurf. Abweichend vom Entwurf gilt beides nur für das gemerkte Haus (Plan 5.3: „Wer sein Haus gemerkt hat“), nicht
für jedes angeklickte.
- Was das Dach zulässt, weiß nur die Engine (Dachflächen der geladenen Kachel). Sie meldet es als Ereignis `homeroof`
  am Canvas: taugliche Seiten (0 bis 2, nach derselben Wertung wie die Anlagen), ob schon eine Anlage aus `/api/plants`
  darauf liegt (dann keine eigenen Module) und ob das Dach geschätzt ist. Ohne WebGL und solange das Haus nicht geladen
  ist, bietet die Tafel keine Einstellungen an. Auf dem Telefon beginnt die Stadt am Bahnhof; der neue Knopf „Zeigen“
  am gemerkten Haus fliegt hin.
- Eigene Module: höchstens 28 je Seite wie im Entwurf, gleiches Material wie die Anlagen (leuchten also mit), ohne
  Leistung und in keinem Wert. Steht auf `/methodik` unter „Gezeichnet“ und „Mein Haus“.
- Dach drehen nur bei Häusern nur aus OSM mit Satteldach. Die Kachel wird im Worker neu gebaut (`turned` in der
  Anfrage), die alte bleibt stehen, bis die neue da ist. Bei LoD2 ist das Dach amtlich und bleibt.
- Telefon (23.12.2026, mit dem Betreiber abgestimmt): Die Tafel mit gemerktem Haus und Einstellungen füllte fast den
  ganzen Bildschirm. Unter `sm` stehen jetzt nur Adresse und Bedienung („Nicht mehr merken“, „Zeigen“, „Schließen“,
  Module, „Dach drehen“); Höhe, Quelle der Adresse und die Hinweise klappt „Details“ in der Adresszeile auf. Nach
  einem Treffer klappt das Suchfeld wieder zu. Kein Text entfällt, ab `sm` steht alles wie bisher. Gemessen in
  Playwright (Pixel 7, 412 × 839): Tafel 308 px hoch statt 514, geprüft in `frontend/e2e/city.spec.ts` (unter 42 % der
  Höhe). Abweichend vom Entwurf bleibt „Als mein Haus merken“ ungekürzt: Ein kürzerer sichtbarer Text hätte nicht mehr
  zum Namen des Knopfs gepasst. Nicht geprüft: echte Telefone und schmalere als 412 px; dort bricht die Knopfzeile um.

**Tastatur.** Die Engine hört selbst auf Tasten (`keyCommand` und `applyKey` in `engine/camera.ts`, getestet), statt
`listenToKeyEvents` der OrbitControls: Pfeile verschieben in Blickrichtung, Umschalt + Pfeile drehen und neigen, Plus
und Minus zoomen, Pos1 oder 0 zeigt die ganze Stadt, Eingabe oder Leertaste wählt das Haus in der Bildmitte. Tasten mit
Strg, Alt oder Cmd bleiben beim Browser, Tab verlässt die Stadt. Hat die Stadt per Tastatur den Fokus, stehen die
Belegung und ein Ring in der Bildmitte im Bild; die Belegung steht auch auf `/methodik`. Geprüft in
`frontend/e2e/a11y.spec.ts`. Tastenschritte springen ohne Kamerafahrt, auch ohne `prefers-reduced-motion`.

**Lizenzfragen (Phase 7).** Nicht aus dem Code zu klären, der Punkt im Plan bleibt offen: Die Antwort der DB auf die
Mail vom 22.12.2026 steht aus, den Wortlaut der Quellenangaben entscheidet der Betreiber. Entschieden am 30.12.2026
(Betreiber): Die Seite bleibt nicht kommerziell. Open-Meteo bleibt damit beim kostenlosen Zugang; ändert sich das,
braucht die Seite dort einen bezahlten. Der Wortlaut für LoD2 und ODbL steht seit demselben Tag fest (unten, „Wortlaut
der Quellenangaben“); offen bleibt nur die Antwort der DB.

## PWA mit Offline-Stadt (Phase 8)

Übernommen aus Singoldtakt (`vorlage/`): `public/sw.js`, `public/manifest.webmanifest`, `frontend/src/lib/serviceWorker.ts`
samt Test, `frontend/scripts/icons.mjs` mit `make icons`, die Zeilen in `public/.htaccess` (lagen schon seit Phase 0
dort). Ohne Push. Neu gegenüber der Vorlage:

- **Cache der Stadt.** `/city/*.bin` und das Standbild kommen erst aus dem Cache, `/city/*.json` (Manifest, Adressen)
  erst aus dem Netz. Die Kacheln tragen keine Version im Namen; meldet das Manifest eine neue `dataVersion`, leert der
  Service Worker den Cache der Stadt, bevor die Seite die Kacheln holt. Nach der jährlichen Aktualisierung ist also
  kein Eingriff nötig.
- **Schon nach dem ersten Besuch.** Die Vorlage füllt den Cache der Programmdateien erst beim zweiten Aufruf, weil der
  erste sie lädt, bevor der Service Worker läuft. Hier nennt die Seite ihm danach, was sie unter `/build` geladen hat
  (`cache-assets`); er trägt es aus dem HTTP-Cache nach.
- **Ganze Stadt nur für die installierte App.** Im Browser-Tab liegt im Cache, was der Besuch ohnehin geladen hat.
  Läuft die Seite als installierte App (`display-mode: standalone`, auf iOS `navigator.standalone`), holt der Service
  Worker alle Dateien aus `manifest.json` (rund 0,9 MB mit gzip). Grund: Ein Vorabladen bei jedem ersten Besuch
  sprengt das Budget von 1,4 MB für den ersten Blick (Plan Abschnitt 7, in Lighthouse geprüft), und wer nicht
  installiert, hat die Daten nicht bestellt. Das Standbild ist in der Liste nicht enthalten.
- **Alter Stand.** `/api/live` und die Daten im ersten HTML tragen jetzt `generatedAt`. Ist die Antwort älter als fünf
  Minuten (fünf ausgefallene Abrufe, `OUTDATED_AFTER_MS` in `frontend/src/lib/freshness.ts`), zeigt die Seite sie als
  alten Stand: Überschrift „Keine neuen Daten. Stand vom 22.12., 18:17 Uhr.“, die vier Werte bleiben stehen und sind
  als veraltet gekennzeichnet, Stadt und Listen verhalten sich wie bei veralteten Quellen nach 5.1 (kein Zug, Module
  neutral, Säulen grau, klarer Himmel). Die Überschrift nennt keine Ursache: Kein Netz und ein Server, der nicht
  antwortet, sind für die Seite nicht zu unterscheiden. Ein eigener Hinweis „Keine Verbindung“ wie bei Singoldtakt
  entfällt deshalb.
- Die Grenze von fünf Minuten ist keine Grenze aus 5.1: Dort ist die Quelle alt, hier die Antwort. Sie steht nur im
  Frontend und auf `/methodik`.
- Der Vergleich nutzt die Uhr des Geräts. Geht sie mehr als fünf Minuten vor, erscheint der alte Stand zu Unrecht;
  dieselbe Uhr stellt aber auch Sonne und Züge im Bild. Eine Antwort ohne `generatedAt` (aus einem Cache von vor der
  Umstellung) oder aus der Zukunft gilt als aktuell.
- Offline aus dem Cache steht für einen Augenblick die alte Überschrift aus dem HTML, bis React sie ersetzt.
- `/status` nennt den Zeitpunkt seiner Antwort schon im Text („Stand …“) und bleibt unverändert.
- Fixtures: `generatedAt` ist in `frontend/e2e/fixtures/live.json` von Hand ergänzt; der Testserver setzt es beim
  Ausliefern auf die Uhr des Rechners. Vitest stellt das Datum mit `fixtureClock()` auf den Zeitpunkt der Fixtures.
- Geprüft in `frontend/e2e/pwa.spec.ts` (Service Worker dort erlaubt, sonst gesperrt): installierbar, ohne Netz mit
  Stadt und altem Stand, Leeren bei neuer Version, ganze Stadt auf Nachricht. `public/sw.js` liegt außerhalb von Vite
  und zählt nicht in die Abdeckung von Vitest.
- Nicht geprüft: Installation und Offline-Start auf einem echten Telefon (iOS und Android), siehe „Offen für Thorsten“.

## Textfassung unter der Stadt nur noch ohne 3D sichtbar (22.12.2026)

Auf Wunsch des Betreibers endet die Startseite nach der Karte. Der Container mit „Nächste Züge“, „Ladesäulen“ und
„Gerade passiert“ bleibt im HTML (Plan Abschnitt 7: „stehen immer auch als Text im HTML“) und ist mit `sr-only` nur
noch für Screenreader da, solange die Stadt in 3D läuft. Sichtbar ist er weiter, wenn es kein WebGL gibt, die Engine
nicht startet oder den Kontext verliert (`onOff` von `CityView`), und wenn die Live-Daten nicht zu laden sind
(Fehlermeldung). Im Container steht nichts Fokussierbares, die Tastatur landet also nie auf Unsichtbarem.

Folge, bewusst in Kauf genommen: Mit 3D-Stadt sehen Sehende „Gerade passiert“ nicht mehr (Phase 6), und Gleis und
Verspätung der übernächsten Züge stehen nur noch im Bild und in der Ansicht „Bahnhof“. Ob die Ereignisse eine eigene
Tafel über der Stadt bekommen, ist offen. Nachtrag 30.12.2026: Sie haben eine, siehe „Karte ‚Gerade passiert‘“.

Dabei behoben: Zwei Züge derselben Art zur selben Minute (22.12.2026, 19:06 Uhr: BRB nach Kaufbeuren und BRB nach
Augsburg) bekamen in der Liste denselben React-Schlüssel. Ziel und Gleis gehören jetzt dazu, bei Ereignissen der Text.

## Backup und jährliche Aktualisierung (Phase 8, 22.12.2026)

**Datenbank-Backup.** Kein eigenes: all-inkl sichert die Datenbank (Entscheidung des Betreibers). Es gibt deshalb
weder einen Cron-Endpoint noch einen Workflow dafür.

**Jährliche Aktualisierung.** Der Ablauf steht in `docs/CITY-DATA.md`. Festgelegt dabei: Der neue OSM-Auszug kommt
erst nach `data/raw` und auf den Branch `daten-lod2`, der Workflow läuft danach ohne `overpass`. So baut er aus genau
den Dateien, gegen die lokal geprüft wurde. Die Prüfgrößen im Test und in Abschnitt 6 des Plans werden mit jedem neuen
Rohdatenstand nachgezogen; Nullpunkt, Ausschnitt, Budget des Startblicks und Bytegleichheit bleiben fest. Nicht aus
der Sandbox geprüft: der genaue Weg zum Download der LoD2-Kacheln auf www.geodaten.bayern.de.

## Große Dachanlagen und Klick auf eine Anlage (Phase 5, 22.12.2026)

Auf Wunsch des Betreibers („es fehlen die großen PV-Anlagen“). Befund mit den sieben Dachanlagen der echten Stichprobe
(`tests/Fixtures/sources/real-singoldstrom-plants.json`) auf den echten Kacheln: Jede Anlage lag auf genau einem
Gebäude, der Rest fiel weg. Demharter (237,3 kW an einer Koordinate) traf ein Gebäude mit zwei Dachflächen: 28 von 593
Modulen. Kern Liebers (331,2 kW): höchstens 242 von 829.

- **Überlauf.** `solarLayout` in `engine/solar.ts` legt den Rest einer Anlage (ab 50 Modulen, 20 kW) auf die nächsten
  Dächer bis 45 m um ihre Koordinate, mit mindestens 100 m² tauglicher Fläche und ohne eigene Anlage. Kleine Reste
  bleiben weg: Dort ist eher die gezeichnete Belegung zu knapp, als dass die Anlage über mehrere Häuser reicht.
- **Keine fremden Adressen.** Ohne weitere Regel landeten Module von Demharter (Mühlangerweg 2) auf Weberstraße 8
  und 15. Ein Nachbardach bekommt deshalb nur Module, wenn es keine Adresse hat oder eine mit dem Gebäude der Anlage
  teilt. Stichprobe: 2 430 Module vorher, 2 818 nachher, gewünscht 3 581; Demharter liegt auf fünf Gebäuden, Kern
  Liebers auf zwei. Was übrig bleibt, fällt weiter weg. Ob die Module wirklich auf diesen Dächern liegen, weiß
  niemand; es steht als gezeichnet auf `/methodik`.
- **Adressen früher geladen (Abweichung von Phase 2).** Die Regel braucht die Adressdateien (0,05 MB mit gzip). Die
  Seite lädt sie nach `/api/plants`, aber nur, wenn eine Dachanlage ab 20 kW dabei ist; mit den heutigen Daten also
  immer, nach dem Start der Stadt. Bis dahin liegt jede Anlage nur auf ihrem Gebäude.
- **Klick.** `buildingpick` trägt die Anlagen des Dachs mit (`plants`), die Tafel nennt je Anlage Name, Leistung und
  Monat der Inbetriebnahme, dazu „Quelle: Marktstammdatenregister. Lage und Zahl der Module sind gezeichnet.“ Fehlt
  ein Feld, fehlt es auch dort. Der Name ist der Betreibername als Text, wie ihn Singoldstrom einzeln ausweist.
- **Freiflächenanlagen: offen.** `/api/plants` liefert als Solar nur `pv-roof`. Solange Singoldstrom keine
  Freiflächenanlagen einzeln ausweist, zeichnet die Stadt keine (siehe „Offen für Thorsten“).

## Stämme und Pfosten aus dem Entwurf nachgetragen (Phase 3, 22.12.2026)

Beim Portieren der Geometrie fehlten zwei Dinge aus `starter/stadt.js`; dem Betreiber fielen sie auf.

- **Baumstämme.** Ein `InstancedMesh` je Kachel mit dem Zylinder des Entwurfs (Radius 0,35 bis 0,45, fünf Seiten,
  Farbe `#6B4F3A`, Höhe und Dicke nach der Baumgröße). Sichtbar nur bis `detailDistance` der Qualitätsstufe (500, 800,
  1 100 m), halb so weit wie die Fenster: In der Übersicht verdecken die Kronen sie, und jede Kachel spart einen
  Zeichenaufruf. Nicht nachgemessen: Bildrate auf echten Telefonen mit Stämmen (mit der Nachmessung zu Phase 1).
- **Pfosten unter Dächern ohne Wände** (Carports, Überdachungen, Bahnsteigdächer; Art `roofOnly`). Wie im Entwurf: bei
  amtlichen Modellen an bis zu sechs Ecken je Dachfläche (0,22 m dick, 6 % zur Mitte gerückt), bei Umrissen aus OSM an
  etwa sechs Ecken (0,4 m dick, 12 % zur Mitte). Wo die Pfosten wirklich stehen, ist nicht vermessen: gezeichnet.

## Ortsschilder aus OpenStreetMap (22.12.2026)

Auf Wunsch des Betreibers stehen Supermärkte, Schulen, Bäder und Sporthallen als Schilder in der Stadt, wie
„St. Michael“ und „Wasserturm“.

- **Quelle.** `scripts/city/places.py` wählt benannte Orte aus dem OSM-Auszug und schreibt `public/city/places-osm.json`
  (ODbL, eigene Datei, im Manifest unter `places`). Auswahl und Format stehen in `scripts/city/FORMAT.md`. Mit dem
  Auszug vom 22.12.2026: 2 Bäder, 4 Schulen, 2 Sporthallen, 8 Supermärkte. Die Kacheln sind bytegleich geblieben, nur
  das Manifest (`dataVersion`) und die neue Datei haben sich geändert. Gebaut lokal mit denselben Rohdaten wie auf
  `daten-lod2`, nicht über `build-city.yml`.
- **Markennamen als Text (Entscheidung des Betreibers).** Supermärkte tragen ihren Namen aus OpenStreetMap („Aldi
  Süd“, „REWE“). Die Regel in `CLAUDE.md` ist entsprechend gefasst: Logos und Markenfarben weiter nicht, Namen als
  Text auf Ortsschildern ja.
- **Regeln der Auswahl.** Nur Orte mit `name`. Gleiche Art und gleicher Name näher als 150 m sind ein Ort (die
  Sankt-Ulrich-Grundschule ist als zwei Gebäude eingetragen). Ein Gelände neben einem Gebäude derselben Art bekommt
  kein eigenes Schild („Sankt-Ulrich-Volksschule“ ist der Schulhof neben der Grundschule). Sporthallen sind
  `leisure=sports_hall` und Sportzentren mit Gebäude; Sportplätze ohne Halle zählen nicht.
- **Im Bild.** Die Engine lädt die Datei nach dem Start. Die Schilder stehen bis 1 600 m Abstand der Kamera (die festen
  bis 3 200 m oder immer), damit die Übersicht nicht zugeschildert ist; ein Klick fliegt hin. Die Höhe des Gebäudes
  steht nicht in der Datei, das Schild schwebt deshalb fest 16 m über dem Boden, bei Bädern 8 m.
- **Freibad.** Das feste Schild „Freibad“ aus dem Entwurf entfällt, an seiner Stelle steht „Freibad Singoldwelle“ aus
  OpenStreetMap. Lädt die Datei nicht, fehlt das Schild.
- **Eigene Ebene für Schilder.** Der `CSS2DRenderer` gibt jedem Schild einen `z-index` nach Abstand (1, 2, 3 …). Mit
  16 Schildern mehr lagen einige über den Tafeln (`z-10`) und fingen Klicks auf Suchtreffer ab (vier Playwright-Tests
  rot). Die Schicht der Schilder hat jetzt `z-index: 0` und damit eine eigene Ebene unter den Tafeln.
- **Erledigt am 26.12.2026** („Schilder und Überblick“): Lange Namen sind am Schild gekürzt, Schilder überdecken sich
  nicht mehr.
- **Offen.** Das Standbild ohne WebGL zeigt keine Schilder.

## Ortsschilder für Spielplätze (22.12.2026)

Auf Wunsch des Betreibers bekommt jeder Spielplatz ein Ortsschild.

- **Alle, auch ohne Namen.** Im OSM-Auszug vom 22.12.2026 stehen 21 Spielplätze (`leisure=playground`), nur 5 mit
  `name`. Anders als bei den übrigen Arten zählt deshalb auch ein Eintrag ohne Namen; in `places-osm.json` bleibt sein
  Name leer, die Engine schreibt die Art aufs Schild: „Spielplatz“. Das ist kein erfundener Name, sondern die Art des
  Orts; es steht so auf `/methodik`.
- **Namen wie eingetragen.** Auch „Tischtennis“, „Seniorenfitnessplatz“ und „Niedrigseilgarten“ sind in OpenStreetMap
  als Spielplatz eingetragen und stehen unverändert da.
- **Kein Zusammenfassen.** Spielplätze werden weder nach Name und Abstand zusammengelegt noch als Gelände weggelassen;
  mit den Regeln der übrigen Arten wären es 17 statt 21 gewesen. Einträge mit `access=private` oder `no` bekommen kein
  Schild (im Auszug gibt es keinen).
- **Im Bild.** Schild 8 m über dem Boden, sichtbar bis 800 m Abstand der Kamera (übrige Orte 1 600 m), damit 21
  Schilder mehr die Viertel nicht zuschildern.
- **Daten.** Lokal gebaut mit denselben Rohdaten wie auf `daten-lod2`; geändert haben sich nur `places-osm.json` und
  das Manifest.
- **Erledigt am 26.12.2026** („Schilder und Überblick“): Die Schilder der drei namenlosen Spielplätze, die rund 90 bis
  140 m auseinander liegen, überdecken sich nicht mehr; Spielplätze haben den niedrigsten Rang.

## Startseite auf dem Telefon: weniger Tafel, mehr Stadt (22.12.2026)

Auf dem iPhone verdeckten die Tafeln mehr als die Hälfte der Stadt. Entscheidung des Betreibers, nur unter 640 px
Breite (`sm`), der Desktop bleibt wie in der Vorlage:

- **Werte in einer Zeile.** Die vier Werte stehen nebeneinander, nur Bezeichnung und Zahl (15 px statt 21 px). Die
  Zeile darunter („BRB nach Buchloe, pünktlich“) war am Telefon ohnehin abgeschnitten; sie steht weiter in der Tafel
  des Orts nach dem Antippen und im Text für Screenreader. Passt ein Wert nicht, wird er mit „…“ gekürzt; bei 320 px
  Breite passen die Werte der Fixtures ungekürzt.
- **Keine Auswahl der Bildqualität.** Am Telefon gilt immer „automatisch“ (die Bildrate regelt die Stufe). „Nur Stadt“
  und, wo der Browser es kann, „Vollbild“ stehen in einer Zeile über den Werten.
- **Suche hinter der Lupe.** Neben der Uhr steht eine Lupe („Suche öffnen“); erst sie klappt das Suchfeld auf und setzt
  den Fokus hinein. Das erste HTML des Servers (`templates/_live_hero.html.twig`, `frontend/e2e/server.mjs`) trägt
  dasselbe Markup. Die Tafel „Mein Haus“ bleibt wie bisher sichtbar, sobald ein Haus gewählt oder gemerkt ist; der
  offene Punkt dazu (Phase 6) besteht weiter.
- **Zeitlimit dreier Tests.** Die Vitest-Fälle, die alle Kacheln lesen (`decode`, `geometry`, `solar`), haben 30 s statt
  5 s: Unter Coverage in Docker brauchten zwei davon über 5 s, und `make check` brach beim Push ab.


## Regenradar (Phase 9, 23.12.2026)

Auftrag des Betreibers (`data/raw/regen/AUFTRAG.md`), umgesetzt auf dem Branch `feat/rain-radar`.

- **Bright Sky statt Rohdateien des DWD.** Die Rohdateien decken ganz Deutschland ab und kommen alle fünf Minuten
  als Archiv im Binärformat; dafür müsste auf dem Hosting (nur PHP, kein SSH) ein eigener Leser samt Projektion
  entstehen und laufen. Bright Sky liefert denselben Datensatz als JSON für einen Ausschnitt. Preis: eine weitere Stelle, die ausfallen kann. Deshalb ist das
  Radar keine Pflichtquelle.
- **Rückfall auf Open-Meteo.** Ist das Radar älter als 20 Minuten, nicht lesbar oder fehlt für jetzt ein Bild (Lücke
  über zehn Minuten), gilt für Bild, Wert, Überschrift und Ereignisse wieder das Wettermodell, wie vor dem Radar.
  `/api/status` bleibt bei 200.
- **Eine Wahrheit, mit Folge.** Solange das Radar frisch ist, entscheidet es allein. Meldet Open-Meteo leichten
  Schneefall, das Radar aber weniger als 0,25 mm je Stunde, schneit es auf der Seite nicht. Das ist gewollt (kein
  Widerspruch zwischen Bild und Text), kann bei feinem Schnee aber falsch sein; `/methodik` nennt die Grenze.
- **Art des Niederschlags.** Schnee, wenn Open-Meteo Schneefall meldet oder die Temperatur höchstens 0 °C beträgt,
  sonst Regen. Die Grenze 0 °C ist eine eigene Festlegung. Ohne frisches Wetter heißt es „Niederschlag“, im Bild
  fällt dann Regen.
- **Lage im Raster.** Bilinear aus den vier Ecken, aber in der Ebene der Projektion (polarstereografisch), nicht in
  Länge und Breite: In Grad läge die Stadt bei Zeile 40,03 statt 40,17. Die Antwort wird verworfen, wenn die so
  gerechnete Lage der Stadt mehr als eine halbe Zelle von `latlon_position` abweicht.
- **Stufen.** Sieben Stufen ab 0,25, 1, 2,5, 5, 10, 25 und 50 mm je Stunde, eigene Festlegung. „Leicht“ unter 2,5,
  „stark“ ab 10 mm je Stunde; stark deckt sich mit der bisherigen Regel (2,5 mm in der Viertelstunde).
- **Hysterese.** Ein Wechsel zwischen trocken und nass braucht zwei Bilder nacheinander und zählt ab dem ersten. Das
  letzte Bild allein beginnt nichts.
- **Überschrift.** Die neue Regel steht auf Rang 4; Solar, Ladesäulen und Tageszeit rücken auf 5 bis 7 (`rule` in
  `/api/live`).
- **„40 km“ und „80 × 80 km“: Wortlaut des Auftrags, genaue Zahl auf `/methodik`.** Die Seite schreibt wie im
  Auftrag „Kein Niederschlag im Umkreis von 40 km.“; 40 km ist der Umkreis der Abfrage (`distance=40000`). Das Raster
  dazu hat 81 Zellen von rund 0,935 km, also etwa 76 km Kantenlänge statt 80; von der Stadtmitte zum nächsten Rand
  sind es rund 37 km (gerechnet aus den Ecken, `reachKm`, mit Test), in die Ecken mehr. `/methodik` nennt beide
  Zahlen. Offen für den Betreiber: ob der Satz bei „40 km“ bleiben soll oder „etwa 37 km“ nennen soll.
- **Abweichung: Norden oben, ungefähr.** Die Karte zeichnet das Raster, wie es kommt. Es ist gegen Norden um weniger
  als ein Grad gedreht; die Orte liegen trotzdem richtig, weil sie über dieselbe Umrechnung auf die Karte kommen.
- **Karte.** SVG, ein Pfad je Stufe. Ein Blauton von dunkel (schwach) nach hell (stark) auf der dunklen Tafel, die
  Stufen unterscheiden sich allein in der Helligkeit (geprüft auf Abstand der Stufen und Kontrast zur Tafel). Kein
  Zeigen auf einzelne Zellen; der Satz über der Karte nennt Fläche, Seite, stärkste Stufe und die Stufe über der Stadt.
  Die Koordinaten von Augsburg (Rathausplatz) und Landsberg am Lech (Hauptplatz) stehen im Code, auf rund einen
  Kilometer genau.
- **Bild.** Tropfen und Flocken lesen ihre Dichte aus einer Textur von 16 × 16 Punkten über Stadt und Rand; dafür
  gibt es keine zusätzlichen Zeichenaufrufe. Die Regenschleier sind ein einziges Netz. Gemessen im Test-Chromium
  (SwiftShader, Stufe „niedrig“, Desktop, Regen über der ganzen Stadt): 168 Zeichenaufrufe ohne Radar, 170 mit; der
  Abstand zweier Bilder lag in beiden Fällen bei 16 ms im Median (95 %: 21 bis 23 ms). Auf einem echten Gerät ist das
  nicht gemessen.
- **Nasse Straßen: nicht gebaut.** Der Auftrag wollte sie nur, wenn sie nichts kosten. Die Straßen teilen ihr Material
  mit anderen Flächen; ein eigener Zustand je Stelle hätte einen eigenen Shader gebraucht.
- **Kein Test geht ins Netz.** Im Testmodus beantwortet `tests/Support/NoNetwork.php` jeden nicht gemockten Aufruf mit
  einem Fehler; `ApiTest::testNoTestReachesTheNet` prüft den Wächter selbst.

Offen für den Betreiber:

- **Erledigt am 29.12.2026: echte Antwort von Bright Sky.** Der Betreiber hat `make samples` ausgeführt (13:44 Uhr
  UTC), die Antwort liegt unverändert in `tests/Fixtures/sources/real-brightsky-radar.json`. Schachtelung von
  `geometry` (flache Liste, vier Ecken ab Nordwesten) und `bbox` (oben, links, unten, rechts) stimmen mit dem überein,
  was `BrightSkyGeometry` liest. **Ein Fehler gefunden:** `latlon_position` zählt ab der Mitte der ersten Zelle, die
  Ecken spannen die Außenkanten auf. Die Stadt liegt nach den Ecken bei 40,316/40,665, Bright Sky nennt
  39,816/40,167. Die Prüfung verglich beide Zahlen direkt mit einer Toleranz von 0,5 Zellen und bestand damit nur um
  0,0005 Zellen; eine andere Rundung hätte jede Antwort verworfen („Regenradar veraltet“). Sie zieht jetzt die halbe
  Zelle ab (`BrightSkyGeometry::CELL_MIDDLE`), die Abweichung ist 0,0005 und 0,002 Zellen. Am Bild ändert sich
  nichts: Gezeichnet wurde schon immer nach den Ecken. Die selbst gebauten Ecken in `BuiltRadar` liegen eine halbe
  Zelle neben den echten und bleiben so (sonst verschöbe sich jede gebaute Front um eine Spalte); Tests zur Lage
  nutzen die echte Antwort. Ursprünglicher Punkt: Die Sandbox kam nicht ins Netz (HTTP 403 am Proxy). Alle Radar-Antworten der
  Tests sind selbst gebaut (`tests/Support/BuiltRadar.php`, `frontend/e2e/fixtures/radar-front.json`) und so
  gekennzeichnet. Bitte einmal `make samples` ausführen und `var/samples/real-brightsky-radar.json` ansehen: Stimmen
  die Schachtelung von `geometry` und `bbox`, die Reihenfolge der Ecken und `latlon_position` mit dem überein, was
  `BrightSkyGeometry` liest? Der Client verwirft eine Antwort, deren Lage nicht passt, und die Seite fällt dann auf
  Open-Meteo zurück; ein Fehler dort zeigt sich also als „Regenradar veraltet“ auf `/status`, nicht als falsches Bild.
- **`live.json` der E2E-Tests** hat noch keinen Block `rain` (die Datei wird nicht von Hand ergänzt); die Tests zur
  Front bauen ihn selbst.
- **Cron.** Das Radar hängt am bestehenden Aufruf `/api/internal/cron/live` und ist alle fünf Minuten fällig; läuft
  der Cron bei all-inkl seltener, altert das Radar entsprechend.
- **Bilder der Front** sind nur mit Software-Grafik angesehen; Schleier und Tropfen auf einem echten Telefon ansehen.

## Menü statt Fußzeile (23.12.2026)

Inhalt und Größe des Menüs sind seit dem 26.12.2026 anders, siehe „Seite ‚Über das Projekt‘ und kleines Menü“.

Auf Wunsch des Betreibers gibt es keine Fußzeile mehr; unter der Stadt kam sonst eine weiße Fläche. Abweichung vom Plan
(Phase 7, „Footer mit allen Quellen“; Abschnitte 3 und 4 nennen den Footer als Ort der Quellen) und von der bisherigen
Regel in `CLAUDE.md`, die deshalb jetzt das Menü nennt.

- **Ort.** Ein Knopf mit drei Strichen oben rechts: auf der Startseite neben „Vollbild“, auf dem Telefon in der Tafel
  neben der Uhr, auf den Unterseiten in der Kopfzeile (`frontend/src/components/layout/Menu.tsx`). „Nur Stadt“ blendet
  ihn mit aus.
- **Inhalt.** Methodik, Status, Impressum, Datenschutz, darunter wortgleich der Text der alten Fußzeile: alle Quellen
  und „Kein Angebot der Bahn, der BRB oder der Stadt“. Der Text steht immer im HTML, sichtbar erst nach dem Klick.
- **Was sichtbar bleibt.** Die Quellenzeile unter den Werten (OpenStreetMap, Bayerische Vermessungsverwaltung) steht
  weiter ohne Klick da. Alle anderen Quellen sind auf der Startseite erst im Menü zu lesen; ob das für jede Lizenz
  reicht, gehört zu den offenen Lizenzfragen (Plan Abschnitt 10).
- **Bedienung.** Escape schließt und gibt den Fokus an den Knopf zurück, ein Klick daneben schließt. axe prüft jede
  Seite mit offenem Menü.

## Wege zu Fuß und mit dem Rad (23.12.2026)

Auftrag `data/raw/route/AUFTRAG.md`. Zwei Häuser oder Orte wählen, den Weg in der Stadt sehen, Länge und Dauer lesen;
„Zum Bahnhof“ sagt, wann man losgehen muss.

- **Kein Auto.** Verkehrslage, Baustellen und Abbiegeverbote sind nicht verlässlich bekannt, und der Plan schließt
  Straßenverkehr aus (Abschnitt 1, Nicht-Ziele). Eine Dauer mit dem Auto wäre erfunden.
- **Kein fremder Routendienst, kein Server.** Adressen und Routen verlassen das Gerät nie und stehen nicht in der URL.
  Das Netz (`public/city/osm/paths.bin`, 85 kB nach gzip) lädt erst mit der Routenplanung, A* läuft im Browser
  (`frontend/src/engine/route/`). Playwright prüft das Netzwerkprotokoll (`e2e/route.spec.ts`).
- **Netz.** `scripts/city/paths.py`: Linien mit `highway`, ohne `proposed`, `construction`, `platform` und Flächen.
  Knoten an Kreuzungen, Enden, Bahnübergängen und wo sich Merkmale eines Weges ändern (sonst hätte eine Kante zwei
  Beläge). Behalten wird der größte zusammenhängende Teil des öffentlichen Fußnetzes mit allem, was daran hängt.
  Prüfgrößen: 10 517 Knoten zu Fuß (Auftrag 10 589), 4 381 mit Grad ≠ 2 (4 398), 274,8 km (277), größter Teil 98,1 %.
  Die Zahlen des Auftrags stimmen auf unter 1 % nur ohne die privaten Wege; deshalb zählen die Prüfgrößen das
  öffentliche Fußnetz.
- **Zugang.** `foot` bzw. `bicycle` vor `access`. `no`, `use_sidepath`, `agricultural`, `forestry` sperren; `private`
  bleibt im Netz mit Merkmal; `dismount` heißt schieben (Rad im Schritttempo). Fußwege, Fußgängerzonen und Treppen nur
  mit `bicycle`; `path` ist fürs Rad offen, wenn nichts anderes eingetragen ist (deutsche Voreinstellung in OSM).
  Radwege ohne `foot` nicht zu Fuß. Treppen nie mit dem Rad, auch wenn `bicycle` es erlaubt.
- **Private Zufahrten** (1 676 im Netz) nur am Anfang oder Ende: Die Suche kennt drei Phasen (bisher nur privat,
  öffentlich, wieder privat); aus der letzten führt keine Kante zurück ins Öffentliche. Der Anfang darf aus mehreren
  privaten Wegen bestehen (Zufahrt an einer Privatstraße).
- **Start und Ziel** hängen am nächsten Punkt einer Kante, nicht am nächsten Knoten; von dort gerade zum Haus (diese
  Stücke zählen zur Länge). Liegt ein Punkt weiter als 150 m vom Netz, steht „außerhalb des Wegenetzes“: Der Auszug
  endet am Stadtrand.
- **Tempo und Vorlieben** (`engine/route/config.ts`), angenommen: 4,8 km/h zu Fuß, 15 km/h mit dem Rad, Treppen halb
  so schnell, 30 s am Bahnübergang. Unbeleuchtete und unbefestigte Wege kosten etwas mehr Zeit; der so gewählte Weg
  darf höchstens 15 % länger sein als der schnellste, sonst gilt der schnellste.
- **Bahnhof.** Ziel ist der Bahnsteig: der Wegpunkt auf dem Bahnsteig (OSM `railway=platform`, `ref`), der seiner
  Mitte am nächsten liegt. Gleis 3 (Augsburg) und 2 liegen auf der Insel, erreichbar nur durch die Unterführung.
  Gerechnet wird mit der planmäßigen Abfahrt und 3 Minuten Puffer, Losgehzeit auf die Minute abgerundet. Verspätungen
  stehen nur daneben, weil sie schrumpfen können; ausgefallene Züge zählen nicht. Bei veralteten Zugdaten gibt es keine
  Empfehlung. Fehlt in den Abfahrten ein erreichbarer Zug, steht das so da (keine Fahrplanannahme).
- **Bahnübergang.** Führt die Route über einen Knoten mit `railway=level_crossing`, steht „über den Bahnübergang,
  Schranke möglich“. Keine Prognose der Schranke.
- **Oberfläche.** Keine neue Tafel: Die Routenplanung steht in der Tafel oben links. Am Telefon klappt die
  Wegbeschreibung erst auf (für Screenreader steht sie immer da), und das gewählte Haus der Suche klappt zu.
- **Engine.** Rechnen in `engine/route/draw.ts` (Band, Blick, Figur; getestet), Zeichnen in `engine/webgl/RouteLayer.ts`
  (von der Abdeckung ausgenommen wie der übrige WebGL-Teil, geprüft mit Playwright). Das Band ist 6 m breit, damit es
  auch in der Übersicht zu sehen ist. Der Blick rückt die Route aus der Tafel heraus. Das Band folgt dem Gelände
  (`groundAt` aus `groundModel.ts`).
- **Vom Betreiber geprüft (28.12.2026):** mehrere Routen aus Ortskenntnis ausprobiert, sie passen.

## Hauskarte für Desktop und Telefon (24.12.2026)

Auftrag `data/raw/hauskarte/AUFTRAG.md`, Entwurf https://claude.ai/artifact/6TBgYEHKKHEH84s6AHi6Fy. Umgesetzt wie in
docs/DESIGN.md, Abschnitt „Hauskarte“. Abgelöst sind `HouseFinder`, `PickedHouse`, `RoutePlanner` und `RouteButtons`
(auch die Einträge oben zu „Details“, „Zeigen“ und zur Tafel oben links).

- **Kurze Überschrift vom Server.** Jede Regel schreibt `short` selbst (`Headline`, `/api/live` → `headline.short`);
  ältere Schnappschüsse ohne Kurzform zeigen den langen Text. Der Browser kürzt nichts. Fehlt `short` (alte Antwort aus
  dem Cache), steht der lange Text, dann ohne doppelte Spans im `h1`. Die Fixture der e2e-Tests stammt aus der Zeit vor
  `short`; die Bildschirmfotos zeigen deshalb auch in der kurzen Form „Es schneit in Schwabmünchen.“.
- **Gemerktes Haus beim Laden.** Früher stand das gemerkte Haus nach jedem Laden in der Tafel. Jetzt bleibt die große
  Überschrift stehen („ohne gewähltes Haus große Überschrift“); das Haus öffnet das Schild „Mein Haus“ in der Stadt
  oder die Suche. Einträge im `localStorage` bleiben lesbar (gleicher Schlüssel, gleiche Felder).
- **Rückgängig.** Der Hinweis lautet „Nicht mehr gemerkt“ beim Vergessen und „‹alte Adresse› nicht mehr gemerkt“, wenn
  ein anderes Haus gemerkt wird; der Entwurf zeigt nur den ersten Fall. Der alte Eintrag liegt die acht Sekunden nur im
  Zustand der Seite.
- **Merken nur mit Adresse.** Häuser ohne Adresse haben keinen Stern: Der Eintrag braucht Straße und Nummer.
- **Klick daneben** schließt das Haus in der Startansicht wie bisher; in „Anderer Weg“ füllt ein Klick auf ein Haus das
  leere, sonst das aktive Feld. Das aktive Feld trägt einen dickeren Rand, nicht nur eine andere Farbe.
- **Ort aus der Suche.** Ein Ort öffnet eine Karte „Weg“ mit Nach = Ort und Von = gemerktes Haus (falls vorhanden); im
  Entwurf nicht gezeigt.
- **Zum Bahnhof.** „Richtung Süden“ schaltet zum anderen Bahnsteig und heißt dann „Richtung Augsburg“. Bei veralteten
  Zugdaten steht „Die Zugdaten sind veraltet: keine Zeit zum Losgehen, nur Weg und Dauer.“ Die Wegbeschreibung ist am
  Desktop wie am Telefon zugeklappt (für Screenreader immer da) und rollt aufgeklappt mit der Tastatur.
- **Kamera.** Die Ränder misst die Seite (Kopf, Karte, Werte); breite Leisten zählen oben oder unten, schmale Tafeln
  links oder rechts. Weil die Karte erst nach dem Start der Fahrt steht, rechnet die Engine das Ziel nach, wenn sich
  die Ränder in den ersten 2,5 s ändern. Ein Klick in die Stadt behält Abstand und Richtung, Suche und Schild fliegen
  auf den Blick eines Hauses. Die Eingabetaste wählt in der Mitte des freien Teils, dort steht die Marke.
- **Abdeckung.** Keine neue Ausnahme: `Engine.ts` und `Landmarks.ts` gehören zum WebGL-Teil, die Rechnung
  (`freeInsets`, `framedView`, `coveredShare`) ist getestet.
- **Bildschirmfotos** (`e2e/house-card.spec.ts`, vier Ansichten in 390 × 844, 360 × 640, 844 × 390 und 1440 × 900)
  neben den Entwurf gelegt. Den Entwurf zeichnet ein kleiner Renderer ohne `support.js` (wertet `{{ }}`, `sc-if` und
  `sc-for` der `.dc.html` aus, Schriften aus dem eigenen Build, Stadt als graue Fläche); Telefon-Entwurf für 390 × 844
  und 360 × 640, Desktop-Entwurf für 1440 × 900 und das Querformat. Gleich sind Aufbau, Maße, Farben, Texte und
  Reihenfolge. Abweichungen:
  - Kurze Überschrift: Die e2e-Fixture hat noch kein `short`, darum steht in den Fotos der lange Text.
  - Startansicht: Das Foto zeigt ein fremdes Haus, darum ohne Stern-Füllung und ohne „Solarmodule“ („Anderer Weg“
    nimmt die ganze Breite, wie verlangt); der Entwurf zeigt das gemerkte Haus.
  - Solarmodule: Das Testhaus (Altmühlstraße 6) hat nur eine sonnige Dachseite, darum nur „Keine“ und „Sonnenseite“,
    dazu „Dach drehen“ (geschätztes Dach) als breiter Knopf; der Entwurf zeigt vier Seiten.
  - Zum Bahnhof: Ist die Zeile zu eng, rutscht die Dauer unter „Los um … Uhr“; im Entwurf bricht bei 360 px die
    Uhrzeit. Das Ziel heißt wie in den Abfahrten („Augsburg Hbf“).
  - Anderer Weg: Unter den Feldern steht ein Hinweis, solange das Ziel fehlt; die Suchfelder zeigen das ×
    des Browsers zum Leeren. Am Telefon gibt es keinen eigenen Entwurf für diese Ansicht.
  - Querformat 844 × 390: Im Entwurf überdeckt die Werteleiste die Karte; die Umsetzung blendet die Werte bei offener
    Karte aus, die Karte rollt ab 250 px Höhe. Eine lange Route reicht bis an den rechten Rand.
  - Quellenzeile: „Gebäude und Adressen“; bei einer Adresse aus OSM „Karte und Adresse © OpenStreetMap-Mitwirkende“.
    Am Telefon wird sie dadurch dreizeilig.
  - Am Bahnhof überdeckt das Schild „Bahnsteig“ der Route das Ortsschild „Bahnhof“ teilweise (schon vor der Hauskarte so).
- **Höhenzeile.** Stern und × ragen über die Zeile der Überschrift hinaus (44 px Tippfläche), die Höhe darunter hat
  die ganze Breite: Auch „Mein Haus · etwa 5,7 m hoch (geschätzt)“ bleibt einzeilig. Gemessen mit dem geschätzten Haus:
  Desktop 196 px, Telefon 255 px; mit dem vermessenen Haus 196 px und 239 px.
- **Offen für den Betreiber:** am echten Telefon Wischen, Bildschirmtastatur bei „Anderer Weg“ und die Kurzformen der
  Überschrift ansehen.

## Bushaltestellen aus zwei Quellen (24.12.2026)

Auftrag `data/raw/avv/AUFTRAG.md`, Branch `feat/bus-stops`.

- **Warum zwei Quellen.** Die Linien in OpenStreetMap sind veraltet: 711 und 720 fehlen als Strecken (nur als
  `route_ref` am Schulzentrum), dafür stehen dort noch „Rufbus 709“, 705, 721 und 731. Lage, Name, Wartehäuschen und
  Bank sind in OpenStreetMap dagegen genauer als im Fahrplan, der nur einen Punkt je Steig kennt. Deshalb Lage aus
  OSM (`stops-osm.json`, ODbL), Linien aus dem Fahrplan des AVV (`stops-avv.json`, CC BY 4.0). Die Dateien bleiben
  getrennt, der Browser verbindet sie über die Haltestellennummer. Nur bei einer OSM-Haltestelle ohne Nummer schreibt
  der Build die OSM-Id in den Eintrag des AVV (Feld `osm`, über gleichen Namen und höchstens 60 m); das ist ein
  Verweis, keine Übernahme von Daten. OSM-Linien stehen nur im Prüfbericht.
- **Auswahl der Schilder im Build.** `stops-osm.json` enthält mit Fahrplan nur Haltestellen, an denen laut Fahrplan
  eine Linie fährt (oder die in `CONFIRMED_WITHOUT_LINES` bestätigt sind). Ohne Fahrplan stehen alle benannten
  Haltestellen darin, ohne Linien. Lerchenstraße und Fellhornstraße haben im Fahrplan keine Linie und bekommen kein
  Schild (offen für den Betreiber).
- **Haltestellen nur im Fahrplan** (Wunsch des Betreibers, 24.12.2026). Schulbusschleife Wertachau, Gewerbegebiet
  Nord, Breitlehenstraße Mitte, Römerstraße und Breitweg fehlen in OpenStreetMap, haben laut Fahrplan aber Linien. Der
  Browser zeigt jede solche Haltestelle an ihrer Lage laut Fahrplan (Mittel der Steige in `stops-avv.json`); die Karte
  nennt als Quelle der Lage den Fahrplan, Wartehäuschen und Bank sind unbekannt. `stops-osm.json` bleibt reines OSM.
  Der OSM-Steig „Schulzentrum“ (Knoten 1212492577) liegt 21 m neben Breitweg laut Fahrplan; er bleibt außerhalb des
  Mittels am Schulzentrum, der Prüfbericht nennt ihn bei Breitweg. In OSM gehört er vermutlich umbenannt.
- **Steig weit weg.** Ein Steig über 150 m vom Median der übrigen zählt nicht ins Mittel, außer der Fahrplan führt
  seinen Steig (gleiche `ref:IFOPT`) höchstens 25 m daneben; so verlangt es der Auftrag („Lage mit dem Fahrplan
  vergleichen, sonst nicht ins Mittel nehmen“). „Altes Rathaus“ B (Knoten 8894708745) bestätigt der Fahrplan (4 m
  daneben): Er zählt mit, das Schild steht damit bei (−342, −269) statt (−333, −208), also rund 60 m weiter nördlich
  als an der Kreuzung. Der Steig „Schulzentrum“ (Knoten 1212492577, `de:09772:7211:0:A`) liegt dort, wo der Fahrplan
  „Breitweg“ und „Schulzentrum I“ führt, 120 m neben dem Steig A des Fahrplans: Er bleibt draußen. Beides steht im
  Prüfbericht. Offen für den Betreiber: Steht das Schild am Alten Rathaus so richtig, oder soll B ein eigenes bekommen?
- **Wartehäuschen und Bank.** `yes`, wenn jeder Steig eines hat; `some`, wenn nur manche (Karte: „Wartehäuschen nicht
  an jedem Steig“). Barrierefreiheit nur, wenn alle Steige dasselbe sagen; im jetzigen Auszug trifft das auf keine
  Haltestelle zu, die Karte nennt sie deshalb nirgends.
- **Schultage.** Der Feed hat kein Feld dafür. Fahrten mit `+ss` in der `service_id` gelten als „nur an Schultagen“;
  das passt zu den Herbstferien 2025 (3. bis 7. November ohne diese Fahrten, Test mit den Rohdaten). Annahme, steht im
  Prüfbericht zur Bestätigung.
- **Ziele.** Häufigstes zuerst, gewichtet mit den Verkehrstagen der Fahrten; Abkürzungen des AVV („Hbf“, „Schwabm.“,
  „…str.“) ausgeschrieben, die Liste in `scripts/city/gtfs.py` und im Prüfbericht. Ein Halt, an dem man nur
  aussteigen darf, und der Endhalt zählen nicht.
- **Gültigkeit.** Erster bis letzter Verkehrstag des Feeds. Die Datei vom Betreiber (`data/raw/avv/GTFS_AVV.zip`) gilt vom
  15.12.2024 bis 31.12.2025 und ist abgelaufen: Die Seite zeigt „Fahrplan abgelaufen“, `/api/status` einen Hinweis
  (`notices`), weiter mit 200. **Offen für den Betreiber:** den Fahrplan ab 13.12.2026 besorgen und neu einlesen.
- **Rufbus AktiVVo** in `config/packages/singoldlive.yaml` (`app.rufbus`), geliefert über `/api/meta`. Buchungslink
  `https://www.avv-augsburg.de/aktivvo-buchung` laut Seite des AVV zum Gebiet Schwabmünchen. Feiertage kennt die Seite
  nicht; an Werktagen steht deshalb „an Feiertagen 7 bis 24 Uhr“ dabei, statt einen Feiertagskalender zu pflegen. Die
  eigenen Haltepunkte des AktiVVo fehlen in beiden Quellen und sind auf `/methodik` als Lücke genannt.
- **Gelände.** Der Auftrag setzt `feat/terrain` voraus. `feat/bus-stops` kam zuerst nach `main`; beim anschließenden
  Merge von `feat/terrain` (24.12.2026) stehen die Masten auf `this.height` der Engine, also auf dem Gelände (`heightAt`).
  Die Bushaltestellen laden erst nach dem Gelände.
- **Schilder.** Masten und Schilder sind zwei `InstancedMesh`, zusammen zwei Zeichenaufrufe (`data-bus-stop-calls`).
  Name ab 1600 m Abstand wie die Orte, sonst nur das Zeichen. Wo ein festes Ortsschild gleichen Namens näher als
  120 m steht (Bahnhof), trägt der Mast nur das Zeichen, seitlich versetzt; das Zugschild bleibt frei (e2e).
- **Abdeckung.** Keine neue Ausnahme: `webgl/BusStops.ts` gehört zum ausgenommenen WebGL-Teil, die Rechnung steht in
  `engine/busStops.ts` (getestet).
- **Fixtures.** Das GTFS in `scripts/city/tests/fixtures/gtfs` ist selbst gebaut (README dort). `e2e/fixtures/meta.json`
  ist eine echte Antwort des eigenen Backends. Die e2e-Tests ändern für die Karte mit Linien nur die Gültigkeit des
  echten Fahrplans und sagen das.

## Gelände für alle (Auftrag vom 23.12.2026)

**Entscheidung des Betreibers gegen die Empfehlung.** Der Versuch (`docs/spikes/terrain.md`) riet ab: Bei 1:1 sieht man
die zehn Meter Stufe kaum, dafür fast doppelt so viele Dreiecke und geratene Höhen an Fluss und Gleisen. Thorsten hat am
23.12.2026 entschieden, das Gelände trotzdem allen zu zeigen. Umgesetzt nach `data/raw/gelaende-live/AUFTRAG.md`.

- **Raster bleibt reines LoD2.** `terrain/lod2-terrain.dat` enthält nur Bodenhöhen der LoD2-Gebäude (CC BY 4.0) und steht
  im Manifest unter `terrain` mit Pfad, Prüfsumme, Größe, Lizenz und Bearbeitungsvermerk; `build.py` baut es mit. Gleise
  und Wasserläufe stammen aus OpenStreetMap (ODbL); damit die Lizenzen getrennt bleiben, formt erst der Browser das
  Raster (`engine/groundModel.ts`). Neu ist dafür `osm/water.bin` (ganze Wasserläufe in Fließrichtung, ungeschnitten).
- **Eine Bodenhöhe.** Der Hauptthread formt einmal (rund 60 ms in Node) und schickt das Ergebnis an den Worker der
  Kacheln (Nachricht `ground`); beide rechnen mit `heightAt` auf demselben Netz. Lädt das Raster nicht, bekommt der
  Worker `null`, die Stadt bleibt flach und voll bedienbar (`data-terrain` am Canvas: `on`, `flat`, `failed`).
- **Gleise.** Gleishöhe entlang des östlichen Zugwegs alle 10 m, gleitendes Mittel über ±200 m, dann untere und obere
  Hülle mit höchstens 1 % Steigung und deren Mittel. Bis 14 m neben einem Gleis liegt das Raster genau darauf, bis 45 m
  geht es über. Das zweite Gleis nimmt dieselbe Höhe, damit Bahnsteige dazwischen eben liegen. Bis zu 3,9 m weicht die
  Gleishöhe vom Raster ab (Damm oder Einschnitt; das Raster ist dort ohnehin geraten). Unterführungen bleiben
  geschlossen: Wo ein Bach unter der Bahn durchgeht, gewinnt das Gleis.
- **Züge** stehen im Raster auf genau dem gezeichneten Boden, jenseits davon (die Zugwege reichen über die Stadt hinaus)
  auf der Gleishöhe. Abweichung vom Auftrag „auf diese Höhe“: Die Vereinfachung (unten) verschiebt den Boden um bis zu
  20 cm gegen die Gleishöhe; ein Wagen auf der reinen Gleishöhe lag dadurch stellenweise 4 cm im Boden. Wagen neigen
  sich mit dem Gleis.
- **Wasser.** Je Lauf Stützpunkte alle 5 m, Spiegel am tiefsten Boden quer (Mitte und Ufer), nie höher als davor;
  Läufe, die am Ende eines anderen beginnen, setzen dessen Spiegel fort. Das Bett liegt 20 cm unter dem Spiegel,
  2 m über die Ufer hinaus, 14 m Übergang. Wasserflächen an einem Lauf (Wertach) nehmen je Ecke dessen Spiegel,
  Teiche bleiben waagerecht über dem höchsten Boden.
- **Leistung: ebene Blöcke.** Zellen, deren Knoten auf 10 cm in der Fläche eines größeren Blocks liegen (1 bis 32
  Zellen, Vierer-Baum), werden ein Block mit zwei Dreiecken; Ecken kleiner Blöcke auf der Kante eines größeren werden
  auf diese Kante gelegt, damit keine Ritzen entstehen. Dadurch weicht der Boden höchstens 20 cm (2 × 10 cm) vom Raster
  ab. Wege und Flächen werden nur an Blockkanten geschnitten, das Bodennetz zeichnet je Block zwei Dreiecke. 5 cm
  Toleranz hätten kaum Blöcke ergeben, weil das Raster auf Dezimeter gerundet ist. Gemessen mit `make terrain-measure`
  (ganze Stadt, 120 Kacheln, SwiftShader): 4 413 102 gezeichnete Dreiecke flach, 5 034 367 mit Gelände (+14,1 %,
  Ziel höchstens 15 %; der Versuch lag bei +26 %), Zeichenaufrufe 883 und 1 003.
- **Kamera.** Feste Blicke (Startansicht, `PLACES`, `houseView`, Schilder) tragen `y` relativ zum Boden am Ziel;
  `flyTo` und der Start setzen sie auf den Boden. Der Blickpunkt bleibt zwischen Boden und 80 m darüber, die Kamera
  mindestens 3 m über dem Boden unter ihr.
- **Grundplatte** mit Gelände als Netz alle 40 m, je Knoten 30 cm unter dem tiefsten Boden im Umkreis: Sie zeigt sich
  nur, wo eine Kachel fehlt, und dann ohne Kante (vorher 13 m unter der Bezugshöhe).
- **Interner Schalter:** ein Build mit `VITE_TERRAIN=0` zeichnet flach (für Messungen); die Adresse schaltet nichts mehr.
- **Vorschaubild** (`public/og-image.png`) neu erzeugt: bytegleich, es zeigt keine Stadt. **Startkacheln** unverändert,
  auch mit dem Blick auf dem Boden (`test_terrain.py`).
- **Bilder:** `docs/terrain/README.md` (`make terrain-shots`).
- **DGM1** ist nicht Teil des Auftrags. `scripts/city/terrain.py` trennt Quelle und Ausgabe: Eine zweite Quelle schreibt
  ein `Raster` auf dem Gitter von `grid_extent()` und gibt es `build(raster=…)`; die Gebäude stehen weiter auf ihren
  amtlichen Bodenhöhen.
- **Von der Abdeckung ausgenommen** bleibt nur der WebGL-Teil wie bisher (`engine/webgl/**`, Einstieg des Workers);
  Bodenmodell, Blöcke, Lagen von Zügen, Säulen und Schildern sind reine, getestete Funktionen.

## Autoloader nach einem Deploy (24.12.2026)

Nach einem Deploy antwortete jede Seite mit 500, auch `/api/internal/migrate`. Ursache: Composer benennt die Klasse des
Autoloaders nach dem `content-hash` im `composer.lock` (`ComposerAutoloaderInit<hash>`). Ändert sich nur der Hash, bleibt
`vendor/autoload.php` gleich groß, und `mirror --ignore-time` von lftp lässt die Datei aus; auf dem Server rief die
alte Datei eine Klasse, die es nicht mehr gab. Abhilfe an zwei Stellen: `config.autoloader-suffix` in `composer.json`
gibt der Klasse einen festen Namen (`ComposerAutoloaderInitSingoldlive`), und der Deploy lädt `vendor/autoload.php` und
`vendor/autoload_runtime.php` immer hoch (`put`), wie schon `vendor/composer` und das Vite-Manifest.


## Was hat gerade offen? (Auftrag `data/raw/offen/AUFTRAG.md`, 24.12.2026)

**Nur OpenStreetMap, eigene Datei.** `public/city/pois-osm.json` (ODbL, 184 Orte, 8,9 kB nach gzip) baut
`scripts/city/pois.py`; Format in `scripts/city/FORMAT.md`. Die Datei und der Code für Zeiten, Liste und Schilder laden
erst beim ersten Öffnen von „Orte“ oder beim ersten Tippen in der Suche (eigene Pakete über `import()`).
Prüfgrößen des Auszugs vom 22.12.2026 in `test_check_values.py`: 141 Einträge mit `opening_hours`, davon 9 `24/7` und 6
mit `PH`; 3 Defibrillatoren, 2 Toiletten, 4 Packstationen, 14 Briefkästen, 4 Apotheken.

- Reihenfolge der Regeln: Eine Art aus der Tabelle gewinnt vor den Ausschlüssen (`amenity=fuel` mit `shop=car_repair`
  ist eine Tankstelle); die Ausschlüsse (Büros, Handwerk, Autohäuser und Werkstätten, Bestattung, Makler) greifen vor
  dem allgemeinen „Laden“. Arten außerhalb der Tabelle kommen nicht auf die Karte und stehen im Prüfbericht
  `var/pois-report.md` (`make city`), statt geraten zu werden.
- `operator`, E-Mail und `disused:*` werden nie übernommen. Orte ohne Name nur in Alltag und Notfall.
- Ein Knoten in einem Gebäude gleichen Namens ist ein Ort (Knoten gewinnt); im Auszug kam das nicht vor. Supermärkte
  zeigen über `place` auf ihr Ortsschild aus `places-osm.json`: Steht mit Filter ihr Schild, weicht das Ortsschild.
- Lage, Adresse und „im Gebäude“: Adresse nur mit Straße und Hausnummer, sonst die des umgebenden Gebäudes; `indoor=no`
  gewinnt vor dem Umriss (Defibrillator an der Außenwand). Das Krankenhaus ist eine Relation und steht am Mittel ihrer
  äußeren Wege.
- Defibrillatoren: Standortbeschreibung aus `defibrillator:location`, sonst `defibrillator:location:de`, sonst
  `description`, wörtlich.
- Offen für den Betreiber: Die Packstation `n307439497` trägt ihre Adresse unter `object:*` statt `addr:*`.

**Eigener Parser statt `opening_hours` (npm).** Die Bibliothek steht unter LGPL-3.0 und ist groß. `frontend/src/hours/`
kann den Teil der Syntax, der in Schwabmünchen vorkommt (133 von 141 Werten). `opening_hours` ist nur
Entwicklungsabhängigkeit und wird nur in `crossCheck.test.ts` geladen: drei Zeiträume zu 14 Tagen im Viertelstundenraster
(Zeitumstellung und Ostern 2027, Zeitumstellung und Allerheiligen 2026, Mariä Himmelfahrt 2026), über 400 000
Vergleiche, keine unerklärte Abweichung. Erklärt sind 4 Orte am 08.08.2026: Die Bibliothek zählt das Augsburger
Friedensfest bei diesen Koordinaten als Feiertag, es gilt aber nur in der Stadt Augsburg.

- Lieber unbekannt als falsch offen: Versteht der Parser einen Wert nicht ganz, gibt er nichts zurück; die Seite zeigt
  „Zeiten unbekannt“ und den Originaltext. Nicht verstanden (8): Kommentare und `||` („nach Vereinbarung“, „Schönes
  Wetter“, Hotel und Restaurant in einem Wert), ein Wochentag ohne Uhrzeit (`Fr`) und `Dec-Mar off` (sagt nichts über den
  Rest des Jahres).
- `;` ersetzt, was der Tag bis dahin hatte (auch den Teil nach Mitternacht vom Vortag), `,` fügt hinzu, `off` schließt.
- Über Mitternacht gehört der Rest zum nächsten Morgen. Offenes Ende (`18:00+`): „offen ab 18 Uhr“, ohne Ende; von
  Mitternacht bis 6 Uhr ist der Zustand unbekannt („Ende der Öffnungszeit unbekannt“). Die Bibliothek rät ein Ende, wir
  nicht.
- Zeit immer `Europe/Berlin` über `Intl`, unabhängig von der Zeitzone des Geräts; „schließt bald“ zählt echte Minuten
  (richtig über die Zeitumstellung). Nächste Öffnung höchstens 7 Tage voraus.
- Uhrzeit im Satz ohne führende Null („öffnet morgen um 8:00“), in der Wochentabelle `08:00–12:00`.

**Feiertage berechnet.** Die 13 gesetzlichen Feiertage in Bayern mit Mariä Himmelfahrt (Schwabmünchen ist überwiegend
katholisch), Ostern nach Gauß, ohne Tabelle; ohne Augsburger Friedensfest und ohne Buß- und Bettag. 135 von 141 Werten
sagen nichts zu Feiertagen: Dann ist der ganze Tag „Heute ist Feiertag, bitte nachfragen“ und zählt nicht als nächste
Öffnung. `24/7` bleibt offen, eine eigene `PH`-Regel gilt. Am 24. und 31.12. ab 12 Uhr wird aus „offen“ „kann heute
früher schließen“ (unbekannt); zu bleibt zu.

**Schalter für Defibrillatoren.** `DEFIBRILLATORS_ENABLED = false` in `frontend/src/places/config.ts`: Kein Gerät erscheint
in Stadt, Liste oder Suche, bis der Betreiber alle drei vor Ort bestätigt hat. Danach erscheinen nur die Geräte aus
`CONFIRMED_DEFIBRILLATORS` (Kennung und Datum), mit „Vor Ort bestätigt am …“ und bei Geräten im Gebäude „vermutlich nur
zu Öffnungszeiten erreichbar“.

**Apotheken-Notdienst.** Wer Notdienst hat, ist nicht bekannt. Die Gruppe nennt die Notdienstsuche der Bayerischen
Landesapothekerkammer als Text. Adresse und Telefonnummer sind offen: Die offizielle Seite war aus der Arbeitsumgebung
nicht abrufbar, eine Websuche ist kein Beleg. Erst nach Prüfung auf der Seite in `PHARMACY_FINDER` eintragen.

**In der Stadt.**
- Ohne gewählte Gruppe kein Schild, kein Zeichenaufruf, keine Anfrage. Die Schilder sind reine HTML-Schilder
  (CSS2DObject) ohne Mast: auch mit Filter kein zusätzlicher Zeichenaufruf (Playwright vergleicht `data-calls`).
- „Nur offene“ (Voreinstellung) zeigt offen und „bald zu“, dazu Orte ohne Zeiten, deren Art keine hat (Briefkasten,
  Packstation, Glascontainer, Geldautomat, Toilette, Defibrillator, Krankenhaus) als „keine Zeiten eingetragen“; sie
  gelten nie als offen. Zustand steht als Wort am Schild („zu“, „bald zu“, „?“), nicht nur als Farbe.
- Zusammenfassen nach 56 px Bildschirmabstand, offene zuerst, höchstens 40 Schilder. Ein Tipp auf eine Gruppe zoomt
  hin (nicht näher als 150 m); ist die Kamera schon nah, zeigt die Liste nur diese Orte.
- Wärmere Fenster weggelassen: Die Fenster einer Kachel sind ein Mesh mit Vertexfarben aus dem Worker, und die Datei kennt
  kein Gebäude zu einem Ort. Es ginge nur mit Punkt-in-Grundriss-Suche, Vertexbereichen je Gebäude und neu
  geschriebenen Farbpuffern.

**Bedienung.** „Orte“ steht am Desktop als Pille neben der Suche (Platzhalter dafür kürzer: „Adresse oder Ort“), am
Telefon als Zeichen mit Wort in der Kopfleiste (44 × 44 px); als Pille hätte es die Überschrift bei 360 px abgeschnitten.
Die Überschrift bricht am Telefon jetzt in zwei Zeilen. Entfernung vom gemerkten Haus, sonst vom Blickpunkt beim Öffnen;
die Karte sagt, wovon. Suche: Jedes Wort muss in Name, Art, Synonym oder Gruppe stehen, „offen“ beschränkt auf offene;
alles im Browser, nichts gespeichert.

**Prüfbericht (Lauf vom 24.12.2026).** Orte je Gruppe: Essen und Trinken 40, Einkaufen 73 (davon 50 übrige Läden,
13 Friseure), Gesundheit 22, Alltag 45, Notfall 8 (die 4 Apotheken zählen auch in Gesundheit). Weggelassen 189:
12 aufgegeben (`disused`), 76 ausgeschlossen, 99 nicht in der Tabelle, 2 ohne Namen; einzeln mit Grund in
`var/pois-report.md`. Nicht in der Tabelle und deshalb nicht auf der Karte, Entscheidung des Betreibers offen: unter anderem
Kneipe (`amenity=pub`), Kino, Tierarzt, Fitnessstudio, Hotel, `healthcare=alternative`, `healthcare=optometrist`,
Kindergarten, Wertstoffhof.

**Start- und Bildzeit ohne Filter.** Gemessen am 24.12.2026 in der Sandbox (Chromium mit SwiftShader, 1280 × 720,
Fixtures, je 3 Läufe, Median, zweiter Durchgang): Basis `9b02a34` 1473 ms bis 4 Kacheln, LCP 304 ms, Bildzeit beim
Verschieben 117,5 ms Mittel und 333 ms p95; mit Filter-Code 1054 ms, 232 ms, 125,6 ms, 350 ms. Der Unterschied liegt in der
Streuung der Läufe. Gegenprobe unter höherer Last, Basis und Branch abwechselnd, je 8 warme Läufe: bis 4 Kacheln
3436 gegen 2274 ms, LCP 598 gegen 512 ms, Bildzeit 335 gegen 327 ms Mittel und 1442 gegen 1200 ms p95; der Branch ist
nirgends langsamer. Das Startpaket wächst um 1,8 kB (gzip), davon der größere Teil der neue Text auf `/methodik`.

## Die Stadt ist sofort da (Auftrag `data/raw/start/AUFTRAG.md`, 24.12.2026)

**Ergebnis.** Gemessen am 24.12.2026 im Produktions-Build mit `frontend/scripts/start-measure.mjs`, vorher (Stand
`e3caa3d`: altes Verhalten, nur mit der Messgröße) und nachher in derselben Sitzung, je 5 Läufe, Median. Testbrowser
ohne Grafikkarte (Chromium mit SwiftShader), feste API-Daten, Leitung und Rechenleistung gedrosselt wie angegeben.

Kacheln in der Szene am Desktop (1280 × 800, Kacheln im Cache), von 88:

| nach            | 0,7 s | 1,2 s | 2,2 s | 3,2 s | 5,3 s | 7,3 s | 9,4 s |
|-----------------|-------|-------|-------|-------|-------|-------|-------|
| live (Auftrag)  | 5     | 12    | 22    | 32    | 52    | 72    | 88    |
| vorher, Sandbox | 4     | 8     | 12    | 20    | 40    | 52    | 68    |
| nachher         | 0     | 10    | 31    | 88    | 88    | 88    | 88    |
| davon im Bild   | 0     | 0/17  | 17/17 | 17/17 | 17/17 | 17/17 | 17/17 |

Alle Kacheln im Bild gezeichnet (`data-visible-ready`), in Klammern die fünf Läufe:

| Fall                                                    | vorher  | nachher                 | Ziel  |
|---------------------------------------------------------|---------|-------------------------|-------|
| Desktop, Kacheln im Cache                               | 6,56 s  | 1,85 s (1,61 bis 2,69)  | ≤ 2 s |
| Desktop, erster Besuch, 20 Mbit/s                       | 6,00 s  | 1,80 s (1,32 bis 2,26)  | ≤ 4 s |
| Telefon wie Lighthouse mobil (1,6 Mbit/s, 150 ms, CPU ÷ 4) | 6,06 s | 3,91 s (3,90 bis 3,93) | ≤ 5 s |
| Telefon, Kacheln im Cache                               | 2,58 s  | 0,95 s                  |       |
| Telefon, erster Besuch, 20 Mbit/s                       | 2,30 s  | 1,34 s (0,67 bis 1,37)  |       |
| Telefon, 20 Mbit/s, CPU ÷ 4                             | 2,86 s  | 1,19 s                  |       |

Alle 88 Kacheln am Desktop: 12,1 s vorher, 2,9 s nachher. Die drei Ziele sind im Testbrowser im Median erreicht. Am
Desktop mit Cache streuen die Läufe um das Ziel von 2 s: in vier Durchgängen (5, 9, 5 und 5 Läufe) lag der Median bei
1,78, 1,52, 1,71 und 1,85 s, der langsamste Lauf bei 2,58, 2,00, 2,00 und 2,69 s; die Tabelle zeigt den letzten. Die Streuung kommt von der Bildrate ohne
Grafikkarte; geliefert hat der Worker die Kacheln im Bild im Median nach 1,0 bis 1,6 s. Nicht gemessen
ist ein echtes Gerät mit Grafikkarte und die Seite im Netz (die Arbeitsumgebung erreicht singoldlive.de nicht); das
bleibt nach dem Deploy zu prüfen, mit demselben Skript (`MEASURE_GL=gpu`) oder an `data-visible-ready` im Browser.

LCP der Startseite in Lighthouse (mobil, simuliert): vorher 2162 bis 2168 ms, nachher 2002 bis 2029 ms (ein Lauf von
fünf 2230 ms), CLS 0, Performance 0,59 wie vorher. Die Budgets aus Abschnitt 7 des Plans und
`frontend/lighthouserc.json` sind unverändert.

Größe des ersten Aufrufs: Lighthouse zählt 342,6 statt 338 kB (das kleine Paket für den frühen Start und der
Platzhalter der Bühne). Bis die Stadt steht, überträgt der erste Besuch im Testserver am Desktop 1577 statt 1392 kB und
am Telefon 1234 statt 1174 kB; das Mehr ist das neue Standbild (178 und 54 kB), das der Auftrag verlangt, es lädt nach
Überschrift und Programm. Der Testserver komprimiert dabei in beiden Messungen das Höhenraster
(`terrain/lod2-terrain.dat`, 405 kB, mit gzip 77 kB). Auf dem Server galt die Regel in `public/.htaccess` bisher nur
für `.bin`; mit `.dat` spart jeder erste Besuch 328 kB. Gegen den Stand im Netz gerechnet (nicht dort gemessen) sind es
damit am Desktop 1577 statt 1720 kB und am Telefon 1234 statt 1502 kB, also weniger als vorher, sofern all-inkl
`.dat` so komprimiert wie `.bin`. Mit dem Testserver von vorher, der weder Kacheln noch Raster komprimiert, gemessen:
2098 und 1794 kB.

**Reihenfolge** (`engine/tilePlan.ts`, `orderTiles`). Welche Kacheln geladen und freigegeben werden, ist unverändert.
Zuerst kommen die Kacheln im Bild: Jede Kachel wird als Quader (25 m hoch) gegen den Sichtkegel der Kamera geschnitten,
ihr Anteil an der Bildfläche bestimmt den Rang; der freie Teil neben Karte oder Blatt kommt vor dem verdeckten. Der
Rest folgt nach Abstand zum Blickpunkt. Vorher zählte der Abstand zu einem Punkt hinter dem Blickziel, der Vordergrund
kam zuletzt (am Desktop war das Bild erst mit der 70. von 88 Kacheln voll). Allein das: 6,5 auf 3,1 s.

**Takt** (`engine/tilePacing.ts`). Statt alle 400 ms vier Kacheln sind immer acht unterwegs, und jede fertige zieht die
nächste nach. Gemessen (Desktop, Cache / 20 Mbit/s): 6 unterwegs 2,40 / 2,47 s, 8 unterwegs 2,00 / 2,29 s, 12 unterwegs
1,85 / 2,40 s; 12 bringt gegenüber 8 nichts Verlässliches. Was der Worker liefert, kommt Netz für Netz in die Szene, je
Bild höchstens 4 ms, solange sich das Bild bewegt (Flug, Ziehen, Zug, Route), 12 ms, wenn es steht, und 32 ms, solange
beim Start das Standbild darüber liegt. Ein Schritt läuft immer, auch wenn er länger dauert als das Budget; der längste
gemessene Lauf lag bei 4 bis 17 ms (`data-insert-longest`). Normalen und Hüllkugeln rechnet schon der Worker, damit das
Einfügen nur noch hochlädt.

**Zweiter Worker.** Der Worker braucht für die 17 Kacheln im Bild am Desktop 0,4 bis 0,5 s und für alle 88 rund 1,6 s,
am Telefon für 5 Kacheln 75 ms. Am Desktop war Rechnen also die Bremse: Mit zwei Workern sinkt der Fall „im Cache“ von
2,0 auf 1,5 s, bei 20 Mbit/s bleibt er gleich (2,0 gegen 2,1 s). Telefone, Geräte mit höchstens 4 GB Arbeitsspeicher
(`navigator.deviceMemory`) und mit weniger als vier Kernen behalten einen (`workerCount`).

**Übergang** (`engine/startStill.ts`, `CityView`). Über der ladenden Stadt liegt ein Standbild des Startblicks, für
Querformat `still.webp` (1600 × 680, 178 kB, vorher 230 kB bei höherer Qualität) und neu für das Telefon hochkant
`still-phone.webp` (720 × 1096, 54 kB), beide aus `scripts/still.mjs` im Workflow `build-city.yml`. Es geht, sobald
alle Kacheln im Bild gezeichnet sind, spätestens 4 s nach dem Aufruf der Seite, und sofort, wenn der Blick sich bewegt
(Flug, Ziehen, Taste, Rad). Fehlen nach 4 s noch Kacheln, liegt darunter die Stadt, soweit sie da ist, sonst der
Platzhalter der Bühne (siehe unten); leer ist die Fläche nie. Überblendet wird in 0,6 s,
mit `prefers-reduced-motion` gar nicht.
- Das Bild ist am Sommervormittag gezeichnet. Ein Filter dunkelt und entfärbt es nach demselben Lichtmodell wie die
  Engine (Sonnenhöhe, Bewölkung, Schneedecke), damit es nachts und bei Schnee nicht grell ist und der Wechsel nicht
  springt. Es bleibt ein Sommerbild: Laub, keine Fensterlichter, kein Schnee auf den Dächern.
- Es wird in ein 2D-Canvas in einem geschlossenen Shadow-DOM gezeichnet, nicht als `<img>`: Als Bild war es das größte
  Element der Seite und hob LCP in Lighthouse von 2,17 auf 2,65 bis 2,71 s. Angefragt wird es erst nach dem ersten
  Bild der Seite, mit niedriger Priorität.
- Passt genau, wenn das Fenster höher als 5:4 hochkant oder ein übliches Querformat ist. In fast quadratischen
  Fenstern wird es bis zum Rand vergrößert; der Ausschnitt weicht dann leicht ab, eine leere Fläche gibt es nicht.
- Langsame Leitung: Bis das Programm geladen ist, kann das Standbild nicht erscheinen (auf der Leitung von Lighthouse,
  1,6 Mbit/s, rund 2 s). Damit die Fläche bis dahin nicht leer ist, trägt die Bühne schon im ersten HTML einen
  Platzhalter (`.city-veil` in `styles/app.css`): die beiden Standbilder auf 48 × 20 und 24 × 36 Punkte verkleinert,
  zu 70 % ins Dunkelblau der Tafeln gemischt, als Daten-URL im Stylesheet (zusammen rund 1,4 kB, kein eigener Abruf).
  Er ist ab dem ersten Bild der Seite da, unscharf und dunkel; darüber kommen Standbild und Stadt. LCP in Lighthouse
  bleibt bei 2002 bis 2022 ms (ein Lauf von fünf 2180 ms), übertragen 342,6 statt 341,9 kB. Ein
  `<link rel="preload">` für das scharfe Standbild brächte es bei 2 s auf den Schirm, kostet aber LCP (Lighthouse 2,15
  statt 2,0 s) und ist deshalb verworfen. Werden die Standbilder neu gezeichnet, bleibt der Platzhalter der alte;
  bei der Unschärfe fällt das erst auf, wenn sich die Stadt grob ändert.

**Vorab laden** (`engine/cityStart.ts`, `lib/afterPaint.ts`). Ein kleines eigenes Paket startet nach dem ersten Bild
der Seite, während die Engine (three.js) noch lädt: Es holt das Manifest, gibt Gelände, Gleise und Wasser als rohe
Dateien an die Worker und fragt die Kacheln des Startblicks in der Reihenfolge des Bilds an. Die Engine übernimmt
Lader und Worker; dreht jemand vorher den Blick, verfallen nur die nicht gebrauchten Antworten. Kein
`<link rel="preload">`: Im Hauptpaket und sofort gestartet lag LCP bei 2233 bis 2257 ms statt 2,0 s, weil die Abrufe
mit Schrift und Programm um die Leitung streiten. Auf der Leitung von Lighthouse bringt der frühe Start 6,8 auf 3,9 s.
Gelände und Wasser (`.bin`, `.dat`) liefert `public/.htaccess` komprimiert (im Testserver 405 auf 78 kB); ob all-inkl
`.dat` tatsächlich komprimiert, ist nach dem Deploy zu prüfen.

**Messung und ihre Grenzen.** Das Canvas trägt `data-visible` („12/17“), `data-visible-ready` (Millisekunden seit dem
Aufruf, alle Kacheln im Bild gezeichnet) und `data-visible-loaded` (der Worker hat sie geliefert). Ohne Grafikkarte
entstehen beim Laden nur ein bis drei Bilder je Sekunde; `data-visible-ready` springt deshalb zwischen Läufen um bis zu
eine halbe Sekunde (siehe die Spannen oben), `data-visible-loaded` hängt nicht an der Bildrate (Desktop 1,0 bis 1,3 s,
Telefon 0,6 s). Der Testserver spricht HTTP/1.1; mit HTTP/2 im Netz teilen sich die Abrufe eine Verbindung.

**Prüfung in Playwright.** `e2e/start.spec.ts` läuft mit den übrigen Tests: Die Kacheln im Bild kommen zuerst (als der
Worker sie geliefert hat, sind höchstens 24 weitere in der Szene), das Standbild ist zu sehen, blendet aus und ist weg;
ohne Überblenden mit `prefers-reduced-motion`; sofort weg, wenn der Blick sich bewegt. Die Zeit prüft
`e2e/start-timing.spec.ts` in einem eigenen Lauf (`npm run e2e:start`, in `make check` und in der CI nach dem ersten
Teil der E2E-Tests), allein und nacheinander, weil sie neben anderen Tests um das Mehrfache schwankt. Es zählt der
schnellste von drei Aufrufen (seit 28.12.2026 von fünf, siehe unten): Ein einzelner hängt ohne Grafikkarte an einem späten Bild (Telefon 1,7 statt 1,0 s direkt
nach den übrigen Tests). Grenzen: Desktop gezeichnet nach höchstens 4 s (heute 1,7 bis 2,0 s, vorher 5,8 s), Telefon
nach höchstens 1,7 s (heute 0,7 bis 1,1 s, vorher 2,5 s). Sie sind in der Arbeitsumgebung gemessen; ist der Rechner der CI langsamer, dort neu messen. Dieser
Test läuft ohne die feste Uhr der übrigen Tests: Mit ihr zählt `performance.now()` über den zweiten Aufruf weiter.

**Smoke-Test und Watchdog.** `.github/scripts/smoke.sh` fragt nach dem Deploy alle öffentlichen Adressen ab (`/`,
`/methodik`, `/status`, `/impressum`, `/datenschutz`, `/api/live`, `/api/events`, `/api/meta`, `/api/plants`,
`/api/radar`, `/api/status`): Seiten müssen 200 und das Gerüst der Anwendung liefern, Schnittstellen 200 und JSON.
`/api/status` darf 503 mit gültigem Inhalt liefern (eine Quelle ist alt; das meldet der Watchdog). Dazu prüft es die
Token-Firewall: `POST /api/internal/migrate` ohne Token muss 401 liefern. Jede Abfrage bricht nach 30 s ab und wird bei
Netzfehlern zweimal wiederholt; am 25.12.2026 hing ein einzelner Verbindungsaufbau zu all-inkl 300 s (Standard von curl),
der Lauf brach ohne Befund im Issue ab. Ein Fehler macht den
Lauf rot. Dann legt `.github/scripts/smoke-alert.sh` ein Issue mit den fehlerhaften Adressen an (ist schon eines
offen, einen Kommentar): Darüber schickt GitHub dem Betreiber eine Mail mit dem Befund im Text, zusätzlich zur Mail über
den fehlgeschlagenen Workflow. Das braucht nur das Token des Laufs (`issues: write`), keine Zugangsdaten für einen
Mailserver; die Anwendung selbst verschickt keine Mail. Voraussetzung ist, dass der Betreiber das Repository
beobachtet und Mails in GitHub eingeschaltet hat. Geprüft in der Arbeitsumgebung mit einem Platzhalter für `gh`
(neues Issue, Kommentar bei offenem Issue); gegen GitHub selbst läuft es erst nach dem ersten Deploy. Der Watchdog
fragt zusätzlich `/api/meta` ab.

**Offen für den Betreiber.**
- Messung auf echten Geräten und im Netz nach dem Deploy (siehe oben), auch `.dat` komprimiert.
- Das Standbild bleibt ein Sommerbild; ein zweites für Winter oder Nacht wären je 54 und 178 kB mehr im Repository.
- „Ladesäulen“ in der Werteleiste fliegt zu einem festen Blick aus dem Entwurf (`PLACES.charging`), an dem keine
  Ladesäule eingezeichnet ist. Nicht Teil dieses Auftrags; Vorschlag: alle Standorte aus `/api/live` ins Bild nehmen.

## Autos (Auftrag vom 25.12.2026)

Auftrag des Betreibers: Autos fahren lassen, morgens und abends mehr, 30er-Zonen und Spielstraßen beachten.

- **Dekoration, keine Messung.** Es gibt keine frei nutzbare Verkehrszählung für die Stadt (Phase 9: B17). Die Menge
  folgt einer festen Tageskurve in `engine/traffic.ts` (werktags Spitzen um 7:15 und 17:15, nachts 6 %, am Wochenende
  ohne Berufsverkehr, höchstens 55 %), multipliziert mit gesetzten 14 Autos je gewichtetem Straßenkilometer im Umkreis
  des Blicks. Abschnitt 5 verlangt, dass die Menge nie wie eine Messung wirkt; die Kurve hängt deshalb an keinem Wert
  aus `/api/live`, und `/methodik` nennt sie als gesetzt. Die Uhr ist die von Schwabmünchen (`hours/berlinTime.ts`),
  nicht die des Geräts.
- **Eigenes Straßennetz statt `paths.bin`.** Das Wegenetz ist für Fuß und Rad gebaut (Zugang, Belag, Licht), lädt erst
  mit der Routenplanung und hat 128 kB. `osm/roads.bin` (`scripts/city/roads.py`) hat nur, was Autos brauchen: 927
  Kanten, 17,6 kB nach gzip, nach dem ersten vollständigen Bild geladen (Start und Lighthouse bleiben unberührt).
  `service` fehlt: 1 621 der 2 323 Zufahrten sind privat, der Rest sind Parkplätze und Hofeinfahrten, auf denen
  fahrende Autos falsch aussähen.
- **Tempo.** `maxspeed` je Richtung, sonst 50 km/h (StVO § 3 innerorts; der Auszug endet kurz hinter dem Ortsschild,
  die Landstraßen dort tragen ihre 70 oder 100). Verkehrsberuhigte Bereiche (`living_street`, 70 Wege) fahren 7 km/h:
  Die StVO sagt „Schrittgeschwindigkeit“ ohne Zahl, 4 bis 7 km/h sind die übliche Lesart; 7 sieht im Bild nicht nach
  Stillstand aus. Autos biegen nur selten hinein (Gewicht 0,3 gegenüber 1 für Ortsstraßen, 1,5 für Kreis-, 2,25 für
  Hauptstraßen; zuerst 2 und 3, nach Rückmeldung des Betreibers um 25 % gesenkt, weil dort zu viele fuhren). Die fünf Wege mit `maxspeed:conditional=30 @ (07:00-17:00)` haben ihr Tempo 30 nur in dieser Zeit.
  Andere Bedingungen (Nässe, Gewicht) werden nicht gelesen.
- **Fahren.** Jedes Auto hält Abstand zum Vordermann, auch über eine Kreuzung hinweg (es wartet am Knoten, wenn die
  nächste Straße an ihrem Anfang besetzt ist), bremst vor einer langsameren Straße mit 2,5 m/s² und fährt mit 88 bis
  100 % des erlaubten Tempos. Abbiegen nach Straßengewicht, geradeaus lieber, nie gegen die Einbahn, wenden nur am Ende.
  Ampeln, Vorfahrt und Parken sind nicht nachgebildet (steht auf `/methodik`).
- **Nur um den Blick.** Autos fahren im Umkreis des Blickpunkts (so groß wie der Abstand der Kamera, 250 bis 900 m);
  wer zu weit wegfährt, taucht am Rand neu auf. Springt der Blick oder ändert sich der Umkreis beim Zoomen um mehr als
  30 %, wird neu verteilt. Weiter als 800 m entfernt (zuerst 1 600 m) werden Autos weder gezeichnet
  noch gerechnet; der Startblick (rund 1 000 m) liegt darüber, die Seite zeichnet nach dem Laden also nicht ständig
  neu. Mit 1 600 m liefen im `make check` des Betreibers (Docker, SwiftShader) 12 Desktop-Tests in Zeitüberschreitungen
  (axe, Klicks, Standbild), weil die Autos jeden Rechenschritt des Hauptthreads belegten. Erster Versuch mit festen 700 m und fester Zahl: Im Bild war kaum ein Auto, weil sie sich auf einen
  Ring außerhalb verteilten.
- **Zeichnen und Bildrate.** Karosserie und Kabine als zwei `InstancedMesh`, bei Dunkelheit (Nachtlicht wie die
  Fenster) Scheinwerfer und Rücklichter als Lichtpunkte fester Pixelgröße in einem dritten Aufruf; als Quader waren sie
  von weitem unsichtbar. Die Autos rücken wie Regen und Schnee mit eigener Bildrate vor (15 Bilder/s auf „niedrig“,
  sonst 30); diese Bilder zählen nicht für die Qualitätsstufe. Solange Autos im Bild sind, zeichnet die Seite also
  auch ohne Bedienung 15 bis 30 Bilder je Sekunde; im Hintergrund (verborgener Tab) und von weit oben nicht. Mit
  `prefers-reduced-motion` stehen sie.
- **Lack** in üblichen Autofarben (weiß, silber, grau, schwarz, dunkelblau, dunkelrot, graugrün), keine Farben der
  Seite: Rot und Grün tragen dort Bedeutung (Ladesäulen, Verspätung).
- **Ausnahme von der Abdeckung:** `webgl/Traffic.ts` wie die übrigen Zeichenklassen; geprüft mit `e2e/cars.spec.ts`
  (Autos erscheinen, von weit oben weg, kaputtes Netz ohne Fehler).
- **Erledigt am 28.12.2026:** „Menschen“ standen auf `/methodik` unter „Gezeichnet“, waren aber nicht im Bild; siehe „Menschen“.
- **Nachbesserung nach Rückmeldung des Betreibers (25.12.2026).**
  - *Zu niedrig:* Die Fahrbahnen liegen 1,25 m (Ortsstraße) bis 1,4 m (Hauptstraße) über dem Boden
    (`geometry/ground.ts`, `WAYS`), die Autos standen auf dem Boden und steckten in der Straße. Jetzt Boden plus
    Fahrbahnhöhe der Straßenart (`roadSurface` in `engine/traffic.ts`).
  - *Staus:* Wer am Ende seiner Kante auf ein Auto am Anfang der nächsten wartete, verklemmte im vollen Kreisverkehr
    alles (jeder wartet auf den vor ihm). Einordnen im Schritttempo statt Warten schob Autos ineinander. Jetzt: strikter
    Abstand, und wer gut 8 s steht (`STUCK`), taucht am Rand des Umkreises neu auf. Test mit einem vollen Kreisverkehr.
  - *Fahrzeugarten:* Pkw (68 %), SUV (22 %) und Kastenwagen (10 %) mit üblichen Maßen (`VEHICLES`), gesetzt, nicht
    gezählt; weiter zwei Zeichenaufrufe (Einheitswürfel, je Fahrzeug gestreckt).
  - *Geh- und Radwege:* Geprüft, welche Wege das Netz enthält: keine `footway`, `cycleway`, `path`, `service`; die drei
    Fahrradstraßen tragen `motor_vehicle=yes` (Kfz frei). Geometrisch liegen 99 % der Fahrspuren auf gezeichneten
    Fahrbahnen; Ausnahmen am Stadtrand, wo keine Kachel liegt, und einzelne Punkte an Kreuzungen. Die Stelle aus der
    Rückmeldung ist noch nicht gefunden (offen, Betreiber fragen).

## Menschen (Auftrag vom 28.12.2026)

Auftrag des Betreibers: Menschen als Dekoration (Phase 9), gehend auf Wegen; stehende Gruppen ausdrücklich nicht.

- **Dekoration, keine Messung.** Wie bei den Autos: feste Tageskurve in `engine/people.ts` (werktags Spitze um 16:30,
  kleinere um 7:30 und 12:00, nachts 3 %; am Wochenende Spitze um 14:00 mit 90 %), multipliziert mit gesetzten 10
  Menschen je gewichtetem Wegkilometer im Umkreis des Blicks. Die Kurve hängt an keinem Wert aus `/api/live`, auch
  nicht am Wetter oder an den Zügen: Mehr Figuren vor einer Abfahrt oder weniger bei Regen sähen wie eine Zählung aus
  (Abschnitt 5.7 des Plans). Deshalb steht auch niemand am Bahnsteig oder an einer Haltestelle.
- **Wegenetz der Routenplanung, kein neues Format.** `osm/paths.bin` hat schon, was gebraucht wird (zu Fuß erlaubt,
  privat, Klasse, Treppe, Unterführung). Eine eigene kleinere Datei hätte Python, Format, Prüfgrößen und einen zweiten
  Abruf gekostet. Preis: Die Datei (86 kB nach gzip) lädt jetzt nicht mehr nur mit der Routenplanung, sondern auch beim
  ersten Blick aus höchstens 400 m nach dem ersten vollständigen Bild. Der Startblick am Desktop (rund 1 000 m) löst
  das nicht aus. `/datenschutz` nennt den zweiten Anlass.
- **Wo.** Kanten mit „zu Fuß erlaubt“, ohne „zu Fuß nur privat“ und ohne Unterführung (dort lägen die Figuren unter
  Gleis oder Fahrbahn). Gewicht je Klasse, gesetzt: Fußgängerzone 3, Fußweg 1,5, Hauptstraße 1,5, Kreisstraße 1,2,
  Ortsstraße und Treppe 1, Radweg 0,8, Pfad 0,6, Zufahrt 0,3, Feldweg 0,15, Reitweg 0,1. An Straßen gehen sie 0,3 m
  (zuerst 0,7 m, siehe „Autos und Menschen“) innerhalb des gezeichneten Fahrbahnrands (Gehwege sind nicht eigens
  gezeichnet), sonst 0,4 m neben der Wegmitte, in
  der Fußgängerzone 1,2 m; die Seite wechselt gleitend, nicht im Sprung. Abbiegen nach Gewicht, geradeaus lieber,
  umkehren nur am Ende.
- **Gehen.** 4,8 km/h wie die Routenplanung, je Figur 80 bis 115 % davon, auf Treppen die Hälfte. Kein Ausweichen, kein
  Warten an Ampel oder Bahnübergang, keine Rücksicht auf Züge (steht auf `/methodik`). Zuerst auch keine Rücksicht auf
  Autos; geändert am selben Tag, siehe „Autos und Menschen“.
- **Nur aus der Nähe.** Umkreis gleich dem Abstand der Kamera (150 bis 400 m); weiter als 400 m entfernt wird weder
  gezeichnet noch gerechnet. Eine Figur ist dann nur noch wenige Pixel hoch, und der Startblick zeichnet nicht ständig neu.
  Höchstens 40, 90 oder 140 je Qualitätsstufe; eigene Bildrate wie die Autos (15 oder 30 Bilder/s), diese Bilder
  zählen nicht für die Qualitätsstufe. Mit `prefers-reduced-motion` stehen sie.
- **Figur.** Rumpf und Kopf als zwei `InstancedMesh`, 1,75 m hoch (je Figur 90 bis 105 %), also maßstäblich wie Autos
  und Bäume, aber breiter als ein Mensch (40 bis 60 cm), sonst bleibt aus 200 m ein Strich von einem Pixel. Kleidung in
  acht gedeckten Farben ohne Rot und Grün der Seite, vier Hauttöne, gesetzt. Nachts haben sie kein Licht und sind kaum
  zu sehen; die Kurve liegt dann ohnehin bei wenigen Prozent.
- **Ausnahme von der Abdeckung:** `webgl/People.ts` wie die übrigen Zeichenklassen; geprüft mit `e2e/people.spec.ts`
  (niemand im Startblick und kein Abruf des Wegenetzes, Menschen am Bahnhof, von weiter oben weg, kaputtes Netz ohne
  Fehler).
- **Nicht enthalten:** Stehende, Radfahrer, Kinderwagen, Hunde.

## Autos und Menschen (Rückmeldung vom 28.12.2026)

Rückmeldung des Betreibers: „Autos überfahren die Fußgänger.“

- **Gemessen.** Echte Netze, werktags 16:40 Uhr, Stufe „hoch“, Blick aus 300 m, vier Ausschnitte, je 5 Minuten: 200 bis
  270 Mal geriet eine Figur in ein fahrendes Auto, rund 90 % davon auf Ortsstraßen.
- **Ursache 1: dieselbe Fläche.** Auf einer Ortsstraße (6 m gezeichnet) gingen die Figuren 2,3 m neben der Mitte, die
  Autos belegten 0,6 bis 2,6 m. Jetzt gehen die Figuren 0,3 m innerhalb des Fahrbahnrands (2,7 m; `KERB` in
  `engine/people.ts`), und Autos fahren auf Ortsstraßen 1,3 m statt 1,6 m neben der Mitte (`LANE_STREET` in
  `engine/traffic.ts`): Ein Kastenwagen reicht bis 2,3 m, die Figur (60 cm breit) beginnt bei 2,4 m, und zwei
  Kastenwagen kommen mit 0,6 m Luft aneinander vorbei. Haupt- und Kreisstraßen (10 und 9 m) bleiben bei 1,6 m. Damit
  allein noch 28 bis 48 Mal.
- **Ursache 2: Sie kannten einander nicht.** Autos prüfen jetzt ihren Fahrweg (eigene Spur bis zum Ende der Kante und
  die der nächsten, so breit wie Fahrzeug und Figur, so weit wie der Bremsweg) und halten 1,5 m vor einem Menschen.
  Menschen betreten nicht die Fläche eines Autos und nicht die, die es in der nächsten Sekunde erreicht; wer schon im
  Fahrweg ist, geht weiter. Das ist eine Abweichung von „kein Warten“ oben, aber kein Stehen als Dekoration: In der
  Messung stehen Figuren 0,2 bis 0,4 % der Zeit, Autos 0,2 bis 0,35 % (vorher 0 bis 0,02 %). Ergebnis: 2 bis 8 Mal in
  5 Minuten.
- **Was bleibt.** Autos und Figuren springen an Knoten von einer Spur auf die nächste (Abbiegen ist nicht als Bogen
  gezeichnet); dabei kann eine Figur noch im Heck oder an der Seite eines Autos landen. Wer weiter als eine Kante
  voraus quert, wird erst gesehen, wenn das Auto die Kante davor erreicht. Auf Züge achten die Menschen weiterhin nicht.
- **Nur im Bild.** Menschen gibt es nur aus höchstens 400 m (siehe „Menschen“); weiter weg fahren die Autos wie zuvor.
- **Test:** `engine/traffic.test.ts` („people in the way“), `engine/people.test.ts` („cars in the way“ und eine
  Spitzenstunde auf den echten Netzen: mit Rücksicht höchstens ein Viertel der Berührungen ohne, und niemand steht
  mehr als 2 % der Zeit).

## Gewerbeflächen, Bahnbrücken und Geländemodell DGM1 (Rückmeldung vom 25.12.2026)

Rückmeldung des Betreibers: An der Taubentalstraße und an der Südostspange gehen die Gleise auf Brücken über die
Straße, gezeichnet waren eine Straßenbrücke über den Gleisen bzw. ein Bahnübergang. Häuser passten nicht zum Gelände,
Gewerbegebiete hatten grauen Boden. Entscheidungen des Betreibers am selben Tag: Unterführungen öffnen (hebt
„Unterführungen bleiben geschlossen“ im Abschnitt „Gelände für alle“ für Straßen auf), Höhen aus DGM1.

- **Gewerbeflächen.** `landuse=industrial`, `commercial`, `retail` haben keine eigene Fläche mehr (wie Wohngebiete).
  OpenStreetMap umfasst damit das ganze Gelände samt Rasen; grau sah alles nach Asphalt aus. Parkplätze, Wege und
  Gebäude bleiben.
- **Unterführungen aus den Daten.** OpenStreetMap trägt die Brücke am Gleis ein (`railway=rail bridge=yes layer=1`),
  die Straße darunter hat oft nichts (Taubentalstraße nur `maxheight=3.3`, Südostspange gar nichts).
  `scripts/city/underpass.py` findet deshalb Straßen, die eine Bahnbrücke ohne gemeinsamen Knoten kreuzen, dazu
  Kfz-Straßen mit `tunnel=yes` unter einem Gleis (Holzheystraße, eine Kreisstraße; sie fehlten bisher ganz).
  Fußgängertunnel bleiben Tunnel. Ergebnis: vier Unterführungen, als Abschnitt 14 in `osm/trains.bin` (Kreuzung,
  lichte Höhe aus `maxheight`, sonst 4,5 m, Straße 120 m je Seite).
- **Einschnitt im Browser.** `groundModel.ts` senkt nach der Formung der Gleise den Boden entlang der Straße so weit,
  dass unter der 1,2 m dicken Brücke die lichte Höhe über der Fahrbahn frei bleibt, mit höchstens 7 % Rampe; die Brücke
  reicht entlang des Gleises so weit wie der Einschnitt (bei schräger Kreuzung länger, Südostspange). Dort fehlen
  Gleisbett und Schienen der Kacheln; `webgl/Bridges.ts` zeichnet Platte, Widerlager und Schienen. Züge fahren auf dem
  Höheren aus Boden und Gleishöhe, also über die Brücke. Das LoD2-Bauwerk „Brücke“ (ALKIS `53001_1800`) an einer
  Unterführung wird nicht mehr als Haus gezeichnet (an der Taubentalstraße ein 5,2 m hoher Block über den Gleisen).
  Bekannte Grenze: Die Brücke trägt die zwei Hauptgleise; Abstellgleise daneben (Holzheystraße) enden an ihrem Rand.
  Bäche unter der Bahn bleiben geschlossen.
- **DGM1.** Die Kacheln (1 km, GeoTIFF, 1 m, ETRS89/UTM 32) liegen lokal in `data/raw/dgm1/` (nicht versioniert) und
  liegen seit 26.12.2026 für die CI auf dem Branch `daten-lod2` unter `dgm1/` (20 Kacheln; `build-city.yml` holt sie, `make city` nimmt sie mit).
  Gelesen ohne neue Abhängigkeit (`scripts/city/dgm.py`, numpy; 14 der 20 Kacheln sind LZW-komprimiert, dafür ein
  eigener Dekoder nach TIFF 6.0). Je Rasterknoten (10 m) das Mittel der 5 × 5 m darum, dann leicht geglättet wie bisher.
  165 000 von 193 000 Knoten kommen aus DGM1, der Rest (Rand des Rasters außerhalb der Kacheln) aus den Hausböden.
  Gebäude stehen weiter auf ihrer amtlichen LoD2-Bodenhöhe; die liegt im Mittel 10 cm unter DGM1, bei 407 von 9 725
  Häusern mehr als 1 m (meist am Hang: LoD2 nimmt die tiefste Ecke). Lizenz und Quellenangabe wie LoD2 (CC BY 4.0,
  Bayerische Vermessungsverwaltung); das Manifest nennt unter `terrain` Quelle und Kacheln mit Prüfsummen.
- **Größe.** DGM1 ist rauer als das aus Häusern gemittelte Raster: 127,6 kB nach gzip statt 77,7 kB, erlaubt sind
  100 kB. Version 2 des Rasters speichert je Zeile Differenzen zum Knoten davor; mit dem Glätten 87,4 kB. Auf 2 dm
  runden wäre ähnlich klein, gäbe aber Stufen im Gelände.
- **Offen:** Die 1-m-Daten zeigen an den Unterführungen 3 bis 4 m tiefe Einschnitte, das 10-m-Raster nur einen Teil;
  den Rest ergänzt die Absenkung nach lichter Höhe. Die Datei behält den Namen `lod2-terrain.dat`, obwohl sie jetzt
  vor allem DGM1 enthält (Umbenennen träfe Manifest, Service Worker und Tests).

## Fehler gefunden? (Auftrag `data/raw/fehler/AUFTRAG.md`, 25.12.2026)

Wer etwas Falsches sieht, meldet es ohne Konto; die Meldung kommt als E-Mail beim Betreiber an.

- **Nichts auf dem Server gespeichert.** `POST /api/report` prüft, schreibt ein Bild neu und schickt eine Mail mit
  `symfony/mailer` (Namen wie in Singoldtakts `AdminNotifier`: `MAILER_DSN`, `MAILER_FROM`, `ADMIN_EMAIL`). Keine
  Tabelle, keine Datei. Ausnahme vom Grundsatz „keine personenbezogenen Daten“ (Plan Abschnitt 4): Die Mail selbst
  enthält, was die Person einträgt. Deshalb ist alles Persönliche freiwillig und standardmäßig aus.
- **From immer die eigene Adresse, Melder nur in `Reply-To`, keine Bestätigungsmail:** Sonst ließe sich das Formular
  nutzen, um Mails an beliebige Adressen zu schicken, und der Absender fiele bei SPF/DMARC durch.
- **Adressen gehen nie von selbst mit.** Ist ein Haus gewählt oder gemerkt, gibt es den Schalter „Adresse … mitschicken“
  (aus); ohne ihn ist der Blickpunkt auf 100 m gerundet und das Bild der Stadt nicht vorausgewählt, weil darauf das
  Schild „Mein Haus“ zu sehen sein kann. Die Karte eines Hauses übergibt nur „Haus“, nie die Adresse. Nur so stimmt der
  Satz im Menü „Nichts davon geht an uns, außer Sie schicken uns eine Meldung mit Adresse.“ Geprüft in Vitest
  (`ReportDialog.test.tsx`) und Playwright (`e2e/report.spec.ts`) am gesendeten Formular.
- **Bild aus der Zeichenfläche ohne `preserveDrawingBuffer`:** Das Formular schickt `capturerequest` an das Canvas, die
  Engine zeichnet ein Bild und kopiert es unmittelbar nach `render()` in ein 2D-Canvas (höchstens 2 000 px). Dauerhaft
  eingeschalteter Puffer kostet auf schwachen Geräten Bildrate. Schilder und Karten sind HTML und deshalb nicht im Bild;
  das steht am Schalter. Ohne WebGL entfällt der Schalter.
- **Bild auf dem Server:** Typ über `getimagesize()` am Inhalt (nur JPEG, PNG, WebP; kein SVG, kein GIF), Abmessungen
  vor dem Dekodieren (höchstens 20 Megapixel), höchstens 5 MB; mit GD neu als JPEG (höchstens 2 000 px, Qualität 85) auf
  Weiß. Das entfernt EXIF mit GPS, XMP, Kommentare und alles andere; Dateiname immer `bild.jpg`; die temporäre Datei
  wird in jedem Fall gelöscht. Die EXIF-Drehung wertet der Server nicht aus: Der Browser verkleinert vorher mit
  `createImageBitmap(…, { imageOrientation: 'from-image' })` und liefert ein schon gedrehtes JPEG ohne EXIF.
- **Missbrauch ohne Cookie und ohne fremdes CAPTCHA:** verstecktes Feld `website`; ein Stempel aus `/api/meta`
  (Zeitpunkt mit HMAC des `APP_SECRET`), der mindestens drei Sekunden und höchstens einen Tag alt sein muss; `Origin`
  muss die eigene sein, `Sec-Fetch-Site`, wenn vorhanden, `same-origin`; `symfony/rate-limiter` (gleitendes Fenster) mit
  3 je Stunde und 10 am Tag je Absender sowie 100 am Tag insgesamt. Falle und zu schnelles Senden bekommen dieselbe
  Antwort wie ein Erfolg. Damit ein Mensch nie still verloren geht, wartet der Browser selbst die drei Sekunden ab.
  Ungültige Meldungen zählen nicht gegen das Limit (es geht ja keine Mail hinaus).
- **Schlüssel je Absender:** HMAC der IP-Adresse mit einem zufälligen Salz je Kalendertag (Europe/Berlin) im Pool
  `cache.report`, das nach 24 Stunden verfällt; danach lässt sich kein Schlüssel mehr einer Adresse zuordnen, auch nicht
  durch Durchprobieren. Folge: Um Mitternacht beginnen die Zähler je Absender neu. Das Tageslimit insgesamt bleibt.
- **Logs:** nur `Report: <Ergebnis>` (sent, invalid, trap, rate limited, mail failed …); kein Inhalt, keine Adresse,
  auch die Meldung des Mailservers nicht, weil sie Empfänger enthalten kann. Antworten mit `Cache-Control: no-store`;
  der Service Worker lässt `POST` ohnehin durch.
- **„Stimmt etwas nicht?“ in der Hauskarte als Fahne** in der Kopfzeile nach dem Stern (Name für Screenreader „Stimmt
  etwas nicht?“): Als Textzeile machte sie die Karte 23 bis 30 px höher als die Grenzen aus `e2e/house-card.spec.ts`
  (210 px Desktop, 260 px Telefon). In den Karten von Ort und Haltestelle steht sie als Textlink unter der Quellenzeile.
- **Ton:** Die Seite siezt (Datenschutz, Methodik); der Satz im Menü und die Hinweise im Formular deshalb auch.
- **Ohne Konfiguration** (`MAILER_DSN=null://null` oder leere Adressen in `.env`) meldet `/api/meta`
  `report.available: false`, und das Formular bietet nur „E-Mail schreiben“ (`mailto:` an die Adresse aus dem
  Impressum, mit Text und Angaben). `ADMIN_EMAIL` erscheint nie im Browser.
- **Löschfrist (Betreiber, 29.12.2026):** Die E-Mail einer Meldung wird gelöscht, sobald die Meldung erledigt ist,
  spätestens nach sechs Monaten. So steht es auf `/datenschutz`. Gelöscht wird von Hand im Postfach, der Server
  speichert keine Meldung.
- **Rückfragen an die Grenzen von PHP bei all-inkl** (`upload_max_filesize`, `post_max_size`) sind offen (oben); bis
  dahin hält die Verkleinerung im Browser die Anfragen klein, und der Server erkennt eine verworfene Anfrage (413).
- **Prüfung:** PHPUnit mit Mailer-Attrappe und Uhr (`tests/Functional/Report`, `tests/Unit/Report`): gute Meldung mit
  und ohne Bild, jede Grenze, GIF und SVG mit falscher Endung, JPEG mit GPS kommt ohne an, Zeilenumbruch in Name und
  E-Mail, Falle, zu schnell, alter Stempel, Limits, fremde Herkunft, Mailserver nicht erreichbar, keine Konfiguration.
  Die Tages- und Gesamtlimits prüft ein Test mit selbst gebauten Limitern, weil der Rate-Limiter in Echtzeit zählt.
  Die Bilder der Tests sind selbst gebaut (`tests/Support/ReportImages.php`), keine echten Fotos.


## Schilder und Überblick (Auftrag `data/raw/schilder/AUFTRAG.md`, 26.12.2026)

- **Eine reine Funktion.** `engine/signLayout.ts` bekommt je Schild Bildpunkt, Größe, Rang und Schlüssel, dazu die
  Rechtecke der Tafeln, und liefert, was steht (ganz, als kleines Zeichen oder gar nicht). `engine/webgl/SignBoard.ts`
  misst und schaltet; es gehört zum dünnen WebGL-Teil und ist wie `Engine.ts` von der Abdeckung ausgenommen. Geprüft
  wird es mit Playwright (`e2e/signs.spec.ts`).
- **Reihenfolge.** Rang, dann was schon steht, dann das nähere, dann der Schlüssel. Abweichung vom Auftrag („bei
  Gleichstand das nähere“): Stehende Schilder gehen vor, sonst tauschen zwei gleichrangige Schilder beim Drehen den
  Platz, sobald das eine näher rückt.
- **Kein Flackern.** Drei Regeln über die zwei aus dem Auftrag hinaus (bleibt bis zur echten Überdeckung, kommt erst mit
  14 px Luft zurück): (1) Der Platz eines wartenden Schilds höheren Rangs bleibt für neue Schilder niedrigeren Rangs
  gesperrt; sonst stünde das neue nur, bis das wartende zurückkommt. (2) Am Rand der Bühne kommt ein Schild erst, wenn
  es ganz im Bild ist, und geht erst, wenn es ganz draußen ist. (3) Die Grenze von etwa 12 Schildern (Telefon 6) für
  Rang 8 und 9 gilt für neue Schilder; während die Kamera fährt, bleibt, was steht.
- **Zahl der Schilder.** Der Auftrag nennt `reach` als Stellschraube. Die Entfernungen blieben, die Grenze zählt
  stattdessen die stehenden Schilder (`crowdLimit`: Fläche der Bühne / 85 000 px², mindestens 6, höchstens 12). So
  hängt die Zahl nicht davon ab, wie viele Haltestellen und Ladesäulen zufällig im Blick liegen.
- **Leistung.** Größe je Schild einmal gemessen (alle neuen in einem Layout), neu bei anderem Text, geladener Schrift
  und anderer Fenstergröße. Je Bild kein Lesen aus dem Layout. Gerechnet wird höchstens zehnmal je Sekunde und nur,
  wenn sich Kamera, Schilder oder Tafeln geändert haben; `data-sign-runs` zählt mit, der Test prüft das ruhende Bild.
- **Tafeln.** `HomePage` misst alle Elemente mit `data-block` relativ zur Bühne, nach jedem Zeichnen der Oberfläche,
  bei anderer Größe und am Ende einer Animation (das Blatt am Telefon fährt 24 px ein).
- **Überblick.** `fitView` rechnet den Blick ohne Probieren: Bei fester Richtung ist jede Kante des freien Rechtecks im
  Achsenkreuz der Kamera eine Gerade, die Lage folgt aus den äußersten Punkten. Ein erster Ansatz in Schritten lief
  bei weit verstreuten Orten davon. Der Überblick darf weiter weg als `LIMITS.maxDistance` (bis 18 km Abstand der
  Kamera), weil die Stadt am Telefon hochkant sonst nicht zwischen die Tafeln passt; beim freien Zoomen gilt die
  alte Grenze wieder, sobald die Ansicht schließt.
- **Ein Ort, ein Schild.** Einträge, die weniger als 20 m auseinander liegen, sind ein Ort (Gottlieb-Daimler-Straße 6:
  sechs Einträge). In der Liste bleiben sie einzeln. Gruppen bildet dieselbe Schicht wie beim Filter „Orte“
  (`clusterSigns`), im Überblick mit dem Platz eines Schilds statt eines Kreises: Was einzeln bleibt, berührt sich
  nicht.
- **Ungefähre Lage und mögliche Doppelte.** Hat ein Eintrag in Länge und Breite höchstens drei Nachkommastellen, steht
  „Lage ungefähr“ in Liste und Karte. Zusammengeführt wird nichts (siehe „Mögliche Doppelte“ unten).
- **Dächer.** Nur `roofPlants()` aus `/api/plants`, also nie private. Am Schild steht die installierte Leistung, kein
  Name. `/api/plants` lädt wie bisher mit der Stadt (Module) oder mit dem ersten Öffnen der Ansicht, eine Antwort für
  beide (`api/plants.ts`).
- **Testdaten.** Die echte Antwort mit 40 Einträgen war in der Sandbox nicht erreichbar. `e2e/signs.spec.ts` baut 40
  Einträge selbst (als selbst gebaut gekennzeichnet): sechs am selben Punkt, fünf mit drei Nachkommastellen, sieben
  außerhalb. Nur die Lage der Gottlieb-Daimler-Straße stammt aus der echten Stichprobe.
- **Messung** (Chromium ohne Grafikkarte, SwiftShader, `frontend/scripts/signs-measure.mjs`, mittlerer von drei
  Läufen, derselbe Rechner): `data-visible-ready` am Desktop 2603 ms vorher, 2304 ms nachher; am Telefon 1491 ms
  vorher, 993 ms nachher. Bildrate beim Drehen am Desktop 2,8 vorher, 3,3 nachher; am Telefon 8,2 vorher, 9,3 nachher.
  Die Läufe streuen (Desktop 1712 bis 3994 ms); die Zahlen zeigen nur, dass es nicht schlechter wurde. Auf echten
  Geräten ist nicht gemessen.
- **Gezählt werden Schilder mit Namen.** Die Grenze von etwa 12 (Telefon 6) gilt Schildern mit Namen; das kleine
  Zeichen einer Haltestelle oder Ladesäule zählt nicht und steht, wo es Platz hat. Sonst verschwänden in der
  Übersicht die Zeichen der Ladesäulen.
- **Bus am Bahnhof.** Das Schild am Mast der Haltestelle „Bahnhof“ trägt nur das Zeichen und steht 64 px links vom
  Mast (`-ml-16`), neben dem festen Schild „Bahnhof“. Vorher schob ein innerer Rand das Zeichen zur Seite; die
  Rechnung der Schilder kennt aber nur den äußeren Kasten.
- **Angepasste Tests.** `bus-stops.spec.ts` (Bus am Bahnhof: Schild oder Zeichen, je nach Platz), `city.spec.ts`
  (das Zeichen der Ladesäule muss ganz im Bild sein), `places.spec.ts` (Gruppe am Telefon unter dem Blatt),
  `cars.spec.ts` (Wert „Bahnhof“ statt des Ortsschilds, das am Telefon am Bildrand ausgeblendet ist).
- **Am Telefon mit offenem Blatt „Orte“** liegt die Bildmitte unter dem Blatt; die Schilder dort sind jetzt
  ausgeblendet statt verdeckt. Den Blick über das Blatt zu rücken war nicht Teil des Auftrags (offen).
- **Mögliche Doppelte bei den Ladesäulen** (Antwort von `/api/live` vom 26.12.2026, 11:15 UTC, 40 Einträge). Fünf
  Einträge haben nur drei Nachkommastellen, alle mit einer Kennung `live-…` und einem Straßennamen ohne Hausnummer:
  - `live-323310` und `live-343051`, beide „Augsburger Str.“, 48.194 / 10.754, 11 kW, je 3 frei: in allem gleich,
    vermutlich derselbe Standort zweimal.
  - `live-318621` „Augsburgerstr.“, 48.194 / 10.754, 22 kW, 1 frei: 104 m von `1036124` „Augsburger Straße 64“
    (22 kW, 1 Ladepunkt ohne Status). Könnte derselbe Ladepunkt sein, einmal mit Status, einmal ohne.
  - `live-329552` „Am Römergut“, 48.164 / 10.759, 22 kW, 1 frei: 140 m von `1074997` „Am Römergut 8“ (11 kW,
    1 ohne Status). Die Leistung weicht ab, unsicher.
  - `live-392407` „Landsberger Straße“, 48.174 / 10.767, 22 kW, 4 frei: kein Eintrag näher als 895 m, wohl eigenständig.

  Das war eine Vermutung aus Name, Lage und Leistung.

  **Geklärt in Singoldstrom am 29.12.2026** (Bericht des Betreibers aus den Rohdaten der Quellen). Keine Dopplung ist
  belegt, zusammengeführt wird weiterhin nichts, Antwortform und Kennungen von `/api/live` bleiben unverändert:
  - `live-323310` und `live-343051`: eigenständig. Zwei Standorte, 17 m auseinander, mit verschiedener `original_id`
    und sechs verschiedenen EVSE-IDs.
  - `live-318621` und `1036124`: eigenständig. Betreiber und Hausnummer weichen ab, 73 m auseinander. Ganz
    ausschließen lässt sich die Dopplung nicht, weil das Register für `1036124` nur einen Platzhalter statt einer
    echten EVSE-ID führt.
  - `live-329552` und `1074997`: nicht entscheidbar. Gleiche Adresse, 153 m auseinander; Betreiber, Leistung und
    Steckerart weichen ab, das Register führt nur einen Platzhalter. Ein verbindendes Merkmal fehlt. Singoldstrom
    ordnet gleiche Adressen bis 150 m zu und hebt die Grenze dafür nicht an: Das wäre eine Zuordnung nach Nähe bei
    abweichendem Betreiber.
  - `live-392407`: eigenständig. Vier eigene EVSE-IDs, der nächste Standort des Registers liegt 906 m entfernt.

  Quer geprüft: Keine EVSE-ID kommt in den Live-Quellen zweimal vor (31 Ladepunkte, 31 IDs). Live-Quellen und Register
  teilen zwei EVSE-IDs; die sind über die Koordinaten schon zugeordnet. Die Abstände hier stammen aus den Rohdaten und
  weichen deshalb von den oben aus der Antwort gemessenen ab. Offen bleiben damit höchstens zwei Ladepunkte, die
  doppelt gezählt sein könnten (je einer in den Fällen `live-318621` und `live-329552`); die Daten geben dazu nichts
  her. „Lage ungefähr“ bleibt an den fünf Einträgen stehen.
- **Schilder-Tests allein.** `e2e/signs.spec.ts` läuft als eigenes Playwright-Projekt `signs`, erst nach `desktop` und
  `mobile` und nacheinander. Ohne Grafikkarte zeichnen diese Tests minutenlang unter Volllast (bis 1920 × 1080, die
  ganze Stadt aus der Ferne); parallel ließen sie im Container die Wartezeiten der Nachbarn ablaufen (`pwa`, `radar`,
  `report`, `smoke` am 26.12.2026). Dieselbe Lösung wie bei der Zeitprüfung des Starts.

## Seite „Über das Projekt“ und kleines Menü (26.12.2026)

Auftrag des Betreibers (`data/raw/ueber/AUFTRAG.md`). Das Menü war 320 px breit und bei 1280 × 800 fast so hoch wie die
Seite; am Telefon verdeckte es fast die ganze Stadt. Die langen Texte sind auf die neue Seite `/ueber` umgezogen.

- **Regel geändert.** `CLAUDE.md` nannte das Menü als Ort aller Quellen. Neu: „Alle Quellen stehen auf
  `/ueber#quellen`, im Menü verlinkt; Karte und Gebäude immer in der Quellenzeile, jede Karte nennt ihre Quelle.“
  Begründung: Der Betreiber will das Menü klein; eine Liste an einer Stelle ist leichter richtig zu halten als zwei.
  Ob ein Link im Menü statt des Textes für jede Lizenz reicht, bleibt bei den offenen Lizenzfragen (Plan Abschnitt 10).
- **Eine Liste statt zwei** (`frontend/src/components/layout/Sources.tsx`). Grundlage ist die ausführliche Fassung von
  `/methodik`. Vergleich vorher und nachher, Punkt für Punkt:

  | Quelle | Menü (vorher) | `/methodik` (vorher) | `/ueber#quellen` (jetzt) |
  |---|---|---|---|
  | Züge | Quelle: DB InfraGO AG, OpenBoards | dasselbe, „gesammelt von Singoldtakt“ | wie `/methodik` |
  | Solarstrom und Anlagen | Marktstammdatenregister | dasselbe, „geschätzt von Singoldstrom mit Wetterdaten von Open-Meteo“ | wie `/methodik` |
  | Ladesäulen | Ladesäulenregister | dasselbe, „Status über Singoldstrom“ | wie `/methodik` |
  | Buslinien | AVV, CC BY 4.0, bearbeitet; Lage der Haltestellen: OpenStreetMap | dasselbe mit Link zur Lizenz und was „bearbeitet“ heißt | wie `/methodik` |
  | Wetter | Open-Meteo (Link), CC BY 4.0 | dasselbe, „Modellwerte für die Stadtmitte, keine Messstation“ | wie `/methodik` |
  | Radar | Deutscher Wetterdienst (Link), bearbeitet, CC BY 4.0 (Link), über Bright Sky | dasselbe mit Link zu Bright Sky und was „bearbeitet“ heißt | wie `/methodik` |
  | Karte | © OpenStreetMap-Mitwirkende (Link) | „Karte und Adressen“, ODbL, Kartendateien ebenfalls ODbL | „Karte“, sonst wie `/methodik` |
  | Gebäude | „Gebäude und Adressen“: Bayerische Vermessungsverwaltung – www.geodaten.bayern.de (Link), CC BY 4.0, bearbeitet; Adressen nur aus OpenStreetMap nennt die Hauskarte | „Gebäude und Bodenhöhen“, CC BY 4.0, bearbeitet, Gelände daraus berechnet | „Gebäude, Adressen und Bodenhöhen“, beides zusammen |

  Die beiden alten Listen widersprachen sich bei den Adressen: Das Menü nannte die Vermessungsverwaltung, `/methodik`
  OpenStreetMap. Richtig ist das Menü (die Adressen stammen aus den amtlichen Daten; nur was dort fehlt, kommt aus
  OpenStreetMap, und die Hauskarte sagt das dann). Die neue Liste folgt dem Menü. Kein Link und kein Wort zu Quelle,
  Lizenz oder „bearbeitet“ ist entfallen; `AboutPage.test.tsx` prüft die acht Punkte und sieben Links wörtlich.
  `/methodik` behält die Überschrift „Quellen und Lizenzen“ mit einem Satz und dem Link.
- **Menü.** Vier Einträge („Über das Projekt“, Methodik, Status, „Fehler gefunden?“), darunter klein in einer Zeile
  Quellen, Impressum, Datenschutz und der Hinweis. Die Tafel ist so breit wie die kleine Zeile, mindestens 240 und
  höchstens 280 px: gemessen 248 × 268 px bei 1280 × 800, 390 × 844, 360 × 640 und 844 × 390 (`e2e/about.spec.ts`). Im
  Querformat 844 × 390 hängt sie auf der Startseite unter der Bildqualität und endet 6 px über dem Rand; deshalb die
  knappen Abstände. Ein Klick auf einen Link schließt die Tafel, sonst bliebe sie beim Sprung zu `#quellen` auf
  `/ueber` selbst offen.
- **Schilder springen nicht mehr.** Bisher sperrte das offene Menü seine Fläche wie jede Tafel: Schilder darunter
  verschwanden, andere rückten nach, und in einem Überblick (Ladesäulen, Dächer, Orte) fuhr die Kamera in den Rest des
  Bilds. Jetzt ist das Menü eine vorübergehende Tafel (`data-block="passing"`, `Panel.passing` in
  `engine/signLayout.ts`): Die Schilder darunter stehen nicht da, zählen in der Rechnung aber weiter; der Überblick
  bleibt. Die Bildqualität daneben ist unverändert eine gewöhnliche Tafel.
- **„Mein Haus“.** Der Absatz im Menü entfällt. Vollständig steht er unter `/datenschutz` („Lokaler Speicher im
  Browser“); dort fehlte nur die Ausnahme aus dem Menü („außer Sie schicken uns eine Meldung mit Adresse“), sie ist
  ergänzt und verweist auf „Fehler melden“. In der Hauskarte steht kurz „☆ nur in diesem Browser“ rechts in der Zeile
  der Höhe, unter dem Stern, und als Beschreibung des Sterns für Screenreader.
  **Abweichung, offen für den Betreiber:** Eine eigene Zeile hätte die Karte um 14 bis 16 px höher gemacht (196 auf
  rund 212 px am Desktop bei Grenze 210, 255 auf rund 270 px am Telefon bei Grenze 260). Der Hinweis teilt sich
  deshalb die Zeile mit der Höhe. Neben „Mein Haus · etwa 5,7 m hoch (geschätzt)“ hat er keinen Platz und ist dann
  nicht zu sehen, also bei einem schon gemerkten Haus mit geschätzter Höhe. Vor dem Merken ist er in allen vier Größen
  ganz zu sehen (`e2e/house-card.spec.ts`). Soll er immer sichtbar sein, muss die Karte höher werden dürfen.
- **Seite `/ueber`.** Text wie im Auftrag, nichts über den Betreiber ergänzt. Sie lädt als eigenes Stück
  (`AboutPage-….js`, 4,6 kB, und das Bild mit 26,6 kB): Die Startseite lädt beides nicht (`e2e/about.spec.ts`). Weil
  das Stück erst nach dem ersten Bild kommt, springt die Seite selbst zu `#quellen`. Ein dunkles Design gibt es
  nicht (`color-scheme: light`), die Bilder sind deshalb nur hell angesehen; das Menü ist auf jeder Seite dunkel.
- **Bündel der Startseite** (Vite-Build, Bytes): `app-….js` 397 163 vorher, 395 331 nachher; `app-….css` 42 921 vorher,
  43 357 nachher (neue Klassen für Seite und Menü); zusammen 440 084 vorher, 438 688 nachher.
- **Quellen in den Karten** geprüft: Züge und Wetter (`PlaceCard`, Quelle aus `/api/live`), Radar (`RadarMap`), Solar
  (`RoofsCard`, Hauskarte), Ladesäulen (`ChargingCard`, `ChargingOverview`), Busse (`BusStopCard`). Nichts fehlte.
- **Lighthouse** misst `/ueber` mit (`frontend/lighthouserc.json`, `.github/workflows/ci.yml`).

## `make check` prüft nur, was sich geändert hat (27.12.2026)

Gemessen ohne Docker (Sandbox, 5 Kerne): Mago 1,6 s, PHPUnit mit Coverage 8,5 s, `tsc` 0,8 s, Vitest mit Coverage
31,9 s, pytest der Stadtdaten mit Rohdaten 7 min 14 s, Playwright 14,6 min (157 Tests, SwiftShader), die Zeitprüfung des
Starts 23,5 s. In Docker auf dem Rechner des Betreibers sind die Zeiten andere; das Verhältnis zeigt, wo die Zeit liegt.

- **Stufen mit Stempel.** `make check` hat vier Stufen: `backend` (Mago, Migrationen, PHPUnit), `frontend` (`tsc`,
  Vitest), `city` (pytest) und `browser` (Build, Playwright, Lighthouse). `bin/check-stage` bildet je Stufe einen Hash
  über ihre Eingabedateien, so wie sie im Arbeitsbaum liegen, und schreibt ihn nach bestandenem Lauf nach
  `var/check-stamps/<Stufe>`. Stimmt der Hash beim nächsten Lauf, entfällt die Stufe. Ein Commit nur an der Doku prüft
  nichts noch einmal, einer nur am Backend weder Vitest noch Playwright. Geprüft wird weiterhin jeder Stand, nur nicht
  zweimal; die CI kennt keine Stempel und prüft immer alles. `make check FORCE=1` prüft lokal alles.
- **Eingaben je Stufe** stehen im `Makefile` (`IN_BACKEND`, `IN_FRONTEND`, `IN_CITY`), bewusst großzügig: PHPUnit liest
  `frontend/e2e/fixtures` und `public`, Vitest und pytest lesen `public/city`, der Testserver von Playwright liefert
  `public` aus. `Makefile`, `compose.yaml` und `docker/` gehören zu jeder Stufe. Liest ein neuer Test eine Datei
  außerhalb dieser Pfade, gehört der Pfad dort dazu.
- **Was nicht im Hash steckt:** Dateien, die `.gitignore` ausnimmt (`vendor`, `node_modules`, `.env.test.local`,
  `data/raw`). Dafür gehen in den Hash ein: mit oder ohne Docker (`LOCAL`), SQLite statt MariaDB, die Zahl der
  Lighthouse-Läufe (`LH_RUNS`) und für `city` die Liste der Rohdaten (`ls -lR data/raw`). Ein Lauf ohne Docker gilt
  also nicht für einen mit Docker. Pakete hängen an den Lock-Dateien, und die sind Eingaben.
- **Vitest ohne jsdom, wo kein DOM gebraucht wird.** jsdom aufzubauen kostete 48 % der Laufzeit von Vitest. Jetzt
  laufen nur `*.test.tsx` von selbst in jsdom; `*.test.ts` laufen in node, und die acht davon, die das DOM brauchen,
  verlangen es in der ersten Zeile (`// @vitest-environment jsdom`). `src/test/setup.ts` lädt testing-library und die
  Ersatzteile für jsdom (`setup.dom.ts`) nur mit DOM. Vitest mit Coverage: 31,9 s vorher, etwa 22 s nachher, dieselben
  906 Tests.
- **Nicht gemacht:** Stufen parallel, ein laufender Container statt `docker compose run` je Befehl, weniger Größen in
  `e2e/signs.spec.ts`. Vorher messen, wie sich die Zeit im Browser-Teil verteilt (`time make check-browser` in Docker).

## Prüfen, Bauen und Ausliefern schneller (Auftrag `data/raw/tempo/AUFTRAG.md`, 27.12.2026)

Messungen vorher und nachher, die Tabelle „Test vorher → nachher“ und die Vorschläge stehen in `var/speed-report.md`
(nicht versioniert). Hier die Entscheidungen. Der Abschnitt darüber („`make check` prüft nur, was sich geändert hat“)
gilt weiter, bis auf die Stempel: Die beschreibt dieser Abschnitt neu.

- **Stempel je Stufe nach Inhalt, nicht nach Umgebung.** `bin/check-stage` legt je bestandenem Lauf eine Datei
  `var/check-stamps/<Stufe>-<Hash>` an (die letzten 20 je Stufe). Der Hash geht über die Eingabedateien der Stufe und
  über das, was sie sonst bestimmt: beim Backend die Datenbank (`db=mariadb` oder `db=sqlite-ersatz`), bei den
  Stadtdaten die Rohdaten (Pfad, Größe, Änderungszeit in `data/raw`), beim Browser die Zahl der Lighthouse-Läufe.
  `LOCAL` steht nicht mehr im Schlüssel. Vorher stand es in jeder Stufe: Ein Lauf in der Sandbox galt für keinen Push
  aus dem Docker, alles lief doppelt. `var/check-passed` entfällt.
- **Der Hook fragt jede Stufe für den gepushten Commit.** `pre-push` rechnet den Hash aus dem Commit (`CHECK_REV`,
  `git ls-tree`), nicht aus dem Arbeitsbaum, sagt in einer Zeile, was er überspringt und was er nachholt, und holt nur
  das nach. Weicht der Arbeitsbaum bei einer Stufe vom Commit ab, sagt er das und prüft den Arbeitsbaum.
- **Was aus der Sandbox gilt** (Vorgabe des Betreibers vom 27.12.2026): Frontend, Stadtdaten und Browser. Das Backend
  besteht in der Sandbox nur die Ersatzprüfung (SQLite); dieser Stempel gilt nie als der echte, der Push im Docker holt
  die Stufe gegen MariaDB nach. Unterschiede der Umgebungen: `var/speed-report.md`, Abschnitt 6.
- **Docker prüfte seit dem 22.12.2026 gegen SQLite.** `.env.test.local` der Sandbox liegt im gemeinsamen Ordner; das
  `Makefile` wertete sie auch auf dem Mac aus, und Symfony lädt sie auch im Container. Jetzt gilt sie nur mit
  `LOCAL=1`; im Docker bekommt PHP die `DATABASE_URL` aus `.env.test` ausdrücklich mit (`PHP_TEST`). Nach Code-Lage
  belegt und im Test nachgestellt (`bin/check-stage-test`), im Docker selbst nicht geprüft: offen für Thorsten.
- **Python-Umgebung je Plattform:** `var/venv-<System>-<Architektur>` statt `var/venv`. Mac und Sandbox teilen den
  Ordner; die Umgebung des einen startet beim anderen nicht („exec format error“). Der Mac baut sie einmal neu, das
  alte `var/venv` kann weg.
- **Neue Stufe `hooks`** in `make check` und Job „Scripts“ in der CI: `bin/check-stage-test` (13 Fälle: Sandbox und
  Docker, Push nach vollständigem Lauf, nur Backend geändert, anderer Checkout, Ersatzprüfung, Rohdaten) und
  `.github/scripts/deploy-ftp-test.sh` gegen einen selbst gebauten Nachbau von lftp (`fake-lftp.py`, kein echter
  FTP-Server).
- **Playwright am Telefon nur, wo die Breite etwas ändert.** Jeder Test läuft am Desktop; am Telefon laufen die mit
  `PHONE` (`e2e/support.ts`). 27 Tests laufen nicht mehr doppelt (Liste im Bericht). Fehlt dem Betreiber einer am
  Telefon: `PHONE` als zweites Argument an den Test. Kein `test.skip` mehr in `e2e/`.
- **Warten auf Zustand statt Zeit.** Die Engine schreibt `data-rest` an das Canvas: `1`, wenn kein Flug läuft, keine
  Kachel lädt oder aufs Einfügen wartet und die Steuerung keine Bewegung mehr meldet; `turning`, wenn nur noch die
  Steuerung Bewegung meldet; sonst `0`. `atRest()` in `e2e/support.ts` ersetzt alle 37 `waitForTimeout`. Die Zeit hat
  das kaum verkürzt: Ohne Grafikkarte rechnen die Tests, sie warten nicht. Drei Tests, die unter Last rot wurden,
  haben dabei eine behobene Ursache bekommen (Bericht, Abschnitt 5).
- **`signs` ohne Abhängigkeit.** Als abhängiges Projekt legte `--shard` alle Tests in den ersten Teil (CI #42 und
  #43: Teil 1 mit allen Tests, Teil 2 und 3 leer). Jetzt ein eigener Aufruf nach den anderen (`npm run e2e`,
  `make check-browser`) und ein eigener Job in der CI. Bei 1920 × 1080 misst der Browser nur noch Start, Ladesäulen
  und Dächer; die Regeln der Anordnung beweist `signLayout.test.ts`, Zoom, Hauskarte, Filter und axe misst der Test
  bei 1280 × 800.
- **CI:** vier Teile für Desktop und Telefon, eigene Jobs für die Schilder und die Zeitprüfung des Starts, alle im
  Image `mcr.microsoft.com/playwright` in der Version aus `package-lock.json` (Ausgabe des Jobs „build“). Vorher lud
  `apt` die Systempakete in jedem Job neu, in CI #40 und #41 je einmal 450 und 660 s lang. Der Job „Deploy package“
  baut bei einem Push das Paket für den Deploy neben den Tests. Ohne Push nur mit `actionlint` geprüft.
- **Deploy:** `vendor/` und `public/city` nur bei geänderter Prüfsumme (`.deploy-state` auf dem Server), Einzelheiten
  in `docs/DEPLOYMENT.md`. Neu ist auch `set cmd:fail-exit true`: Scheitert ein `mirror`, endet der Versuch dort,
  und weder die Prüfsumme noch `.env.prod` gehen hoch; vorher lief lftp nach einem Fehler weiter. Der Deploy startet
  nur noch nach einer CI für einen Push (`workflow_run.event == 'push'`), nicht nach der CI eines Pull Requests aus
  einem Fork, dessen Branch `main` heißt. Gegen den echten Server nicht geprüft.
- **Nicht gemacht, mit Grund** (Zahlen im Bericht): kleine Teststadt (spart 1 bis 2,7 s je Laden, dafür prüfen die
  Tests nicht mehr die ausgelieferte Stadt); Stadt einmal je Datei laden (nicht umgesetzt und nicht gemessen: Die Tests bewegen die Kamera, öffnen Tafeln
  oder stellen Uhr und Antworten selbst und wären nicht mehr unabhängig; es bleibt der größte offene Hebel); halbe Pixeldichte im Test (10 bis 14 % schneller, die Bildschirmfotos für die Abnahme wären
  unscharf); `NATIVE=1` auf dem Mac (aus der Sandbox nicht messbar); Stufen parallel (Backend und Frontend zusammen
  unter 40 s; neben Playwright laufen ließe dessen Fristen ablaufen).
- **Schilder fehlten nach einem Flug in einem großen Schritt** (gefunden, weil der Test bei 1920 × 1080 in 2 von 16
  Läufen rot war). Die Schilder rechneten mit Nah- und Fernebene des zuletzt gezeichneten Bilds; ferne Orte lagen
  dahinter und bekamen kein Schild, bis sich die Kamera wieder bewegte. Jetzt stellt die Engine beide Ebenen, bevor
  die Schilder rechnen (`fitDepth` in `webgl/Engine.ts`). Danach 20 von 20 Läufen grün.
- **Offen für Thorsten:**
  - Bei 1920 × 1080 zählt `freeInsets` die Leiste mit den Werten als Tafel am rechten Rand (sie ist dort schmaler als
    60 % der Bühne): `data-insets="0,1430,0,392"`. Wirkung auf Haus und Route in sehr breiten Fenstern nicht geprüft.
  - Am Telefon steht die Kamera nach „Hierher laufen“ auf 7 500 m, und die Steuerung meldet danach in jedem Bild eine
    Bewegung: Das Bild kommt nie zur Ruhe (`data-rest` bleibt `turning`), der Rechner zeichnet durch. Am Desktop
    (2 633 m) nicht. Bestand schon auf `main`, die feste Wartezeit von 12 s hatte es verdeckt. Nicht behoben (kein
    Teil des Auftrags); `route.spec.ts` und `house-card.spec.ts` warten an dieser Stelle auf `turning`.
  - Nach dem ersten Push: die Zahlen aus Abschnitt 8 des Berichts prüfen (CI je Job, Deploy je Abschnitt).
  - Abdeckung: keine neue Ausnahme. `data-rest` steht in `webgl/Engine.ts` (ausgenommener WebGL-Teil) und ist über
    die Browser-Tests geprüft.

## Echte Bäume (Auftrag `data/raw/baeume/AUFTRAG.md`, 27.12.2026)

Hinweis des Betreibers: Die Bayerische Vermessungsverwaltung gibt Einzelbäume als OpenData heraus (CC BY 4.0). Bisher
standen 23 323 Bäume im Bild, davon 24 gemessene aus OpenStreetMap, der Rest gezeichnet. Prüfbericht:
`var/trees-report.md` (`make city` mit der Datei in `data/raw/baeume/`).

- **Quelle und Zuschnitt.** Los `126027 Königsbrunn` (Aktualität 2026, 265 MB, 2 422 331 Bäume), Tabelle
  `Baumstandorte`, EPSG:25832. Gelesen mit `sqlite3` der Standardbibliothek (`scripts/city/trees.py`; GeoPackage-Kopf
  und WKB-Punkt von Hand, mit und ohne Hüllrechteck), umgerechnet wie LoD2 und DGM1 (pyproj nach WGS84, dann die
  lokale Projektion). Geöffnet mit `immutable=1`: Das Los steht im WAL-Modus, und SQLite legte sonst `-shm` und `-wal`
  neben die Datei. `make trees-crop` schneidet auf `BOUNDS` plus 100 m zu (28 515 Bäume, 1,6 MB, zwei Läufe
  bytegleich); nur diese Datei soll auf `daten-lod2` (siehe „Offen“).
- **Bedeutung der Höhen.** Geprüft an jedem 25. Baum gegen unser DGM1 (1 046 Bäume): `dgmhoehe` minus DGM1 im Median
  0,00 m, 95 % innerhalb ±0,11 m, höchstens 0,41 m. `dgmhoehe` ist also die Bodenhöhe in m über NHN,
  `baumhoehe` (5,5 bis 38,6 m im Ausschnitt, nie unter der Erkennungsgrenze 5,5 m) die Höhe über diesem Boden in
  Metern. Die Bodenhöhe wird nicht übernommen; im Browser steht jeder Baum auf unserem Gelände.
- **Was gilt.** 26 238 amtliche Bäume im Ausschnitt; 7 liegen im Grundriss eines Gebäudes und fehlen, keine Doppelten
  (gleicher Dezimeter; das nächste Paar steht 3 m auseinander). 26 231 kommen in eigene Kacheln `trees/x{i}z{j}.bin`
  (Satz 3, Abschnitt 15, CC BY 4.0, eigener Eintrag `trees` unter `sets` im Manifest), nie in die OSM-Kacheln. Von den
  24 Einzelbäumen aus OSM haben 18 einen amtlichen im Umkreis von 5 m und fallen weg (Median 2,3 m Abstand), 6
  bleiben. Gezeichnet wird nur noch in Wald- und Gebüschflächen ohne einen einzigen amtlichen Baum: 6 Bäume. Keine
  Baumreihen, nichts in Gärten, Grünflächen, an Straßen oder am Fluss.
- **Wald.** Anders als in der Webkarte des Amts stehen Bäume im Wald in der Datei: 9 822 in 16 von 18 Waldflächen
  (107 je Hektar). Darum gilt die Regel „gezeichnet nur, wo die Datei leer ist“ je Fläche.
- **Abweichung: Gebüsch wie Wald.** Der Auftrag nennt nur den Wald. Gebüschflächen aus OSM (`natural=scrub`) werden
  genauso behandelt: Liegt darin ein amtlicher Baum, nichts gezeichnet; sonst kleine Büsche wie bisher. Gebüsch ist
  eingetragen, nicht erfunden, und bleibt meist unter 5,5 m, also ohne amtlichen Baum. Ergebnis heute: Von den 6
  gezeichneten stehen 5 in einer kleinen Gebüschfläche bei x −900, z 600 und einer in einer Waldfläche am Westrand.
- **Bäume auf Wasser, Straßen, Gleisen.** 739 Punkte liegen auf Wasser, 1 092 auf Straßen und Wegen, keiner auf
  Gleisen. Sie bleiben: Gemessen ist die Spitze der Krone, die oft über Bach oder Gehweg ragt. Nur der Baum mitten im
  Haus fehlt.
- **Krone.** Radius = 0,2 × Höhe + 0,8 m, höchstens 6 m (`crown_radius`): 1,9 m beim kleinsten, 3,6 m beim mittleren
  Baum (14,1 m). Das Amt leitet die Kronenbreite seiner Webkarte ebenfalls aus der Höhe ab, nennt aber keine Formel;
  unsere ist eine Schätzung und steht so auf `/methodik`. Steht ein Haus näher als der Radius und ist es höher als
  30 % der Baumhöhe (darunter beginnt keine Krone), wird der Radius auf den Abstand verkleinert, mindestens 0,6 m: 350
  Bäume. Der Radius steht als Zahl in der Kachel (die Aufbereitung kennt die Grundrisse, der Browser nicht); das ist
  mehr als „Lage und Höhe“ aus dem Auftrag, aber als geschätzt ausgewiesen.
- **Bild.** Spitze der Krone = gemessene Höhe, für jede Form und nah wie fern (`placeTree` in `engine/trees.ts`,
  getestet an der echten Geometrie und an echten Kacheln). Drei Kronenformen nach der Lage (rund, schlank, breit), nie
  breiter als der Radius, keine Baumart. Bäume aus OSM und gezeichnete behalten ihre bisherige Höhe (2,95 × Größe).
- **Ferne Bäume einfacher.** Mit den amtlichen Bäumen sank die Bildrate erst (Desktop 3,0 auf 2,4 Bilder/s,
  Telefon 8,4 auf 6,5): rund 12 % mehr Bäume, größere Kronen. Jetzt gibt es je Kachel grobe Kronen (Ikosaeder ohne
  Unterteilung, 20 statt 80 Dreiecke, eine Ecke oben, also gleich hoch) für die Ferne und feine Kronen mit Stämmen
  innerhalb von `detailDistance` (wie die Fenster). Gebaut wird beim Einfügen nur die Art, die der Abstand gerade
  verlangt, die andere erst beim Überschreiten der Grenze: Das Telefon startet nah am Bahnhof und baute sonst beide.
  Ausgedünnt wird nichts.
- **Matrizen im Worker.** Am Bahnhof stehen mehr amtliche Bäume als vorher gezeichnete; Lage und Maßstab jeder Krone
  und jedes Stamms rechnete der Hauptthread beim Einfügen, gepaart gemessen startete das Telefon damit rund 100 ms
  später (6 von 20 Paaren schneller, Hauptthread +87 ms). Jetzt rechnet der Worker die Matrizen (`treeInstances` in
  `engine/trees.ts`, getestet gegen `Matrix4.compose`), der Hauptthread kopiert sie nur.
- **Messung** (Chromium ohne Grafikkarte, SwiftShader, derselbe Rechner). Start mit `frontend/scripts/start-paired.mjs`:
  `main` und dieser Stand mit je eigenen Kacheln auf zwei Testservern, Lauf für Lauf abwechselnd, sodass wechselnde
  Last beide trifft; gewertet wird je Paar die Differenz. Ungepaarte Blöcke streuten zu stark (600 bis 5 700 ms).

  | | Paare | `data-visible-ready` vorher → nachher (Median) | Median der Paardifferenz | nachher schneller | Hauptthread bis dahin |
  |---|---:|---|---:|---:|---:|
  | Desktop 1280 × 800 | 60 | 1 833 → 1 842 ms | −32 ms (95 %: −121 bis +177) | 32 von 60 | −44 ms |
  | Telefon 390 × 844 | 20 | 1 361 → 1 363 ms | −11 ms (95 %: −71 bis +103) | 10 von 20 | −20 ms |

  Bildrate beim Drehen (`frontend/scripts/signs-measure.mjs`, je 8 Läufe abwechselnd): Desktop 3,0 vorher, 3,2
  nachher; Telefon 8,6 vorher, 8,85 nachher. Bis `data-visible-ready` zeichnet die Engine vorher wie nachher 2 bis 3
  Bilder; eine Baumkachel kostet im Worker 0,05 ms (eine OSM-Kachel 3,2 ms). Auf echten Geräten nicht gemessen.
- **Download.** Alle Stadtdateien nach gzip 1 197 937 Byte vorher, 1 247 278 nachher (+49 kB, +4 %): Baumkacheln
  131,7 kB, die OSM-Kacheln ohne die gezeichneten Bäume 82 kB kleiner (304,8 auf 222,4 kB). Startblick 495 482 auf
  513 570 Byte (Budget 700 kB). Den Kronenradius wegzulassen, wo er gleich der Schätzung ist, spart im Startblick nur
  2 kB; nicht gemacht.
- **Quellenzeile unverändert.** Sie nennt Karte, Gebäude und Adressen mit der Bayerischen Vermessungsverwaltung und
  CC BY 4.0 (CLAUDE.md: Karte und Gebäude immer). Die Bäume stammen vom selben Amt unter derselben Lizenz und stehen
  mit „bearbeitet“ auf `/ueber#quellen`. `/methodik` hat einen Abschnitt
  „Bäume“ und nennt Standort und Höhe gemessen, die Krone geschätzt, Form und Farbe gezeichnet.
- **Ohne Datei** baut `build.py` wie bisher (gezeichnete Bäume, keine Kacheln `trees/`), der Workflow sagt das im
  Pull Request. Prüfgrößen: `test_official_trees` mit der Datei, `test_drawn_trees_without_official_ones` ohne.
- **Abdeckung.** Keine neue Ausnahme: Die Rechnung steht in `engine/trees.ts`, `engine/crowns.ts` und
  `geometry/tileGeometry.ts` (Vitest), `webgl/Engine.ts` gehört zum ausgenommenen WebGL-Teil.
- **Erledigt (27.12.2026):** Die zugeschnittene Datei `schwabmuenchen-baeume.gpkg` (1,6 MB) liegt auf `daten-lod2`
  unter `baeume/` (Commit `22e2ea5`), der Workflow baut damit mit den amtlichen Bäumen. Das Los selbst liegt dort nicht.

## Playwright läuft mit zwei Workern (28.12.2026)

- **Anlass.** `make check` im Docker des Betreibers: sechs Tests rot (`city` :208, `smoke` :37 am Desktop und am
  Telefon, `smoke` :56, `start` :24 und :123), alle an einer Frist, keiner an einem falschen Wert. Die Traces zeigen
  Klicks von 10 bis 16 s und Pausen von 4 s im Testläufer selbst. Derselbe Commit lief in der Sandbox mit 120 von 120
  Tests grün (8,4 min).
- **Ursache.** Playwright nimmt ohne Vorgabe halb so viele Worker wie Kerne: in der Sandbox zwei, im Docker fünf. Ohne
  Grafikkarte rechnet jede Seite ihr Bild mit SwiftShader auf mehreren Kernen; fünf Seiten nebeneinander überlasten
  den Rechner. Daneben lief nichts. Gegenprobe in der Sandbox (5 Kerne) mit `--workers=5`: 88 von 120 Tests rot,
  36,2 min, darunter alle sechs.
- **Entscheidung.** `workers: 2` in `frontend/playwright.config.ts` für alle Läufe außer der Zeitprüfung des Starts
  (weiter ein Worker). Die Tests selbst sind nicht geändert, keine Frist verlängert.
- **Damit erklärt** sind wohl auch die am 27.12. offenen roten Tests im Docker (`report` :95, `smoke` :37, `a11y` :57);
  die Zahl der Worker jenes Laufs ist aber nicht belegt.

## Flugzeuge gestrichen (28.12.2026)

- **Entscheidung des Betreibers:** „Flugzeuge über der Stadt“ (Phase 9, ADSB.lol) wird nicht gebaut und steht nicht
  mehr im Plan. Eine Begründung ist nicht festgehalten.
- Der Auftrag `data/raw/flugzeuge/AUFTRAG.md` und die Fixture `adsb-lol-2026-12-22.json` liegen lokal noch und sind
  nicht versioniert; Code dazu gab es nicht.

## Wann habe ich Sonne? (28.12.2026)

Auftrag `data/raw/sonne/AUFTRAG.md`. Rechnung in `frontend/src/engine/shade/`, Karte in
`frontend/src/components/sun/SunFeature.tsx`, Aussehen in `docs/DESIGN.md`.

- **Rechnung.** Der Tag in `Europe/Berlin` zerfällt in Abschnitte von fünf Minuten (288, an den Tagen der
  Zeitumstellung 276 und 300). Aus der Mitte jedes Abschnitts geht ein Strahl zur Sonne (`engine/sun.ts`, dieselbe
  Funktion wie das Licht der Stadt): am Boden 1 m darüber, an Wand und Dach 0,3 m vor der Fläche. Hindernisse sind die
  Dreiecke der Gebäude, wie das Bild sie zeichnet (`buildBuildings`, also echte Dachformen und der gedrehte First von
  „Mein Haus“), das Gelände (Schritte von 4 m über dem Raster) und die amtlichen Bäume als Ellipsoid über einem Stamm.
  Je Kachel ein Gitter mit Zellen von 16 m; der Strahl geht nur durch die Zellen auf seinem Weg.
- **Drei Zustände.** Sonne, hinter Bäumen, Schatten. Haus oder Gelände im Weg heißt Schatten, auch wenn davor ein Baum
  steht. „Hinter Bäumen“ steht für sich, weil die Kronenbreite geschätzt ist und die Daten kein Laub kennen.
- **Nur amtliche Bäume zählen.** Die gezeichneten Bäume im Wald ohne amtlichen Baum und die Einzelbäume aus
  OpenStreetMap mit fester Größe haben keine gemessene Höhe; der Auftrag verlangt Bäume mit gemessener Höhe.
- **Grenze 800 m.** Ein Strahl reicht in der Ebene höchstens 800 m (zwei Kacheln) und endet, sobald er 80 m über der
  Basis des Geländes liegt: Höher ragt nichts (höchstes Dach 71,6 m, höchster Baum 40,6 m, geprüft in
  `shade/city.test.ts` gegen die echten Kacheln). Ein 12 m hohes Haus wirft seinen Schatten erst bei einer Sonne
  unter 0,9° so weit, was 60 m über die Stelle ragt, unter 4,3°. Der Worker holt die Kacheln in Sonnenrichtung des
  Tags selbst, auch wenn sie nicht im Bild sind: gemessen 7 bis 12 von 120. Das Gelände zählt bis an den Rand seines
  Rasters.
- **Rand der Stadt.** Verlässt ein freier Strahl die bekannten Kacheln, solange er weniger als 12 m über der Stelle
  liegt, sagt die Karte: Dahinter ist nichts bekannt. 12 m: Höhe eines gewöhnlichen Hauses oder Baums.
- **Fehlt eine Kachel** (Netz weg), gibt es kein Teilergebnis, sondern „Die Rechnung ist gerade nicht möglich“.
- **„Auf einige Minuten genau“** steht in der Karte, weil die Tests es tragen: Wand nach Süden, einzelnes Haus mit von
  Hand gerechnetem Schatten, Baum, Hang, 21. Juni und 21. Dezember, Tag der Zeitumstellung und Dach treffen den
  gerechneten Wechsel auf einen Abschnitt von fünf Minuten (`shade/day.test.ts`). Das gilt für die Rechnung; was die
  Daten nicht kennen, nennt der Satz daneben.
- **Vorschau des Lichts.** Der Regler stellt nur das Licht der Stadt (`Engine.setLightPreview`), Züge, Autos, Wetter
  und Werte bleiben live. In der Vorschau gilt freier Himmel wie in der Rechnung: volle Sonne ohne Wolkendämpfung,
  Wolken werfen keinen Schatten, und die Schatten sind auf jeder Qualitätsstufe an, denn um sie geht es. „Heute“ ohne
  Regler lässt die Stadt bei jetzt. Schließen der Karte, Zurück und „Zurück zu jetzt“ stellen jetzt wieder her.
- **Bild und Rechnung sind zwei Wege.** Das Bild nutzt die Schattenkarte der Grafik, die Rechnung Strahlen gegen
  Dreiecke. `e2e/sun-picture.spec.ts` vergleicht beide an drei Stellen am Boden am 21. Juni: 40 Minuten vor und nach
  einem Wechsel aus dem Balken misst es die Helligkeit des Bodens um das Zeichen. Gemessen: 216 gegen 156 (Wechsel
  7:35 Uhr) und 176 gegen 135 (19:30 Uhr) an der Augsburger Straße, 240 gegen 159 (11:35 Uhr) an der Singoldstraße,
  238 gegen 159 (10:20 Uhr) an der Bahnhofstraße; verlangt sind 12 % Unterschied. Welcher Wechsel geprüft wird, hängt
  von der Stelle ab, die der Test findet. Grenzen des Bilds: Unter 2,9° Sonnenhöhe hält die Engine das Licht auf
  2,9° fest, damit die Schatten nicht ins Unendliche laufen; nahe Sonnenauf- und -untergang kann das Bild deshalb vom
  Balken abweichen. Die Schattenkarte ist gröber als die Rechnung.
- **Nicht gerechnet:** Bahnbrücken, Masten, Schilder, Ladesäulen, Züge und Autos. Im Bild
  werfen sie Schatten.
- **Laden.** Karte (`SunFeature`, 11,8 kB, gzip 5,1 kB) und Worker (124 kB, gzip 39,9 kB) lädt der Browser erst mit dem
  ersten Öffnen. Das Startpaket wächst um 3,3 kB (441,7 auf 445,0 kB; gzip 138,5 auf 139,4 kB): Knöpfe, Aufruf und die
  Methoden der Engine. Zeit bis zur Stadt (`npm run e2e:start`, je fünf Läufe abwechselnd gegen `main`, schnellster
  Lauf): Desktop 1085 ms gegen 1038 ms, Telefon 583 ms gegen 638 ms; die Läufe streuen in der Sandbox von 1,0 bis
  2,7 s, ein Unterschied ist nicht messbar.
- **Dauer.** `frontend/scripts/sun-measure.mjs` lässt den Baustein des Workers aus dem Produktions-Build im Hauptfaden
  laufen, weil die DevTools nur diesen bremsen. CPU vierfach gebremst (wie Lighthouse mobil): erster Tag samt Kacheln
  holen und aufbereiten 578 bis 624 ms, davon der Tag selbst 18 bis 21 ms; ein weiterer Tag 53 bis 155 ms. Sechsfach
  gebremst 786 bis 843 ms. Ohne Bremse 173 bis 198 ms. Die Dateien kamen vom selben Rechner; auf einem echten Telefon
  nicht gemessen.
- **Die Stelle bleibt im Browser.** Der Worker holt nur ganze Kacheln; `e2e/sun.spec.ts` prüft, dass keine Anfrage die
  Koordinaten trägt. Nichts im `localStorage`.
- **Abdeckung.** Neue Ausnahme: `engine/shade/sunWorker.entry.ts` (sechs Zeilen, bindet `serveSun` an `onmessage`),
  wie die Einstiege der anderen Worker. Die Logik steht in `shade/worker.ts` und ist gegen die echten Dateien aus
  `public/city` getestet. `webgl/SunSpot.ts` und die neuen Methoden in `webgl/Engine.ts` gehören zum ausgenommenen
  WebGL-Teil.
- **Offen für Thorsten:** an einem sonnigen Tag an drei Stellen nachsehen. Gerechnet für die Mitte der Anlage, wie
  OpenStreetMap sie führt (dort steht in der Stadt das Ortsschild); wenige Meter daneben verschieben sich die Zeiten
  an einer Schattenkante um Minuten. Für andere Tage: `SUN_SAMPLES=1 npx vitest run scripts/sun-samples.test.ts` mit
  anderen Daten oder in der Seite „Tag wählen“. Im Winter lassen kahle Bäume bei „hinter Bäumen“ Licht durch.
  - Seniorenfitnessplatz. 15.1.2027: Schatten bis 9:25, Sonne 9:25–9:40, hinter Bäumen bis 10:25, Sonne
    10:25–12:20, hinter Bäumen bis 12:35, Sonne 12:35–13:20, hinter Bäumen bis 13:55, Sonne 13:55–15:40, danach
    Schatten. 15.2.2027: Schatten bis 9:30, Sonne 9:30–10:10, hinter Bäumen bis 11:15, Sonne 11:15–11:50, hinter
    Bäumen bis 13:10, Sonne 13:10–15:30, danach Schatten. 15.3.2027: Schatten bis 7:40, Sonne 7:50–9:55, hinter Bäumen
    bis 11:10, Sonne 11:10–12:05, hinter Bäumen bis 12:45, Sonne 12:45–15:35, danach Schatten.
  - Freizeitanlage Südwest. 15.1.2027: Sonne 8:20–8:40, hinter Bäumen bis 9:05, Sonne 9:05–15:00, hinter Bäumen bis
    16:00, Sonne bis Sonnenuntergang 16:45. 15.2.2027: Sonne 8:05–16:40, hinter Bäumen bis 17:20, danach Schatten.
    15.3.2027: Sonne 7:20–16:10, hinter Bäumen bis 16:50, Sonne 16:50–17:50.
  - Spielplatz Wertachau. 15.1.2027: hinter Bäumen 8:40–13:10, Sonne 13:10–15:30, ab 15:40 Schatten. 15.2.2027:
    hinter Bäumen 7:40–13:10, Sonne 13:10–14:55, hinter Bäumen bis 16:45. 15.3.2027: hinter Bäumen 7:15–13:00, Sonne
    13:00–14:30, hinter Bäumen bis 15:30.

## Zeitprüfung des Starts nimmt den schnellsten von fünf Aufrufen (28.12.2026)

- **Anlass.** `npm run e2e:start` im Docker des Betreibers vor dem Push: Telefon `data-visible-ready` 2077 ms (Grenze
  1700), `data-visible-loaded` 1079 ms (Grenze 1500, grün), Desktop grün.
- **Nicht von „Wann habe ich Sonne?“.** In der Sandbox, vier Läufe je Stand im Wechsel, schnellster von drei am
  Telefon: `b02ce64` (mit Sonne) 738, 1452, 730, 1522 ms; `a30edbd` (davor) 1130, 1416, 1466, 1552 ms; `7f2321c` (vor
  „Menschen“) 1442, 719, 796, 1021 ms. Einzelne Aufrufe liegen auf jedem Stand bei etwa 0,7 s oder bei 1,4 bis 2,5 s.
- **Woher die zwei Lagen kommen.** Neun Aufrufe am Telefon mit mitgeschriebenen Bildern und langen Aufgaben: Zwischen
  `data-visible-loaded` und `data-visible-ready` entsteht 1 bis 4 s lang kein Bild, im Hauptfaden laufen dabei nur 60
  bis 250 ms. Die Zeit vergeht beim Zeichnen ohne Grafikkarte (SwiftShader). Vermutung, nicht bewiesen: Sind alle
  Kacheln vor dem nächsten Bild eingefügt, reicht eines; kommt eine während eines langen Bilds, braucht es ein zweites.
- **Entscheidung.** Fünf statt drei Aufrufe nach dem Aufwärmen, es zählt weiter der schnellste; die Grenzen bleiben.
  Der Test nennt jetzt alle Aufrufe in einer Zeile. Kosten: etwa 5 s je Lauf (beide Geräte zusammen 30 s).
- **Gemessen** in der Sandbox bei ruhigem Rechner, vier Läufe: alle grün, schnellster Aufruf am Telefon 702, 623,
  870 und 846 ms; einzelne Aufrufe 623 bis 2140 ms, 7 von 20 über 1400 ms. Unter Last (Load 6) dauert jeder Aufruf 2
  bis 7 s und der Test ist rot; im Docker des Betreibers nicht gemessen.
- **Offen.** Seit wann die langsame Lage häufiger ist als bei der Festlegung der Grenze (damals 0,7 bis 1,1 s), ist
  nicht geklärt; der Stand vor „Menschen“ wirkt schneller, zwölf Aufrufe belegen das nicht.

## Kioskmodus (28.12.2026)

Auftrag im Gespräch: `/kiosk` für Bildschirme, langsamer Rundflug, keine Bedienung (Plan Phase 9). Kein fester
Einsatzort; gezeigt werden Überschrift, Uhrzeit, die vier Werte und die Quellenzeile.

- **Rundflug als reine Funktion.** `engine/tour.ts` rechnet den Blick aus der Zeit: Die Richtung dreht sich
  gleichmäßig, einmal um die Stadt in 280 s (1,3 Grad je Sekunde), ohne anzuhalten. Dazu kommt die Kamera zweimal
  näher, erst zum Bahnhof (`PLACES.station`), dann zur Stadtmitte bei St. Michael: je 70 s ganze Stadt, 20 s hin, 30 s
  dort, 20 s zurück. Verworfen: Flüge von Station zu Station mit `flight()`; die Kamera hielte an jeder Station an und
  drehte dann wieder los. Der Abstand ändert sich im Verhältnis statt in Metern, sonst wirkt das Ende des Anflugs
  hastig. Vitest prüft: Die Schleife schließt ohne Sprung (unter 180 m/s auch im Übergang), der Blick bleibt in den
  Grenzen der freien Kamera.
- **Start.** Der Flug beginnt, wenn das Standbild geht, und gleitet 8 s lang vom Blick, den die Kamera hat
  (`tourFrom`). Hochkant ist das der Bahnhof der Startseite; der Rundflug zeigt auch dort die ganze Stadt, aus größerem
  Abstand (`fitDistance`).
- **Keine Bedienung.** Die Seite hat keinen Knopf, keinen Link und kein Feld und läuft ohne `PageShell` (kein
  Sprunglink, kein Formular „Fehler gefunden?“). Die Stadt liegt in einem Element mit `inert`: Maus, Finger, Mausrad
  und Tastatur erreichen weder das Canvas noch die Schilder; die Steuerung der Engine ist zusätzlich aus
  (`Engine.setTour`). Preis: `inert` nimmt die Stadt auch aus dem Baum für Screenreader; Überschrift, Werte und Quellen
  stehen daneben als Text. Der Mauszeiger ist versteckt.
- **Was sonst das Menü trägt, steht als Text in der Quellenzeile:** Karte und Gebäude, „Alle Quellen:
  singoldlive.de/ueber“ und „kein Angebot der Bahn, der BRB oder der Stadt“. Ohne „Adressen“: Der Kiosk zeigt keine.
- **Eigenes Markup statt Sonderfällen in `HeadCard` und `ValueBar`.** Die Schrift wächst mit der Fensterbreite
  (`clamp()` mit `vw`), auf 1920 × 1080 ist die Überschrift 46 px hoch, ein Wert 42 px. Werte und Quellenzeile stehen
  in einer Spalte am unteren Rand: Am Telefon bricht die Zeile um und schob sich sonst über die Werte (gefunden von
  `e2e/kiosk.spec.ts`). Die Schilder in der Stadt bleiben so groß wie auf der Startseite.
- **Dauerbetrieb** (`lib/kiosk.ts`). Screen Wake Lock hält den Bildschirm an, solange die Seite zu sehen ist; wo der
  Browser das nicht kann oder ablehnt, passiert nichts. In der Stunde ab 4 Uhr (Uhr des Geräts) lädt die Seite einmal
  neu, wenn sie mindestens zwei Stunden läuft und der Browser ein Netz meldet: So kommt ein neuer Build an. Die
  Live-Werte lädt sie wie die Startseite jede Minute, ein alter Stand ist gleich gekennzeichnet.
- **Nicht im ersten HTML.** Überschrift und Werte kommen beim Kiosk erst mit `/api/live`; das Budget für den Start
  gilt für die Startseite. Lighthouse misst `/kiosk` nicht: Die Seite zeichnet durchgehend.
- **Versteckt, nicht geheim.** `noindex`, nicht in `sitemap.xml`, in keinem Menü (`FrontendController::HIDDEN`). Wer
  die Adresse kennt, kann sie öffnen.
- **`prefers-reduced-motion`:** Die Kamera steht auf der ganzen Stadt. Ohne WebGL steht das Standbild.
- **Abdeckung.** Keine neue Ausnahme: Rechnung in `engine/tour.ts` und `lib/kiosk.ts` (Vitest), `Engine.setTour`
  gehört zum ausgenommenen WebGL-Teil und ist mit Playwright geprüft.
- **Nicht enthalten:** Parameter in der Adresse, ein Satz je Station, Sprung zum Bahnhof bei einfahrendem Zug.
- **Rückmeldung des Betreibers (29.12.2026):** Der Kioskmodus läuft auf einem 27-Zoll-Monitor. Zahlen zu Last, Wärme
  und Bildrate im Dauerbetrieb gibt es nicht. Ursprünglicher Punkt:
- **Nicht gemessen, offen für den Betreiber:** Last, Wärme und Bildrate im Dauerbetrieb auf echter Hardware (der
  Rundflug zeichnet jedes Bild; in der Sandbox ohne Grafikkarte wählt die Automatik die niedrigste Stufe), ob der
  Bildschirm am vorgesehenen Gerät wirklich an bleibt, und ob Schrift und Schilder aus der Ferne groß genug sind.

## Zeitraffer gestrichen (28.12.2026)

- **Entscheidung des Betreibers:** „Zeitraffer: der letzte Tag in 30 Sekunden“ (Phase 9) wird nicht gebaut und steht
  nicht mehr im Plan. Eine Begründung ist nicht festgehalten; Code dazu gab es nicht.
- **Stand der Daten davor:** Abspielbar wären nur die Zeitreihen aus `live_metric` (Solar, Summen der Ladepunkte,
  Zähler verspäteter und ausgefallener Züge, Wetter) und die Ereignisse aus `event`. Zugfahrten, Regenradar und der
  Status einzelner Ladesäulen liegen nur als letzter Stand in `live_snapshot` und ließen sich nicht zurückspielen.

## Amtliche Wetterwarnungen (28.12.2026)

Auftrag `data/raw/warnungen/AUFTRAG.md`: Wetterwarnungen des Deutschen Wetterdienstes für Schwabmünchen zeigen. NINA
(BBK) wird nicht gebaut, bis das BBK schriftlich zustimmt; Hochwasser bleibt draußen (Plan 3.6). Plan: Abschnitte 3.9
und 5.9, Phase 9.

- **Quelle und Lizenz.** WFS des DWD (`maps.dwd.de`, Layer `dwd:Warnungen_Gemeinden`), gefiltert auf die Warnzelle
  809772200 „Stadt Schwabmünchen“, ohne Geometrie. Der DWD stellt seine Geodaten unter CC BY 4.0 bereit. Der
  Quellenvermerk lautet „Wetterwarnungen: Deutscher Wetterdienst, CC BY 4.0“ und steht in der Karte, auf
  `/ueber#quellen`, auf `/methodik#warnungen` und in `/api/meta`. Die Texte der Warnung bleiben im Wortlaut; die Seite
  wählt aus, sortiert und schreibt Zeiten aus. **Offen:** ob deshalb „bearbeitet“ dazugehört wie beim Radar. Die
  Vorlagen des DWD waren aus der Umgebung, in der das entstand, nicht abrufbar (kein Netz).
- **Nur eine Quelle gebaut.** Die CAP-Dateien unter `opendata.dwd.de` sind die Ausweichlösung, falls all-inkl den
  WFS nicht erreicht. Das ist nicht gemessen (kein Netz, kein Deploy) und deshalb nicht gebaut.
- **Pflichtquelle.** `warnings`: Abruf alle 5 Minuten, veraltet nach 15, `required: true`. Damit antwortet
  `/api/status` mit 503 und der Watchdog meldet sich, wenn die Warnungen ausfallen. Preis: Ein Ausfall beim DWD färbt
  den Status rot, obwohl Züge und Wetter laufen. Das ist gewollt: Eine Seite, die Warnungen zeigt, soll nicht
  unbemerkt keine mehr bekommen. Zeitlimit des Abrufs 5 s (`app.warnings.timeout`), damit eine hängende Quelle den
  Cron nicht aufhält.
- **Stand.** Die Antwort nennt keine eigene Zeit. Als Stand zählt der letzte gelungene Abruf.
- **Streng lesen.** Kaputte Antwort, fehlendes Pflichtfeld oder unlesbare Zeit in einer einzigen Warnung: Der ganze
  Abruf gilt als gescheitert, der alte Stand bleibt und veraltet. Verworfen: die kaputte Warnung überspringen. Dann
  stünde „keine Warnung“ da, obwohl es eine gibt.
- **Was gezeigt wird.** Nur `STATUS` genau „Actual“ und `MSGTYPE` „Alert“ oder „Update“. Übungen, Tests und
  Aufhebungen erscheinen nie. Gültig von `ONSET` (sonst `EFFECTIVE`) bis `EXPIRES`.
- **Update ersetzt Vorgänger: eigene Regel.** Die Feldliste des Layers im Auftrag hat kein Feld für den Vorgänger
  (CAP `references`). Regel: gleiches Ereignis (`EC_II`, sonst `EVENT`), früher gesendet, Zeiträume überschneiden
  sich. `make samples` holt zusätzlich das Schema des Layers (`real-dwd-warnings-schema.json`), um zu sehen, ob es
  ein solches Feld doch gibt; dann die Regel darauf umstellen.
- **Stufen.** Minor 1, Moderate 2, Severe 3, Extreme 4, alles andere „ohne Stufe“. Gezeigt wird „Stufe 3 von 4“ als
  Wort und als Ziffer im Zeichen. Die Namen, die der DWD den Stufen gibt, und die Bedeutung von `URGENCY`, `MSGTYPE`
  und der Vorabinformation sind **nicht belegt** (CAP-Beschreibung nicht abrufbar). Deshalb unterscheidet die Seite
  nur die vier Stufen, wie der Auftrag es für diesen Fall vorsieht, und wertet `URGENCY` nicht aus. Die Farben sind
  eigene, nicht die des DWD, jede mit mindestens 4,5:1 auf der Tafel (`frontend/src/lib/warnings.test.ts`).
- **Drei Zustände.** `none`, `active`, `unknown`. Veraltet heißt `unknown`: „Wetterwarnungen gerade nicht
  abrufbar.“ mit Link zum DWD. Warnungen aus dem letzten Abruf bleiben mit Hinweis stehen, solange sie nach eigener
  Zeit gelten. Die Überschrift (Regel 1) nimmt nie einen veralteten Stand. Backend, Twig, React und Browser prüfen
  jeweils, dass bei veralteter Quelle nirgends „keine Warnung“ steht.
- **Überschrift.** Die Warnung ist Regel 1, alle anderen rücken eine Nummer weiter (jetzt acht Regeln). Text:
  Überschrift des DWD im Wortlaut, Komma, Zeitraum. Schwelle „Severe“ (`app.warnings.headline_severity`).
- **Ereignisse aus den Zeiten der Warnung, nicht aus dem Vergleich.** Der Cron baut den Stand „vorher“ Sekunden vor
  dem Abruf; ein Vergleich vorher/nachher sähe den Beginn nie. Beginn: Schlüssel aus Ereignis und Beginn. Ende:
  Schlüssel aus der Kennung; abgelaufen (auch bei hängender Quelle, über die gemerkten Warnungen in `LiveState`) oder
  nach frischem Abruf nicht mehr genannt. Kein Ende, wenn eine laufende Warnung zum selben Ereignis weitergeht.
- **Texte.** `HEADLINE`, `DESCRIPTION`, `INSTRUCTION` unverändert, Zeilenumbrüche bleiben, Großbuchstaben bleiben.
  Ausgabe nur als Text (Twig und React maskieren; Tests mit `<script>` in Backend, Vitest und Playwright). `WEB` wird
  nur zum Link, wenn es eine schlichte http(s)-Adresse ist, sonst `https://www.dwd.de/warnungen`.
- **Nichts dramatisieren.** Kein Effekt in der Stadt, kein Blinken, kein Ton; das Band hat keine Animation und keinen
  Übergang (`e2e/warnings.spec.ts`). `role="status"`, ab „Severe“ `role="alert"`; der Text der Meldung ändert sich
  nur, wenn sich die Warnungen ändern, sonst läse ein Screenreader sie bei jedem Abruf vor.
- **Name des Bands.** Erst mit `aria-label`; axe meldete `label-content-name-mismatch`. Jetzt ist der Name der
  sichtbare Text, davor für Screenreader „Amtliche Wetterwarnung ansehen:“.
- **`/datenschutz`** bleibt unverändert: Der Abruf geht vom Server aus, der Browser spricht nur mit `singoldlive.de`.

**Echte Muster seit dem 29.12.2026.** Der Betreiber hat `make samples` ausgeführt (13:44 Uhr UTC). Die Antwort für
die Stadt (keine Warnung) und die ersten vier der 40 Warnungen aus Bayern (Frost, Stufe 1) liegen in
`tests/Fixtures/sources/`, Tests dagegen in `WarningSetTest` und `WarningsTest`. Ergebnis:

- Feldnamen, Zeitformat (`2026-12-29T23:00:00Z`) und Form stimmen mit den Annahmen überein; `DwdWarningReader` liest
  alle 40 Warnungen unverändert. Leere Felder kamen in den 40 Warnungen nicht vor, ihre Form bleibt eine Annahme.
- Das Schema nennt kein Feld für den Vorgänger. Die eigene Regel „Update ersetzt Vorgänger“ bleibt.
- 39 der 40 Warnungen sind vom Typ „Update“, und keine hat ihren Vorgänger in der Antwort: Der Dienst liefert
  offenbar nur den jeweils letzten Stand. Die eigene Regel greift dann nicht und schadet nicht.
- Eine Kennung steht für viele Gemeinden. Für die Abfrage der einen Warnzelle der Stadt ist das ohne Folgen.
- Echte Werte, die von den gebauten abweichen: `SENDERNAME` „Deutscher Wetterdienst“, `WEB`
  „https://dwd.de/warnungen“.
- Am 29.12.2026 gab es keine Warnung für die Stadt, keine laufende und keine über Stufe 1. Diese Fälle baut weiter
  `tests/Support/BuiltWarnings.php`, jetzt mit den Feldern und Typen einer echten Warnung (ein Test vergleicht sie).
  Die Blöcke im Frontend (`frontend/src/test/warnings.ts`) sind weiter selbst gebaut.

Stand davor: Alle Antworten des DWD in den Tests baute `tests/Support/BuiltWarnings.php`, die Blöcke
im Frontend `frontend/src/test/warnings.ts`, in der Form, die der Auftrag beschreibt. Feldnamen, Zeitformat und die
Form leerer Felder sind damit Annahmen. Die Umgebung kam nicht ins Netz; `app:live:fetch-samples` holt drei Muster
(Stadt, 40 aus Bayern, Schema) nach `var/samples/real-dwd-warnings-*.json`. Der Punkt „Tests mit den echten Mustern“
aus dem Auftrag war deshalb nicht erfüllt, bis sie da waren.

**Nicht geprüft.**

- **Geprüft am 29.12.2026 (Betreiber):** all-inkl erreicht den WFS des DWD (`stale: false`, `ageMinutes: 1`,
  `lastAttempt.status: ok`). Die CAP-Dateien als Ausweichquelle braucht es nicht. Ursprünglicher Punkt: Abruf vom
  Server bei all-inkl. Nach dem Deploy:
  `curl -s https://singoldlive.de/api/status | jq '.sources.warnings'`. Erwartet: `stale: false`, `ageMinutes` unter
  15, `lastAttempt.status` ohne Fehler. Steht dort ein Fehler, die CAP-Dateien als Quelle messen.
- Der Testserver der Browserprüfung (`frontend/e2e/server.mjs`) schreibt kein Band ins erste HTML; das prüft
  `tests/Functional/Live/WarningsTest.php` am echten Twig, und ein Vitest-Test vergleicht dessen Aufbau mit React.
- `frontend/e2e/fixtures/meta.json` ist nicht neu erzeugt, dort fehlt die neue Quelle; die Oberfläche liest
  `meta.sources` nicht.
- Echter Screenreader: ob „alert“ einmal vorliest und nicht bei jedem Abruf.

## LCP der Startseite (28.12.2026)

Das Lighthouse-Budget der CI scheiterte wiederholt am LCP der Startseite (2,6 bis 3,5 s bei einer Grenze von 2,5 s),
ohne dass sich an der Seite etwas geändert hatte.

**Ursache.** React ersetzt das erste HTML des Servers (`createRoot`, keine Hydration). Läuft das Programm kurz nach dem
ersten Bild, verwirft Chrome die schon gezeichnete Quellenzeile als größtes Bild und zählt erst die von React
gezeichnete. Auf dem Testserver ohne echte Leitung geschieht das in jedem Lauf; Lighthouse rechnet dann Download und
Ausführung des Programms in den LCP ein, und der Wert hängt an der Geschwindigkeit des Runners. Gemessen mit Chromium
im Telefonformat: mit um 1,5 s verzögertem Programm, wie im echten Netz, ist der LCP das erste Bild (52 ms); ohne
Verzögerung meldet der Browser nur den Absatz von React, 40 bis 190 ms nach dem ersten Bild.

**Änderung.** `frontend/src/lib/firstHtml.ts`: `main.tsx` startet React erst, wenn der Browser das erste HTML als
größtes Bild gemeldet hat (`PerformanceObserver`, `largest-contentful-paint`, gepuffert). Sofort startet es ohne Inhalt
vom Server (alle Seiten außer der Startseite), im verdeckten Tab und in Browsern ohne diese Meldung; bleibt die Meldung
aus, nach 500 ms. Die Seite verliert dadurch höchstens das eine Bild, das ohnehin schon zu sehen ist. Das Budget bleibt
bei 2,5 s.

**Ergebnis.** Lighthouse in der Arbeitsumgebung, Startseite, vorher drei Läufe: LCP 2215, 1554 und 2403 ms. Nachher
fünf Läufe: 782 bis 792 ms, LCP gleich FCP, CLS 0. Auf dem Runner der CI noch nicht gemessen.

Nicht gewählt: Hydration (Twig-Vorlage und `frontend/e2e/server.mjs` müssten Zeichen für Zeichen zum ersten Render
passen) und ein höheres Budget (die Prüfung würde stumpfer).

## LCP von /ueber (29.12.2026)

Nach der Korrektur für die Startseite scheiterte das Lighthouse-Budget der CI an `/ueber`: LCP 2520 ms bei einer Grenze
von 2500 ms (in der Arbeitsumgebung 2417 bis 2474 ms).

**Ursache.** `/ueber` ist ein eigenes Stück (`lazy` in `App.tsx`). React zeichnete zuerst die Hülle mit leerem Inhalt
und hielt den Text hinter dem `Suspense` rund 300 ms zurück, auch wenn das Stück längst geladen war. Gemessen mit
Chromium im Telefonformat: erstes Bild nach 76 ms, der Absatz als größtes Bild nach 384 ms. Weil das größte Bild später
kam als das erste, rechnete Lighthouse ihm Download und Ausführung des ganzen Programms zu.

**Änderung.** `main.tsx` lädt das Stück der aufgerufenen Seite, bevor React das erste Mal zeichnet (`whenLoaded` in
`App.tsx`); die Seite zeichnet es dann direkt, ohne `lazy`. Der Text steht im ersten Bild von React. Das Stück bleibt
ein eigenes und wird weiter nur auf `/ueber` geladen (`e2e/about.spec.ts`), ebenso der Kiosk. Scheitert das Laden,
startet die Seite wie vorher.

**Ergebnis.** Im Browser kommt der Absatz mit dem ersten Bild (100 bis 116 ms statt 384 ms). Lighthouse in der
Arbeitsumgebung, je drei Läufe: `/ueber` 751 bis 752 ms statt 2417 bis 2474 ms, Startseite 781 bis 785 ms, die übrigen
Seiten unverändert. Auf dem Runner der CI noch nicht gemessen. Die 751 ms sind die Rechnung von Lighthouse, die ein
Programm ohne Blockade des ersten Bilds nicht mitzählt; wirklich gewonnen sind die 300 ms.

**Offen.** `/status` liegt bei 2402 bis 2414 ms, knapp unter der Grenze: Der Text dort braucht das Programm und die
Antwort von `/api/status`. Das ist keine Fehlmessung; wächst das Hauptpaket weiter, reißt die Seite das Budget. Abhilfe
wäre, die Antwort wie auf der Startseite ins erste HTML zu legen. Nicht gemacht, Entscheidung des Betreibers.

## Summen der Ladepunkte aus Singoldstrom (29.12.2026)

Auftrag des Betreibers: Singoldstrom liefert in `GET /api/charging-stations` seit 29.12.2026 das Feld `totals`
(`chargePoints`, `available`, `occupied`, `outOfService`, `unknown`, `withoutLive`; die fünf letzten ergeben zusammen
`chargePoints`). SingoldLive liest diese Summen und zählt nicht mehr selbst.

- **Wo.** Gelesen wird im Backend (`SingoldstromClient`, `App\Live\Model\ChargingTotals`), nicht im Browser: Der
  Browser spricht nur mit `singoldlive.de`. Die Summen liegen im Snapshot und kommen im Block `charging` von
  `/api/live` an (`chargePoints`, `available`, `occupied`, `outOfService`, `unknown`, `withoutLive`, dazu `live` und
  `liveUpdatedAt`). Das Feld `withoutStatus` des Blocks entfällt; je Standort bleibt es.
- **Anzeige.** Der Wert „Ladesäulen“ heißt „12 von 47 frei“: frei von allen Ladepunkten. Bisher stand dort „frei von
  denen, die frei oder belegt melden“, die Zahl hinter „von“ wird also größer. Darunter: „5 belegt, 1 außer Betrieb,
  29 ohne Status“. In der schmalen Zeile sind `unknown` und `withoutLive` zu „ohne Status“ zusammengefasst; die Ansicht
  „Ladesäulen“ hat Platz und trennt sie: „Status veraltet“ (`unknown`) und „kein Status verfügbar“ (`withoutLive`).
- **Kein Ladepunkt sagt frei oder belegt.** Dann steht nur „27 Ladepunkte“ da und darunter, was sie sind. „0 von 27
  frei“ würde behaupten, dass keiner frei ist; das weiß niemand. Diese Regel steht nicht im Auftrag.
- **Frische.** Singoldstrom nennt, wann es den Status zuletzt geholt hat (`liveSource.fetchedAt`). Ist das `null`
  oder älter als 30 Minuten (`ChargingStatus::LIVE_MINUTES`), zeigt die Seite keine Live-Zahl: nur „47 Ladepunkte“
  mit „Status gerade nicht abrufbar“, alle Säulen grau, keine Überschrift und kein Ereignis „alle belegt“. So macht
  es auch `/ladesaeulen` von Singoldstrom. Der Wortlaut folgt der Seite („gerade nicht abrufbar“ wie bei den
  Wetterwarnungen, „Status“ statt „Live-Status“), nicht dem Vorschlag im Auftrag. Die Grenze von 45 Minuten für den
  eigenen Abruf bleibt daneben bestehen: Danach gilt wie bisher „keine aktuellen Daten“, auch für die Zahl der
  Ladepunkte. Der Abschnitt „Veraltet“ oben (Ladesäulen „am eigenen Abruf, weil die Antwort keinen hat“) ist damit
  überholt: Die Antwort hat einen Zeitpunkt für den Status.
- **Abrufabstand.** Unverändert zehn Minuten, also seltener als die verlangten höchstens alle fünf Minuten.
- **`totals` fehlt: Fehler, kein Rückfall.** Bewusst so entschieden. Zuerst gab es einen Rückfall auf die eigene
  Zählung, weil die einzige echte Antwort im Repository (22.12.2026) das Feld nicht hatte und aus der Sandbox nicht
  zu prüfen war, ob Singoldstrom es ausliefert. Der Betreiber hat am 29.12.2026 `make samples` ausgeführt: Die
  Antwort hat `totals` (73 Ladepunkte, 25 frei, 5 belegt, 1 außer Betrieb, 0 veraltet, 42 ohne Status; die Summe geht
  auf). Der Rückfall ist deshalb wieder entfernt, SingoldLive zählt keine Summen mehr. Fehlt `totals` oder eine seiner
  sechs Zahlen, scheitert der Abruf (`SourceException`, Eintrag in `fetch_log`); der letzte gute Stand gilt weiter,
  bis er nach 45 Minuten veraltet. Snapshots von vor der Umstellung haben keine Summen und zählen als „keine Daten“,
  bis der nächste Abruf sie ersetzt (höchstens zehn Minuten nach dem Deployment).
- **Je Standort.** Farbe, Wort und Zahlen eines Standorts kommen weiter aus seinem Eintrag; `totals` kennt keine
  Standorte. Neu zählt dort mit, was das Register über die Live-Quelle hinaus kennt (`withoutLive` am Standort, Teil
  von `withoutStatus`); ein Standort mit `live: null` zählt wie bisher mit allen Ladepunkten des Registers.
- **Messreihen.** `charging.available`, `charging.occupied` und `charging.without_status` schreiben jetzt die Summen
  von Singoldstrom; `without_status` ist `outOfService + unknown + withoutLive`.
- **Tests.** `real-singoldstrom-charging-stations.json` ist die echte Antwort vom 29.12.2026 (die ersten vier
  Standorte; `totals` zählt alle). Die übrigen Quell-Fixtures bleiben vom 22.12.2026, die Uhr der Tests auch: Der
  Status der echten Antwort ist deshalb eine Woche jünger als diese Uhr (er liegt in ihrer Zukunft) und gilt als aktuell. Selbst gebaut sind die
  Fälle, die die echte Antwort nicht enthält (`SourceResponses::chargingTotals()`): `fetchedAt` ist `null` oder älter
  als 30 Minuten, `totals` fehlt oder ist unvollständig, alle Ladepunkte ohne Status, dazu die Zahlen aus dem Beispiel des
  Auftrags. In `frontend/e2e/fixtures/live.json` sind der Block
  `charging` und der Wert „Ladesäulen“ von Hand auf die neue Form gebracht (acht Ladepunkte, „1 von 8 frei“).

## Fixtures des Frontends aus den echten Antworten (30.12.2026)

Auftrag des Betreibers (30.12.2026): `frontend/e2e/fixtures` aus den echten Quell-Fixtures neu erzeugen.

- **Erzeugt, nicht geschrieben.** `tests/Functional/Live/FrontendFixtureTest.php` lässt die Cronjobs `live` und `daily`
  gegen die echten Antworten laufen und vergleicht `/api/live`, `/api/events` und `/api/status` mit `live.json`,
  `events.json` und `status.json`; `UPDATE_FIXTURES=1` schreibt sie neu (wie schon `RadarFixtureTest`). Weicht das
  Backend ab, scheitert PHPUnit. Die Ergänzungen von Hand (`generatedAt`, Block `charging`) entfallen.
- **Uhr.** Die Tests des Frontends stehen jetzt auf Dienstag, 22.12.2026, 18:17 Uhr, der Uhr von `LiveTestCase`
  (vorher Montag, 21.12.2026, 19:15 Uhr). Die selbst gebauten Warnungen (`src/test/warnings.ts`) und die Radarfront
  (`radar-front.json`, Lauf 18:15 Uhr) sind mitgezogen. Tests mit eigener Uhr (Öffnungszeiten, Sonne, Mittagsbilder)
  bleiben, wo sie waren.
- **Was die echten Antworten zeigen:** Nebel, pünktliche Züge, „25 von 73 frei“, keine Warnung, dazu `headline.short`,
  die Blöcke `rain` und `warnings` und in `/api/status` die Quellen Radar und Warnungen. Hinter `rain` steht weiter
  das selbst gebaute trockene Radar (`BuiltRadar::dry`): Die echte Antwort von Bright Sky ist eine Woche jünger als
  die Uhr. Im README der Fixtures steht das.
- **Schneefall, verspäteter Zug, belegter Standort** kommen in den echten Antworten nicht vor. Dafür gibt es
  `live-altered.json` und `events-altered.json`: derselbe Lauf mit `SourceResponses::snowfall()`, `lateTrain()` und
  `occupiedSite()`, ohne Radar. Sie heißen so, weil sie keine echten Antworten mehr sind; der Testserver liefert sie
  nicht, ein Test setzt sie ausdrücklich ein (`altered()`, `serveAltered()`).
- **Ladesäulen.** Die erfundene Säule „Musterstraße 1“ lag am Bahnhof. Die vier echten Standorte liegen 1,3 bis 2,1 km
  davon entfernt. Die Tests fliegen deshalb über die Liste oder die Pfeiltasten zur Augsburger Str. 82. Folge am
  Telefon: Im ersten Blick steht kein Schild mehr ganz im Bild („Bahnhof“ ist links angeschnitten und deshalb
  ausgeblendet); `e2e/warnings.spec.ts` rückt den Blick dafür nach Westen. Ob der erste Blick am Telefon ein Schild
  zeigen soll, ist offen für den Betreiber.
- **Nicht neu erzeugt:** `meta.json`. Die Antwort nennt die Version der Stadtdaten; ein Vergleich im Backend-Test
  bräche bei jedem Lauf von `make city`.

## Karte „Gerade passiert“ (30.12.2026)

Auftrag und Entscheidung des Betreibers (30.12.2026): Die Ereignisse bekommen eine Karte über der Stadt, sie öffnet
sich mit einem Tipp auf die Überschrift. Der Entwurf in `starter/` zeigt keine Ereignisse, eine Vorlage gab es nicht.

- **Knopf unter der Überschrift.** Im Kopf liegt in der Zelle der Überschrift ein leerer Knopf gleicher Größe
  (`HeadCard`, am Telefon 44 px hoch); die Überschrift liegt darüber und lässt Tipps durch. Die Überschrift bleibt so
  ein `h1` mit reinem Text (zwei Zeilen am Telefon, lange und kurze Form), und der Knopf hat einen eigenen Namen:
  „Gerade passiert zeigen“, mit `aria-expanded`. Ein Knopf im `h1` hätte den Namen der Überschrift getragen und die
  Kürzung auf zwei Zeilen gebrochen. Dasselbe Markup steht im ersten HTML (`_live_hero.html.twig`, `e2e/server.mjs`).
- **Karte.** `EventsCard` in der Hülle aller Karten (`StageCard`): am Desktop unter dem Kopf, am Telefon als Blatt.
  Zweiter Tipp, × und Escape schließen. Die Stadt bewegt sich nicht. Region „Ansicht Gerade passiert“, damit sie nicht
  heißt wie der Abschnitt der Textfassung.
- **Ein Abruf.** `/api/events` lädt die Startseite einmal, für die Textfassung und die Karte.
- **Offen für den Betreiber:** Dass die Überschrift tippbar ist, zeigt nur der Zeiger (hellerer Grund, Hinweistext).
  Am Telefon gibt es kein Zeichen dafür. Ein kleiner Pfeil an der Überschrift wäre möglich, kostet dort aber Platz.

## Die drei Seiten verlinken aufeinander (30.12.2026)

Entscheidung des Betreibers (30.12.2026) zur offenen Frage aus Plan Abschnitt 10: ja. Die Querverweise waren am
22.12.2026 entfernt worden.

- **Diese Seite** verlinkt beide Schwestern seit dem 26.12.2026 unter `/ueber` mit je einem Satz
  (`AboutPage.tsx`). Dabei bleibt es: kein Eintrag im Menü, kein Link in den Karten.
- **Offen für den Betreiber:** Die Links zurück von `singoldstrom.de` und `singoldtakt.de` entstehen in deren
  Repositories.

## Wortlaut der Quellenangaben für LoD2 und ODbL (30.12.2026)

Entscheidung des Betreibers (30.12.2026) zur offenen Frage aus Plan Abschnitt 10. Die Quellenzeile und `/ueber#quellen`
nennen die Bayerische Vermessungsverwaltung jetzt gleich, die ODbL steht mit vollem Namen und Link da.

- **Quellenzeile** (`SourceLine.tsx`, `templates/_live_hero.html.twig`, `frontend/e2e/server.mjs`): „Gebäude und
  Adressen: Bayerische Vermessungsverwaltung – www.geodaten.bayern.de, CC BY 4.0, bearbeitet“. „CC BY 4.0“ bleibt der
  Link zur Lizenz, die Adresse der Geodaten steht als Text.
- **Abweichung, offen für den Betreiber:** Die Entscheidung nennt den Vorsatz „Gebäude:“. Geblieben ist „Gebäude und
  Adressen:“ wie am 24.12.2026 festgelegt (oben, „Hauskarte für Desktop und Telefon“), weil die Adressen der Hauskarte aus derselben Quelle
  stammen und sonst in der Zeile ohne Angabe wären. Soll dort nur „Gebäude:“ stehen, ist es ein Wort in drei Dateien.
- **360 px:** Die Zeile bricht jetzt auf drei statt zwei Zeilen um, nichts ist abgeschnitten, die vier Werte bleiben
  frei (`e2e/smoke.spec.ts`).
- **`/ueber#quellen`** (`Sources.tsx`): Beim Eintrag „Gebäude, Adressen und Bodenhöhen“ ist „CC BY 4.0“ verlinkt wie
  bei den Bäumen. Bei der Karte steht „Open Database License (ODbL 1.0)“ mit Link auf
  `https://opendatacommons.org/licenses/odbl/1-0/`; der Satz zu den Kartendateien nennt weiter kurz „die ODbL“.
- **Kiosk** (`KioskPage.tsx`, Nachtrag des Betreibers vom 30.12.2026): „Gebäude: Bayerische Vermessungsverwaltung –
  www.geodaten.bayern.de, CC BY 4.0, bearbeitet“, ohne Link, weil dort nichts bedienbar ist. „Gebäude:“ ohne
  Adressen, weil der Kiosk keine Hauskarte zeigt.
- **`/api/meta`** (`MetaController::SOURCES`, Nachtrag des Betreibers vom 30.12.2026): Beim Eintrag „Gebäude“ steht
  als `attribution` „Bayerische Vermessungsverwaltung – www.geodaten.bayern.de, CC BY 4.0, bearbeitet“ statt
  „… (bearbeitet)“, gebaut wie der Eintrag der Buslinien. Bei der Karte bleibt `license` das Kürzel „ODbL 1.0“ wie
  „CC BY 4.0“ bei den anderen; der volle Name steht auf `/ueber#quellen`.

## Wetter am Abend in `/api/live` (02.01.2027)

Auftrag des Betreibers (02.01.2027): Die API liefert auch das Wetter am Abend, alle Stunden von 18 bis 24 Uhr, vorerst
nur in der API.

- **Quelle.** Derselbe Abruf von Open-Meteo wie bisher, zusätzlich `hourly=…&forecast_days=2` (Plan 3.3). Keine neue
  Quelle, keine neue Lizenz, kein weiterer Abruf. Zwei Tage in UTC, weil der Abend des Ortstages kurz nach Mitternacht
  Ortszeit sonst im nächsten UTC-Tag läge. Alle Stunden stehen im Schnappschuss des Wetters; die Auswahl trifft erst
  die Antwort, mit der Uhr der Anfrage.
- **Feld.** `weather.evening` in `/api/live`: Liste mit `time` (UTC), `temperature`, `weatherCode`, `cloudCover`,
  `precipitation`, `snowfall`, `windSpeed`, `windDirection`. Temperatur, Wetterlage, Bewölkung und Wind gelten zur
  vollen Stunde; Niederschlag und Schneefall sind nach der Beschreibung von Open-Meteo die Summen der Stunde davor.
  Schneehöhe, Sichtweite und Tag/Nacht sind nicht dabei.
- **Eigene Regel: „18 bis 24 Uhr“ heißt beide Enden eingeschlossen**, also sieben Stunden von 18:00 bis 00:00 Uhr
  Ortszeit des laufenden Tages. Stunden, die schon vorbei sind, bleiben in der Liste (es sind Modellwerte, keine
  Messung). Ab Mitternacht gilt der Abend des neuen Tages.
- **Lücken.** Eine Stunde ohne Zeit oder ohne einen der Werte fehlt in der Liste. Fehlt der Block `hourly` ganz oder
  ist das Wetter veraltet (über 90 Minuten), ist die Liste leer. Das aktuelle Wetter fällt deshalb nie aus.
- **Nicht angezeigt.** Keine Karte, kein Wert, keine Überschrift, kein Ereignis nutzt die Vorhersage; deshalb steht
  sie auch nicht auf `/methodik`. Kommt eine Anzeige, gehört sie dort als Modellwert hin.
- **Offen für den Betreiber: echte Antwort fehlt.** Die Sandbox erreicht Open-Meteo nicht. Die echte Antwort vom
  22.12.2026 (`real-open-meteo-current.json`) hat keinen Block `hourly`; die Tests bauen ihn selbst
  (`SourceResponses::hourlyForecast()`, so gekennzeichnet, Form nach der Dokumentation von Open-Meteo). Die Fixtures
  des Frontends haben deshalb `evening: []`. `make samples` holt die Antwort jetzt mit `hourly`; wer sie ablegt, stellt
  die Uhr der Tests nach (README der Fixtures). Bis dahin ist die Form von `hourly` nicht gegen eine echte Antwort
  geprüft.
