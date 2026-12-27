# Stadtdaten aktualisieren

Gebäude (LoD2) einmal im Jahr, oder wenn in der Stadt sichtbar gebaut wurde; die Karte (OpenStreetMap) mindestens
vierteljährlich, denn Öffnungszeiten ändern sich öfter als Gebäude. Dann `public/city` neu bauen.
Gebaut wird in GitHub Actions (`.github/workflows/build-city.yml`), das Ergebnis kommt als
Pull Request nach `main`. Format der Dateien: `scripts/city/FORMAT.md`.

## Was wo liegt

| Datei                        | Quelle                                                     | Lizenz    |
|------------------------------|------------------------------------------------------------|-----------|
| `schwabmuenchen-lod2.zip`    | LoD2 der Bayerischen Vermessungsverwaltung, sechs Kacheln  | CC BY 4.0 |
| `map.osm`                    | OpenStreetMap, Ausschnitt 48,16 bis 48,20 N, 10,728 bis 10,776 E | ODbL |
| `avv/GTFS_AVV.zip`           | Fahrplan des AVV (GTFS), für die Buslinien                 | CC BY 4.0 |
| `dgm1/*.tif`                 | Geländemodell DGM1 der Bayerischen Vermessungsverwaltung   | CC BY 4.0 |
| `baeume/schwabmuenchen-baeume.gpkg` | Einzelbäume der Bayerischen Vermessungsverwaltung, auf die Stadt zugeschnitten | CC BY 4.0 |

Alle liegen auf dem Branch `daten-lod2` (nie auf `main`) und lokal in `data/raw/` (nicht versioniert); die Einzelbäume
legt der Betreiber dort ab (offen seit 27.12.2026, bis dahin zeichnet der Workflow die Bäume wie vorher). Der Workflow
liest nur den jüngsten Stand des Branches.

## Ablauf

1. **LoD2 holen.** Im OpenData-Angebot der Bayerischen Vermessungsverwaltung (www.geodaten.bayern.de, Datensatz LoD2)
   die sechs CityGML-Kacheln laden: `628_5334`, `628_5336`, `628_5338`, `630_5334`, `630_5336`, `630_5338`
   (Ostwert und Nordwert in Kilometern, UTM 32). Als `schwabmuenchen-lod2.zip` packen, die sechs `*.gml` direkt im
   Archiv, ohne Unterordner.
2. **OSM holen.** Derselbe Ausschnitt und dieselbe Abfrage wie im Workflow, mit generischem User-Agent:

   ```sh
   query='[out:xml][timeout:300];node(48.16,10.728,48.20,10.776)->.n;way(bn.n)->.w;node(w.w)->.wn;(rel(bn.n);rel(bw.w);)->.r;(.n;.wn;.w;.r;);out meta;'
   curl --fail --silent --show-error --user-agent 'singoldlive-city-build/1.0' \
     --data-urlencode "data=${query}" --output data/raw/map.osm https://overpass-api.de/api/interpreter
   ```

3. **Lokal bauen und prüfen.** Beide Dateien nach `data/raw/` legen, dann `make city` und `make city-test`.
   Die Tests in `scripts/city/tests/test_check_values.py` vergleichen mit den Prüfgrößen aus Abschnitt 6 von
   `docs/PLAN.md`. Mit neuen Daten weichen die Zählwerte ab (Gebäude, Adressen, Straßennamen, Bäume, Ladestandorte);
   das ist erwartet. Nicht abweichen dürfen Nullpunkt und Ausschnitt, die Zahl der LoD2-Kacheln (sechs), das Budget
   des Startblicks (700 kB mit gzip) und die Bytegleichheit zweier Läufe. Die Höhen von St. Michael (68,8 m) und
   Wasserturm (42,3 m) ändern sich nur, wenn die Vermessungsverwaltung neu gemessen hat: jede Abweichung ansehen.
4. **Prüfgrößen nachziehen.** Sind die Abweichungen plausibel, die neuen Werte in `test_check_values.py` und in
   Abschnitt 6 von `docs/PLAN.md` eintragen, mit Datum der Rohdaten. Keinen Wert schätzen: Es gilt, was der Lauf
   ausgibt.
5. **Rohdaten auf `daten-lod2` ablegen.** Beide Dateien dort ersetzen und pushen. So baut der Workflow aus genau den
   Dateien, gegen die lokal geprüft wurde, und der Stand bleibt nachvollziehbar.
6. **Workflow starten.** `Build city data` von Hand starten, `overpass` aus lassen (sonst holt er einen neueren
   OSM-Auszug als den geprüften). Er baut `public/city`, die Prüfsummen für den Decoder
   (`frontend/src/engine/city-digest.json`) und die Standbilder (`public/city/still.webp`, `still-phone.webp`) und
   öffnet einen Pull Request vom Branch `city-data`. Fallen die Tests durch, entsteht der Pull Request trotzdem, das
   Ergebnis steht in seiner Beschreibung, und der Lauf endet rot.
7. **Pull Request prüfen.** Er startet die CI nicht von selbst: einmal schließen und wieder öffnen. Den Commit mit
   den neuen Prüfgrößen (Schritt 4) vorher nach `main` bringen oder in denselben Pull Request legen. Zählwerte und
   Größen in der Beschreibung mit dem lokalen Lauf vergleichen, das Standbild ansehen.
8. **Zusammenführen und deployen** wie in `docs/DEPLOYMENT.md`.

## Einzelbäume jährlich erneuern

Die Bayerische Vermessungsverwaltung gibt die Einzelbäume als OpenData heraus (Produktseite
https://geodaten.bayern.de/opengeodata/OpenDataDetail.html?pn=einzelbaeume, CC BY 4.0), je Los eine GeoPackage-Datei.
Schwabmünchen liegt im Los `126027 Königsbrunn` (am 27.12.2026: Aktualität 2026, 265 MB). Einmal im Jahr, oder wenn die
Übersicht des Amts eine neue Aktualität nennt:

1. `https://geodaten.bayern.de/odd/m/8/baeume3d/data/126027_baeume.gpkg` nach `data/raw/baeume/126027_baeume.gpkg` laden.
2. **Zuschneiden.** Das Los ist für GitHub zu groß (100 MB je Datei). `make trees-crop` schreibt die Bäume im Ausschnitt
   plus 100 m Rand nach `data/raw/baeume/schwabmuenchen-baeume.gpkg` (am 27.12.2026: 28 515 Bäume, 1,6 MB); zwei Läufe
   geben dieselbe Datei.
3. `make city` nimmt die zugeschnittene Datei (sonst das ganze Los) und schreibt den Prüfbericht nach
   `var/trees-report.md`: Zahl der Bäume, Höhen, Lage in Wald, Gebäuden, Wasser, Gleisen und Straßen, Abstand zu den
   Einzelbäumen aus OpenStreetMap, größte Kachel und der Vergleich von `dgmhoehe` mit DGM1. Den Bericht lesen, dann
   `make city-test` und die Prüfgrößen in `test_official_trees` und Abschnitt 6 von `docs/PLAN.md` nachziehen.
4. Die zugeschnittene Datei auf `daten-lod2` unter `baeume/schwabmuenchen-baeume.gpkg` ablegen (das ganze Los nie) und den
   Workflow starten wie oben (Schritte 5 bis 8). Fehlt die Datei dort, zeichnet der Workflow die Bäume wie vor dem
   27.12.2026 und sagt das im Pull Request.

## Fahrplan nach jedem Fahrplanwechsel erneuern

Der Fahrplan des AVV ändert sich mit jedem Fahrplanwechsel (meist Mitte Dezember, dazu Baustellenfahrpläne). Ist er
abgelaufen, zeigt die Karte einer Haltestelle „Fahrplan abgelaufen“ statt der Linien und `/api/status` einen Hinweis.

1. Den aktuellen GTFS-Feed beim AVV laden (Open Data, CC BY 4.0) und als `data/raw/avv/GTFS_AVV.zip` ablegen.
2. `make city` baut `public/city` neu und schreibt den Prüfbericht nach `var/stops-report.md`: je Haltestelle die
   Linien laut AVV und laut OSM nebeneinander, Haltestellen nur in einer Quelle, Steige außerhalb des Mittels und wie
   Ziele ausgeschrieben werden. Den Bericht lesen; unbekannte Abkürzungen in Zielen in `ABBREVIATIONS`
   (`scripts/city/gtfs.py`) ergänzen. Haltestellen ohne Linie bekommen kein Schild, bis sie in
   `CONFIRMED_WITHOUT_LINES` (`scripts/city/stops.py`) bestätigt sind.
3. `make city-test`, dann die Datei auf `daten-lod2` unter `avv/GTFS_AVV.zip` ablegen und den Workflow starten wie oben
   (Schritte 5 bis 8). Fehlt die Datei dort, baut der Workflow die Haltestellen ohne Linien und sagt das im Pull
   Request.
4. Ändert der AVV den Rufbus AktiVVo (Bedienzeit, Telefon, Buchung), `app.rufbus` in
   `config/packages/singoldlive.yaml` anpassen und das Prüfdatum setzen.

## Was danach von selbst geschieht

- `manifest.json` trägt eine neue `dataVersion` (Hash über alle Dateien). Der Service Worker leert daraufhin den Cache
  der Stadt; installierte Apps laden die Kacheln neu.
- `dataDate` (jüngster Zeitstempel im OSM-Auszug) erscheint über `/api/meta` als Stand der Stadtdaten.

## Was von Hand zu prüfen bleibt

- Startseite auf Telefon und Desktop: Bahnhof, Gleise und Bahnsteige liegen, wo die Züge fahren. Der Lauf warnt, wenn
  ein Zugweg nicht verbunden ist oder ein Silo oder Schlot außerhalb des Ausschnitts liegt; Warnungen im Protokoll lesen.
- Adresssuche mit einer Adresse aus einem Neubaugebiet.
- Ortsschilder (`public/city/places-osm.json`): Die Liste ansehen. Neue oder umbenannte Supermärkte, Schulen, Bäder,
  Sporthallen und Spielplätze kommen aus OpenStreetMap; die Zahl je Art steht als Prüfgröße in `test_check_values.py`.
- Bushaltestellen: Prüfbericht `var/stops-report.md` (siehe oben).
- Orte mit Öffnungszeiten (`public/city/pois-osm.json`): Prüfbericht `var/pois-report.md` aus `make city` lesen: Zahl je
  Gruppe, weggelassene Orte mit Grund und Arten, die nicht in der Tabelle stehen. Neue Arten nicht raten, sondern
  entscheiden und in `scripts/city/pois.py` eintragen. Die nicht verstandenen Zeiten nennt `frontend/src/hours/crossCheck.test.ts`
  (Fixture `frontend/src/hours/fixtures/osm-opening-hours.json` aus dem neuen Auszug erneuern).
- Quellenangaben auf `/ueber#quellen` (`frontend/src/components/layout/Sources.tsx`), in `/api/meta` und in den Karten: Hat eine Quelle Wortlaut oder Lizenz geändert, dort nachziehen.
