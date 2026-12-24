# Format der Stadtdaten (`public/city/`)

Erzeugt von `python -m scripts.city.build` (siehe `Makefile`, Ziel `city`). Formatversion **1**.
Die Python-Referenz zum Lesen ist `decode_tile` in `scripts/city/tiles.py`; die Tests prüfen Schreiben und Lesen
gegeneinander.

## Koordinaten

- Nullpunkt 48,1785 N, 10,7625 E. `x` zeigt nach Osten, `z` nach Süden, Einheit Meter.
  Umrechnung wie im Entwurf: `x = (lon − 10,7625) · 111320 · cos(48,1785°)`, `z = (48,1785 − lat) · 110574`.
  LoD2 kommt in UTM 32 (EPSG:25832) und wird mit pyproj erst nach WGS84 und dann so umgerechnet.
- Alle Koordinaten sind ganze **Dezimeter** (Quantisierung 0,1 m, gerundet wie Pythons `round`).
- Ausschnitt `x` −2560 bis 1000, `z` −2378 bis 2043 Meter.
- Kachel `(i, j)` deckt `x` von `i·400` bis `(i+1)·400` und `z` von `j·400` bis `(j+1)·400` Meter ab
  (`i = floor(x / 400)`, wie `kachel()` im Entwurf). Ursprung einer Kachel in Dezimetern: `(i·4000, j·4000)`.

## Dateien

| Datei                        | Inhalt                                                | Lizenz     |
|------------------------------|-------------------------------------------------------|------------|
| `manifest.json`              | Version, Prüfsummen, Grenzen, Kacheln, Lizenzen, Startblick | beides, je Datei getrennt ausgewiesen |
| `lod2/x{i}z{j}.bin`          | LoD2-Gebäude einer Kachel                             | CC BY 4.0  |
| `osm/x{i}z{j}.bin`           | OSM-Gebäude, Flächen, Wege, Bahnsteige, Bäume, Silos, Schlote einer Kachel | ODbL 1.0 |
| `osm/trains.bin`             | die zwei Zugwege (Süd–Nord und zurück), ganze Stadt    | ODbL 1.0   |
| `osm/water.bin`              | Wasserläufe der ganzen Stadt, ungeschnitten und in Fließrichtung (Abschnitt Wege, nur Art 8); für das Gelände | ODbL 1.0 |
| `terrain/lod2-terrain.dat`   | Höhenraster (10 m) aus den Bodenhöhen der LoD2-Gebäude und Bodenhöhe je Gebäude; Aufbau in `terrain.py`, im Manifest unter `terrain` | CC BY 4.0 |
| `osm/paths.bin`              | Wegenetz für Wege zu Fuß und mit dem Rad, ganze Stadt; lädt erst mit der Routenplanung | ODbL 1.0 |
| `addresses-lod2.json`        | amtliche Adressen aus LoD2 (xAL)                      | CC BY 4.0  |
| `addresses-osm.json`         | Adressen aus OpenStreetMap, auch an LoD2-Gebäuden     | ODbL 1.0   |
| `places-osm.json`            | Orte für Schilder: Supermärkte, Schulen, Bäder, Sporthallen, Spielplätze | ODbL 1.0 |
| `stops-osm.json`             | Bushaltestellen: Lage, Name, Wartehäuschen, Bank, Barrierefreiheit | ODbL 1.0 |
| `stops-avv.json`             | Linien je Haltestelle aus dem Fahrplan des AVV, Gültigkeit; fehlt ohne Fahrplan | CC BY 4.0 |

Kacheln ohne Inhalt fehlen. LoD2, OSM und der Fahrplan des AVV stehen nie in derselben Datei. Die Kacheldateien enthalten keine Adressen;
die Adressdateien zeigen auf die Gebäude und werden erst bei Suche oder Klick geladen.

## Binärdateien (`*.bin`)

Feste Felder sind **little-endian**. Variable Ganzzahlen sind LEB128 (`uvar`: je Byte 7 Bit, niederwertige zuerst,
oberstes Bit = es folgt ein Byte). Vorzeichenbehaftete Zahlen (`svar`) sind vorher Zickzack-kodiert
(`0, −1, 1, −2, …` → `0, 1, 2, 3, …`, Rückweg: `(n >>> 1) ^ −(n & 1)`).

### Kopf (12 Byte)

| Offset | Typ     | Inhalt                                      |
|--------|---------|---------------------------------------------|
| 0      | 4 Byte  | `SLCT`                                      |
| 4      | u8      | Formatversion (1)                           |
| 5      | u8      | Datensatz: 1 = LoD2, 2 = OSM                |
| 6      | u16     | reserviert, 0                               |
| 8      | i16     | Kachel `i`                                  |
| 10     | i16     | Kachel `j` (`trains.bin`: 0, 0)             |

### Abschnitte

Danach folgen Abschnitte bis zum Dateiende, jeweils `u8 Typ`, `uvar Anzahl Einträge`, `uvar Länge in Byte`, Nutzdaten.
Unbekannte Typen lassen sich über die Länge überspringen. Leere Abschnitte werden nicht geschrieben.

**Linienzug** (`polyline`): `uvar n`, dann `n`-mal `svar dx, svar dz`. Der erste Punkt ist relativ zu einem Bezugspunkt
(steht beim Abschnitt), jeder weitere relativ zum vorigen. Ringe sind offen (letzter Punkt ≠ erster).

| Typ | Abschnitt          | Eintrag                                                                                              |
|-----|--------------------|------------------------------------------------------------------------------------------------------|
| 1   | LoD2-Gebäude       | `u8 Art`, `uvar Höhe`, `svar cx`, `svar cz` (zum Kachelursprung), `uvar nv`, `nv`-mal `svar dx, svar dz, svar dy` (Ecke minus vorige Ecke, die erste minus `(0, 0, 0)`; Ecken relativ zu `cx, cz`, `y` über Grund), `uvar nf`, je Fläche `uvar k` (`k >> 1` Ecken, Bit 0 = Dachfläche), dann `k >> 1`-mal `svar` Eckindex minus vorigem Eckindex (fortlaufend über alle Flächen, Start 0) |
| 2   | OSM-Gebäude        | `u8 Art`, `uvar Höhe`, `svar cx`, `svar cz` (zum Kachelursprung), `uvar nr`; bei `nr > 0` je Rechteck `svar mx − cx`, `svar mz − cz`, `uvar Länge`, `uvar Breite`, `uvar Richtung` (Zehntelgrad 0–1799, Richtung der Länge, Winkel von +x nach +z); bei `nr = 0` ein Linienzug (Umriss) mit Bezugspunkt `cx, cz` |
| 3   | Flächen            | `u8 Art`, `uvar Ringe`, je Ring ein Linienzug zum Kachelursprung; der erste Ring ist außen und läuft gegen den Uhrzeigersinn in (x, z) (positive Fläche), Löcher andersherum |
| 4   | Wege               | `u8 Art`, `uvar Breite` (nur Gewässer, sonst 0 = Standardbreite der Art), Linienzug zum Kachelursprung |
| 5   | Bahnsteige         | Linienzug (Ring) zum Kachelursprung                                                                   |
| 6   | Bäume              | `svar dx`, `svar dz`, `uvar Größe`; nach `z`, dann `x` sortiert, erster zum Kachelursprung, sonst zum vorigen Baum |
| 7   | Silos              | `svar x`, `svar z` (zum Kachelursprung), `uvar Radius`                                                |
| 8   | Schlote            | `svar x`, `svar z` (zum Kachelursprung)                                                               |
| 9   | Zugwege            | Linienzug zum Nullpunkt; Eintrag 0 fährt von Süden nach Norden, Eintrag 1 zurück                       |

Höhe, Radius und Größe sind ebenfalls Dezimeter. Gebäude, Bäume, Silos und Schlote gehören zur Kachel ihres
Ankerpunkts (Gebäude: `representative_point` des Grundrisses) und können über den Kachelrand ragen. Flächen,
Bahnsteige und Wege sind am Kachelrand abgeschnitten.

**Gebäudearten:** 1 Wohnhaus, 2 Garage oder Schuppen, 3 groß (Gewerbe, Halle, Schule), 4 Mehrfamilienhaus,
5 Kirche, 6 Bahnhof, 7 nur Dach (Überdachung), 8 Wasserturm.

**Flächenarten** (Reihenfolge = Zeichenreihenfolge, unten zuerst): 0 Acker, 1 Wiese, 2 bebaut/grau,
3 Grün (Park, Friedhof, Garten), 4 Parkplatz, 5 Wald, 6 Gebüsch, 7 Sand (Spielplatz), 8 Sportplatz,
9 Rasenplatz (Fußball), 10 Hartplatz (Tennis, Tartan), 11 Wasser, 12 Becken.

**Wegarten:** 1 Hauptstraße (secondary), 2 Kreisstraße (tertiary), 3 Ortsstraße, 4 Zufahrt (service),
5 Feldweg (track), 6 Fuß- und Radweg, 7 Gleis, 8 Gewässer.

**Bäume:** Größe in Dezimetern. 28 = Baumreihe aus OSM, 32 = einzeln gemessener Baum aus OSM (`natural=tree`),
alles andere ist nach festen Zufallszahlen ergänzt (gezeichnet, nicht gemessen).

## Wegenetz (`osm/paths.bin`)

Gebaut von `scripts/city/paths.py`, gelesen von `frontend/src/engine/route/decode.ts`. Gleicher Kopf wie die Kacheln
(Datensatz 2, Kachel 0, 0), danach eigene Abschnitte. Höchstens 100 kB nach gzip (pytest prüft das).

| Typ | Abschnitt     | Eintrag                                                                                              |
|-----|---------------|------------------------------------------------------------------------------------------------------|
| 10  | Straßennamen  | `uvar Länge in Byte`, dann der Name in UTF-8; alphabetisch, Name `k` hat in den Kanten die Nummer `k + 1` |
| 11  | Knoten        | `svar dx`, `svar dz` (der erste zum Nullpunkt, jeder weitere zum vorigen), `u8 Merkmale` (Bit 0: Bahnübergang); nach `z`, dann `x` sortiert |
| 12  | Kanten        | `uvar a` minus `a` der vorigen Kante, `uvar b − a` (immer `a ≤ b`), `uvar Merkmale`, `u8 Klasse`, `uvar Name` (0 = ohne), `uvar Länge` (Dezimeter, entlang des Linienzugs), Linienzug der Zwischenpunkte mit Bezugspunkt Knoten `a` (ohne die zwei Endknoten) |
| 13  | Bahnsteige    | `uvar Gleis` (`ref` des Bahnsteigs), `svar x`, `svar z`: Wegpunkt auf dem Bahnsteig, der seiner Mitte am nächsten liegt |

Knoten gibt es nur an Kreuzungen, Enden, Bahnübergängen und wo sich Merkmale, Klasse oder Name eines Weges ändern;
dazwischen steht der Linienzug. Die Kanten sind nach `a`, `b` sortiert.

**Merkmale einer Kante** (Bits): 0 zu Fuß erlaubt, 1 Rad von `a` nach `b`, 2 Rad von `b` nach `a`, 3 zu Fuß nur privat,
4 Rad nur privat, 5 Rad schieben (`bicycle=dismount`), 6 beleuchtet, 7 unbeleuchtet, 8 befestigt, 9 unbefestigt,
10 Treppe, 11 Unterführung oder Tunnel, 12 Brücke. Fehlt bei Licht oder Belag beides, ist es nicht eingetragen.

**Klassen:** 1 Hauptstraße, 2 Kreisstraße, 3 Ortsstraße, 4 Fußgängerzone, 5 Zufahrt, 6 Feldweg, 7 Fußweg, 8 Pfad,
9 Radweg, 10 Treppe, 11 Reitweg, 12 sonstige.

**Auswahl:** Linien mit `highway`, ohne `proposed`, `construction`, `platform` und Flächen (`area=yes`). Zugang je Art:
`foot` bzw. `bicycle` vor `access`; `no`, `use_sidepath`, `agricultural`, `forestry` sperren, `private` bleibt als
Merkmal (nur Anfang oder Ende einer Route), `dismount` heißt schieben. Fußwege (`footway`, `pedestrian`, `steps`)
nur mit Rad, wenn `bicycle` es erlaubt, Treppen nie; Radwege ohne `foot` nicht zu Fuß. Einbahn fürs Rad aus
`oneway:bicycle`, sonst `oneway` und Kreisverkehr. Behalten wird der größte zusammenhängende Teil des öffentlichen
Fußnetzes mit allen Wegen, die daran hängen. Prüfgrößen im Manifest unter `stats` (`paths_*`).

## Adressdateien (`addresses-*.json`)

```json
{
 "format": 1, "set": "osm", "license": "ODbL 1.0", "attribution": "…",
 "fields": ["street", "number", "x", "z", "set", "i", "j", "index"],
 "streets": ["Am Bach", "…"],
 "entries": [[0, "12a", -3230, -200, "lod2", -1, -1, 57], …]
}
```

`street` ist ein Index in `streets`, `x, z` die Gebäudemitte in Dezimetern, `set, i, j, index` verweisen auf das
Gebäude: Datei `set/x{i}z{j}.bin`, Eintrag Nummer `index` (ab 0) im Gebäudeabschnitt. Mehrere Gebäude können
dieselbe Adresse tragen (zum Beispiel Haus und Anbau). Sortiert nach Straße, Hausnummer (numerisch), Verweis.

## Orte (`places-osm.json`)

```json
{
 "format": 1, "set": "osm", "license": "ODbL 1.0", "attribution": "…",
 "fields": ["kind", "name", "x", "z"],
 "entries": [["pool", "Freibad Singoldwelle", -8272, 7135], …]
}
```

`kind` ist `playground`, `pool`, `school`, `sports_hall` oder `supermarket`, `name` der Name aus OpenStreetMap,
unverändert, `x, z` die Lage in Dezimetern. Auswahl (`scripts/city/places.py`), außer bei Spielplätzen nur mit `name`:

| Art           | Merkmale in OpenStreetMap                                                                  |
|---------------|--------------------------------------------------------------------------------------------|
| `supermarket` | `shop=supermarket`                                                                         |
| `school`      | `amenity=school`                                                                           |
| `pool`        | `sport=swimming` an `leisure=sports_centre`, `swimming_pool` oder `water_park`             |
| `sports_hall` | `leisure=sports_hall`, oder `leisure=sports_centre` mit `building` (ohne `sport=swimming`) |
| `playground`  | `leisure=playground`, nicht mit `access=private` oder `no`; auch ohne `name` (dann `""`)   |

Ein Punkt steht an seiner Koordinate, ein Weg am Mittel seiner Punkte. Gleiche Art und gleicher Name näher als 150 m
sind ein Ort (Mittel der Lagen). Ein Gelände (Weg ohne `building`) näher als 150 m an einem Gebäude derselben Art
bekommt keinen eigenen Eintrag. Spielplätze werden weder zusammengefasst noch als Gelände weggelassen: Jeder
eingetragene hat einen Eintrag. Nur Orte im Ausschnitt. Sortiert nach Art, Name, Lage.

## Bushaltestellen (`stops-osm.json`, `stops-avv.json`)

Zwei Dateien, zwei Lizenzen; der Browser verbindet sie über `id`, die Haltestellennummer (die ersten drei Teile von
`ref:IFOPT` bzw. `stop_id`, etwa `de:09772:7203`).

```json
{
 "format": 1, "set": "osm", "license": "ODbL 1.0", "attribution": "…",
 "fields": ["id", "name", "x", "z", "shelter", "bench", "wheelchair"],
 "entries": [["de:09772:7203", "Krankenhaus", -11588, 3435, "yes", "yes", null], …]
}
```

Ein Eintrag je Haltestelle, nicht je Steig (`scripts/city/stops.py`): Steige (`public_transport=platform`,
`highway=bus_stop` oder `platform`, ohne Bahnsteige) mit gleicher Nummer gehören zusammen, Steige ohne Nummer zur
Haltestelle gleichen Namens im Umkreis von 400 m; sonst ist `id` `name:<Name>`. `name` ohne „Schwabmünchen “ oder
„Schwabmünchen, “ davor und ohne Buchstaben des Steigs, der häufigste Name gewinnt. `x, z` (Dezimeter) ist das Mittel
der Steige; ein Steig über 150 m vom Median der übrigen zählt nicht mit, außer der Fahrplan führt seinen Steig (gleiche
`ref:IFOPT`) höchstens 25 m daneben. Haltestellenpositionen zählen nur ohne Steig.
`shelter` und `bench`: `yes` (jeder Steig), `some` (mindestens einer), `no` (jeder Steig sagt nein) oder `null`.
`wheelchair` nur, wenn alle Steige dasselbe sagen, sonst `null`. Mit Fahrplan stehen nur Haltestellen darin, an denen
laut Fahrplan eine Linie fährt (oder die in `CONFIRMED_WITHOUT_LINES` bestätigt sind); ohne Fahrplan alle benannten.

```json
{
 "format": 1, "set": "avv", "license": "CC BY 4.0", "attribution": "Augsburger Verkehrs- und Tarifverbund GmbH (AVV), CC BY 4.0, bearbeitet",
 "validFrom": "2024-12-15", "validTo": "2025-12-31",
 "fields": ["id", "name", "x", "z", "lines", "osm"], "lineFields": ["ref", "to", "schoolOnly"],
 "entries": [["de:09772:7203", "Krankenhaus", -12160, 3720, [["704", ["Gessertshausen Bahnhof", "Schwabmünchen Bahnhof"], 0], …], null], …]
}
```

Alle Haltestellen des Fahrplans im Ausschnitt (`scripts/city/gtfs.py`), `x, z` als Mittel ihrer Steige laut Fahrplan.
`lines` je Linie: Nummer, bis zu zwei Ziele (häufigstes zuerst, gewichtet mit den Verkehrstagen, Abkürzungen
ausgeschrieben), `schoolOnly` 1, wenn jede gezählte Fahrt nur an Schultagen fährt (`+ss` in der `service_id`). Fahrten,
bei denen man an der Haltestelle nur aussteigen darf (`pickup_type` 1 oder Endhalt), zählen dort nicht. `validFrom`
und `validTo`: erster und letzter Verkehrstag nach `calendar.txt` und `calendar_dates.txt`. `osm` nennt die `id` einer
OSM-Haltestelle ohne Nummer, die über gleichen Namen und höchstens 60 m Abstand dazugehört, sonst `null`.
Eine Haltestelle mit Linie ohne Gegenstück in `stops-osm.json` zeigt der Browser an ihrer Lage laut Fahrplan
(`engine/busStops.ts`); die Daten bleiben dabei in ihrer Datei.

## `manifest.json`

- `format`, `dataVersion` (die ersten 16 Hexzeichen des SHA-256 über alle Pfade und Prüfsummen), `dataDate`
  (jüngster Zeitstempel im OSM-Auszug).
- `origin`, `quantization` (0,1), `bounds`, `tileSize` (400).
- `sets`: je Datensatz Quelle, Lizenz, Namensnennung, Hinweis „bearbeitet“ und die Eingangsdateien mit SHA-256.
- `files`: jede Datei mit `path`, `set`, `bytes`, `sha256`.
- `tiles`: jede Kachel mit Inhalt, `i`, `j`, `bounds` (`[x0, z0, x1, z1]` in Metern) und die Pfade `lod2`, `osm`
  (fehlt, wenn leer).
- `startView`: die zwei Startkameras des Entwurfs und die Kacheln, die sie zeigen (siehe `docs/DECISIONS.md`).
- `trains`, `addresses`, `places`, `paths`, `stops` (`osm` und, mit Fahrplan, `avv`): Pfade der übrigen Dateien.
- `stats`: Zählwerte des Laufs (Prüfgrößen aus Abschnitt 6 von `docs/PLAN.md`).

Zwei Läufe auf denselben Eingangsdaten liefern bytegleiche Dateien.
