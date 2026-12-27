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
| `trees/x{i}z{j}.bin`         | amtliche Einzelbäume einer Kachel (Abschnitt 15); nur mit `--trees`, gebaut von `trees.py` und `scene.py` | CC BY 4.0 |
| `osm/trains.bin`             | die zwei Zugwege (Süd–Nord und zurück) und die Straßen unter Bahnbrücken, ganze Stadt | ODbL 1.0   |
| `osm/water.bin`              | Wasserläufe der ganzen Stadt, ungeschnitten und in Fließrichtung (Abschnitt Wege, nur Art 8); für das Gelände | ODbL 1.0 |
| `terrain/lod2-terrain.dat`   | Höhenraster (10 m) aus dem Geländemodell DGM1, wo seine Kacheln reichen, sonst aus den Bodenhöhen der LoD2-Gebäude, und Bodenhöhe je Gebäude; Aufbau in `terrain.py` (Version 2: je Zeile Differenzen), im Manifest unter `terrain` | CC BY 4.0 |
| `osm/paths.bin`              | Wegenetz für Wege zu Fuß und mit dem Rad, ganze Stadt; lädt erst mit der Routenplanung | ODbL 1.0 |
| `osm/roads.bin`              | Straßennetz für die gezeichneten Autos, ganze Stadt; lädt nach dem ersten vollständigen Bild | ODbL 1.0 |
| `addresses-lod2.json`        | amtliche Adressen aus LoD2 (xAL)                      | CC BY 4.0  |
| `addresses-osm.json`         | Adressen aus OpenStreetMap, auch an LoD2-Gebäuden     | ODbL 1.0   |
| `places-osm.json`            | Orte für Schilder: Supermärkte, Schulen, Bäder, Sporthallen, Spielplätze | ODbL 1.0 |
| `pois-osm.json`              | Orte für den Filter „Orte“: Geschäfte, Cafés, Praxen, Briefkästen, Toiletten, Defibrillatoren, mit Öffnungszeiten | ODbL 1.0 |
| `stops-osm.json`             | Bushaltestellen: Lage, Name, Wartehäuschen, Bank, Barrierefreiheit | ODbL 1.0 |
| `stops-avv.json`             | Linien je Haltestelle aus dem Fahrplan des AVV, Gültigkeit; fehlt ohne Fahrplan | CC BY 4.0 |

Kacheln ohne Inhalt fehlen. LoD2, amtliche Bäume, OSM und der Fahrplan des AVV stehen nie in derselben Datei. Die Kacheldateien enthalten keine Adressen;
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
| 5      | u8      | Datensatz: 1 = LoD2, 2 = OSM, 3 = Bäume     |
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
| 14  | Unterführungen     | nur `trains.bin`: `uvar lichte Höhe` (Dezimeter), `svar x`, `svar z` der Kreuzung, Linienzug der Straße (bis 120 m je Seite) mit Bezugspunkt Kreuzung; gebaut von `underpass.py` |
| 15  | Amtliche Bäume     | nur `trees/`: `svar dx`, `svar dz`, `uvar Höhe`, `uvar Kronenradius`; nach `z`, dann `x` sortiert, erster zum Kachelursprung, sonst zum vorigen Baum |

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

**Bäume (Abschnitt 6):** Größe in Dezimetern. 28 = Baumreihe aus OSM, 32 = einzeln gemessener Baum aus OSM
(`natural=tree`), alles andere ist nach festen Zufallszahlen ergänzt (gezeichnet, nicht gemessen). Die Engine zeichnet
einen solchen Baum 2,95 × Größe hoch, Kronenradius = Größe (`sizeToTree` in `frontend/src/engine/trees.ts`).

**Amtliche Bäume (Abschnitt 15):** Einzelbäume der Bayerischen Vermessungsverwaltung (GeoPackage, gelesen von
`scripts/city/trees.py`). Lage und Höhe über Grund gemessen, in Dezimetern; die Bodenhöhe steht nicht in der Datei, die
Engine nimmt sie aus dem Gelände. Der Kronenradius ist geschätzt: 0,2 × Höhe + 0,8 m, höchstens 6 m (`crown_radius`),
schmaler, wo ein Haus näher steht, das höher ist als 30 % der Baumhöhe (dort beginnt frühestens die Krone), mindestens
0,6 m. Bäume, deren Punkt im Grundriss eines Gebäudes liegt, fehlen. Mit dieser Datei enthalten die OSM-Kacheln nur
noch Einzelbäume aus OSM ohne amtlichen Baum im Umkreis von 5 m und gezeichnete Bäume in Wald- und Gebüschflächen ohne
amtlichen Baum; keine Baumreihen, nichts in Gärten, Grünflächen oder am Fluss. Ohne die Datei bleibt alles wie oben.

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

## Straßennetz (`osm/roads.bin`)

Gebaut von `scripts/city/roads.py`, gelesen von `frontend/src/engine/traffic.ts`. Gleicher Kopf wie die Kacheln
(Datensatz 2, Kachel 0, 0), danach eigene Abschnitte. Höchstens 30 kB nach gzip (pytest prüft das). Die Autos darauf
sind Dekoration (`/methodik`); das Netz sagt nur, wo sie fahren dürfen und wie schnell.

| Typ | Abschnitt | Eintrag                                                                                              |
|-----|-----------|------------------------------------------------------------------------------------------------------|
| 21  | Knoten    | `svar dx`, `svar dz` (der erste zum Nullpunkt, jeder weitere zum vorigen); nach `z`, dann `x` sortiert |
| 22  | Kanten    | `uvar a` minus `a` der vorigen Kante, `uvar b − a` (immer `a ≤ b`), `u8 Merkmale`, `u8 Klasse`, `u8 Tempo a→b`, `u8 Tempo b→a` (km/h), nur mit Merkmal 3: `u8 Tempo`, `u8 Wochentage` (Bit 0 Montag … Bit 6 Sonntag), `uvar Beginn`, `uvar Ende` (Minuten des Tages); dann `uvar Länge` (Dezimeter, entlang des Linienzugs), Linienzug der Zwischenpunkte mit Bezugspunkt Knoten `a` (ohne die zwei Endknoten) |

Knoten gibt es nur an Kreuzungen, Enden und wo sich Richtung, Tempo oder Klasse einer Straße ändern; dazwischen steht
der Linienzug. Die Kanten sind nach `a`, `b` sortiert.

**Merkmale einer Kante** (Bits): 0 befahrbar von `a` nach `b`, 1 befahrbar von `b` nach `a`, 2 verkehrsberuhigter
Bereich (`highway=living_street`), 3 zeitweise Höchstgeschwindigkeit (`maxspeed:conditional`).

**Klassen:** 1 Hauptstraße (`primary`, `secondary`, `trunk`), 2 Kreisstraße (`tertiary`), 3 Ortsstraße
(`residential`, `unclassified`, `road`, `living_street`).

**Auswahl:** Linien mit diesen `highway`-Werten, ohne Flächen; `service` (Zufahrten, Parkplätze) und `track` fehlen.
Zugang aus `motorcar`, `motor_vehicle`, `vehicle`, `access` (das genaueste gewinnt); `no`, `private`, `agricultural`,
`forestry`, `delivery`, `customers`, `emergency` sperren. Einbahn aus `oneway` und Kreisverkehr. Tempo aus
`maxspeed:forward`/`:backward`, sonst `maxspeed` (Zahl, `mph`, `DE:urban`, `DE:zone30`, `walk`), sonst 50 km/h
(innerorts, StVO § 3); verkehrsberuhigte Bereiche immer 7 km/h (Schrittgeschwindigkeit, Zeichen 325.1; das Gesetz nennt
keine Zahl). `maxspeed:conditional` nur in der Form `30 @ (07:00-17:00)` oder `30 @ (Mo-Fr 07:00-17:00)`, für beide
Richtungen; andere Bedingungen (Nässe, Gewicht) fallen weg. Behalten wird der größte zusammenhängende Teil. Prüfgrößen
im Manifest unter `stats` (`roads_*`).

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

## Orte mit Öffnungszeiten (`pois-osm.json`)

```json
{
 "format": 1, "set": "osm", "license": "ODbL 1.0", "attribution": "…",
 "fields": ["id", "kind", "detail", "name", "x", "z", "address", "hours", "check", "wheelchair", "phone", "website",
            "indoor", "place", "note"],
 "entries": [["n392821277", "pharmacy", null, "Sonnen-Apotheke", -4372, 614, "Mindelheimer Straße 6",
              "Mo-Fr 08:00-18:00; Sa 08:00-12:30", null, "yes", "+49 8232 6490", "https://…", 1, null, null], …]
}
```

Für den Filter „Orte“ im Browser. Auswahl in `scripts/city/pois.py`; die Art ist der erste Treffer der Tabelle:

| Gruppe      | Art (`kind`)                                                                 | Merkmale in OpenStreetMap |
|-------------|------------------------------------------------------------------------------|---------------------------|
| `food`      | `restaurant`, `cafe`, `bakery`, `fast_food`, `ice_cream`, `bar`, `biergarten`, `butcher` | `amenity=restaurant`, `cafe`, `shop=bakery`, `amenity=fast_food`, `amenity=ice_cream` oder `shop=ice_cream`, `amenity=bar`, `biergarten`, `shop=butcher` |
| `shopping`  | `supermarket`, `chemist`, `books`, `florist`, `clothes`, `doityourself`, `shop` | gleichnamiger Wert von `shop`; `shop` für jedes andere `shop=*` (Wert in `detail`) |
| `health`    | `pharmacy`, `doctors`, `dentist`, `physiotherapist`                          | `amenity=pharmacy` oder `healthcare=pharmacy`, `amenity=doctors` oder `healthcare=doctor`, `amenity=dentist` oder `healthcare=dentist`, `healthcare=physiotherapist` |
| `everyday`  | `bank`, `atm`, `post_office`, `post_box`, `parcel_locker`, `glass_container`, `toilets`, `library`, `fuel` | gleichnamiger Wert von `amenity`; `glass_container` ist `amenity=recycling` mit `recycling:glass_bottles=yes` oder `recycling:glass=yes` |
| `emergency` | `defibrillator`, `hospital`                                                  | `emergency=defibrillator`, `amenity=hospital` oder `healthcare=hospital` |

Apotheken gehören zu `health` und zu `emergency`. Nie in der Datei, wenn keine Art der Tabelle zuerst passt: `office=*`,
`craft=*`, `shop=car`, `car_repair`, `motorcycle`, `tyres`, `funeral_directors`, `estate_agent`, `glaziery`, `no`,
`amenity=lawyer`, `notary`, `tax_advisor`. Alles andere mit Namen oder Öffnungszeiten (etwa `amenity=pub`,
`tourism=hotel`) fehlt ebenfalls und steht im Prüfbericht unter „nicht in der Tabelle“. Ohne Namen fehlen Einträge,
außer in `everyday` und `emergency` (dann `name` = `""`). Ein Element nur mit `disused:*` (ohne aktiven Schlüssel)
ist geschlossen und fehlt; kein Wert aus `disused:*` wird übernommen, ebenso nie `operator`, `email`, `contact:email`.

| Feld         | Inhalt |
|--------------|--------|
| `id`         | `n…`, `w…` oder `r…` mit der OSM-Nummer |
| `detail`     | Wert von `shop` bei Art `shop`, sonst `null` |
| `name`       | `name` wie eingetragen |
| `x, z`       | Lage in Dezimetern: Punkt; Weg am Mittel seiner Punkte; Relation am Mittel der Punkte ihrer äußeren Wege |
| `address`    | `addr:street addr:housenumber` (beide nötig), sonst die Adresse des Gebäudes, in dem der Punkt liegt; sonst `null` |
| `hours`      | `opening_hours` wie eingetragen (ohne Leerzeichen am Rand), sonst `null` |
| `check`      | `check_date:opening_hours`, sonst `check_date`, sonst `null` |
| `wheelchair` | `yes`, `no` oder `limited`, sonst `null` |
| `phone`      | `phone`, sonst `contact:phone`; bei mehreren (`;`) der erste |
| `website`    | `website`, sonst `contact:website`; nur mit `http://` oder `https://` |
| `indoor`     | 1 für ein Gebäude, einen Punkt in einem Gebäude (geschlossener Weg oder Multipolygon mit `building`) oder `indoor=yes` / `location=indoor`; `indoor=no` gibt immer 0 |
| `place`      | bei `supermarket` die Nummer (ab 0) des Eintrags gleicher Art und gleichen Namens in `places-osm.json` höchstens 150 m entfernt, sonst `null`: ein Schild je Ort |
| `note`       | nur bei `defibrillator`: `defibrillator:location`, sonst `defibrillator:location:de`, sonst `description`; sonst `null` |

Ein Punkt in einem Gebäude, das selbst ein Eintrag mit demselben (nicht leeren) Namen und einer gemeinsamen Gruppe ist,
bildet mit ihm einen Eintrag: Nummer und Lage des Punkts, seine Merkmale gelten, fehlende kommen vom Gebäude. Nur Orte im
Ausschnitt. Sortiert nach Art, Name, Lage. Der Prüfbericht (`--pois-report var/pois-report.md`, `make city`) zählt je
Gruppe und Art und nennt jedes ausgelassene Element mit Grund und jede Zusammenführung.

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
- `tiles`: jede Kachel mit Inhalt, `i`, `j`, `bounds` (`[x0, z0, x1, z1]` in Metern) und die Pfade `lod2`, `osm`,
  `trees` (fehlt, wenn leer).
- `startView`: die zwei Startkameras des Entwurfs und die Kacheln, die sie zeigen (siehe `docs/DECISIONS.md`).
- `trains`, `addresses`, `places`, `pois`, `paths`, `roads`, `stops` (`osm` und, mit Fahrplan, `avv`): Pfade der übrigen Dateien.
- `stats`: Zählwerte des Laufs (Prüfgrößen aus Abschnitt 6 von `docs/PLAN.md`).

Zwei Läufe auf denselben Eingangsdaten liefern bytegleiche Dateien.
