# Entscheidungen

Abweichungen vom Plan (`docs/PLAN.md`) und Wahl zwischen Alternativen, jeweils mit Begründung. Offene Punkte für den
Betreiber stehen gesammelt am Anfang.

## Offen für Thorsten

Punkte, die ohne den Betreiber nicht zu erledigen sind. Die Haken in `docs/PLAN.md` fehlen genau dort.

| Punkt                                                                                                   | Phase |
|---------------------------------------------------------------------------------------------------------|-------|
| `build` prüfen und nach `main` bringen; `main` auf GitHub als Standardbranch setzen (Push nur durch ihn) | 0     |
| Domain `singoldlive.de`, PHP 8.5 und Document Root `public/` im KAS, MariaDB anlegen, `.env.local` per FTP | 0     |
| GitHub-Secrets im Environment `production`: `FTP_SERVER`, `FTP_USERNAME`, `FTP_PASSWORD`, `IMPORT_TOKEN` | 0     |
| Ersten Deploy aus der Action auslösen und den Smoke-Test abwarten (Meilenstein Phase 0)                  | 0     |
| Kontaktadresse im Impressum: vorerst `thorsten@singoldtakt.de`, eigene Adresse für `singoldlive.de`?     | 0     |
| Kürzester Cron-Abstand im KAS (Plan, Abschnitt 10); Cronjobs `live` und `daily` einrichten               | 4     |
| Kontakt im User-Agent der Abrufe: vorerst die Projekt-URL, keine Mailadresse (siehe unten)               | 4     |
| Meilenstein Phase 4: 24 Stunden Betrieb ohne Lücke, Stichprobe von zehn Zügen gegen `singoldtakt.de`     | 4     |
| Workflow `build-city.yml` einmal von Hand starten und den Pull Request prüfen                            | 2     |
| `map.osm` auf `daten-lod2` legen, damit der Workflow den Stand der Prüfgrößen nutzt (sonst Overpass)     | 2     |
| Phase 1 (Messung auf echten Geräten) und damit Phase 3                                                  | 1, 3  |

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
Singoldtakt. Die Kontaktadresse ist vorerst die von Singoldtakt, bis es eine eigene gibt (offen, siehe oben).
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
