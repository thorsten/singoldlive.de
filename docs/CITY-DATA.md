# Stadtdaten aktualisieren

Einmal im Jahr, oder wenn in der Stadt sichtbar gebaut wurde: Gebäude (LoD2) und Karte (OpenStreetMap) neu holen und
`public/city` neu bauen. Gebaut wird in GitHub Actions (`.github/workflows/build-city.yml`), das Ergebnis kommt als
Pull Request nach `main`. Format der Dateien: `scripts/city/FORMAT.md`.

## Was wo liegt

| Datei                        | Quelle                                                     | Lizenz    |
|------------------------------|------------------------------------------------------------|-----------|
| `schwabmuenchen-lod2.zip`    | LoD2 der Bayerischen Vermessungsverwaltung, sechs Kacheln  | CC BY 4.0 |
| `map.osm`                    | OpenStreetMap, Ausschnitt 48,16 bis 48,20 N, 10,728 bis 10,776 E | ODbL |

Beide liegen auf dem Branch `daten-lod2` (nie auf `main`) und lokal in `data/raw/` (nicht versioniert). Der Workflow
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
   (`frontend/src/engine/city-digest.json`) und das Standbild für Browser ohne WebGL (`public/city/still.webp`) und
   öffnet einen Pull Request vom Branch `city-data`. Fallen die Tests durch, entsteht der Pull Request trotzdem, das
   Ergebnis steht in seiner Beschreibung, und der Lauf endet rot.
7. **Pull Request prüfen.** Er startet die CI nicht von selbst: einmal schließen und wieder öffnen. Den Commit mit
   den neuen Prüfgrößen (Schritt 4) vorher nach `main` bringen oder in denselben Pull Request legen. Zählwerte und
   Größen in der Beschreibung mit dem lokalen Lauf vergleichen, das Standbild ansehen.
8. **Zusammenführen und deployen** wie in `docs/DEPLOYMENT.md`.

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
- Quellenangaben im Footer und auf `/methodik`: Hat eine Quelle Wortlaut oder Lizenz geändert, dort nachziehen.
