# Versuch „Gelände“

> **Umgesetzt am 23.12.2026** gegen die Empfehlung unten, siehe `docs/DECISIONS.md` („Gelände für alle“) und
> `docs/terrain/README.md`. Schalter, Ausschnitt und `make terrain-serve` gibt es nicht mehr.

Branch `spike/terrain`, Auftrag: `data/raw/gelaende/AUFTRAG.md`. Maßstab 1:1, keine Überhöhung. Zuerst acht Kacheln (`i` −3 bis 0, `j` −1 bis 0),
danach auf Wunsch die **ganze Stadt** (120 Kacheln). Schalter: `?gelaende=1` (mit) und `?gelaende=0` (dieselbe Stadt flach), nur in Entwicklung
und in Builds mit `VITE_TERRAIN=1`; `&ausschnitt=1` zeigt nur die acht Kacheln, alle auf einmal geladen (Bildpaare und Messwerte unten).

**Ansehen auf Mac und iPad mini:** `make terrain-serve`, dann die ausgegebene Adresse öffnen (`http://<IP>:8092/?gelaende=1`).
Unten steht die Bildrate; der Link daneben wechselt bei gleichem Blick zwischen mit und ohne. Ohne Live-Daten, also ohne Züge und Säulen.
So sieht die Seite in der Größe des iPad mini aus (Sandbox, Bildrate dort ohne Grafikkarte): [Bild](terrain/seite-ipad-mini.jpg).

## Bilder (links ohne, rechts mit Gelände; `make terrain-shots`)

| | ohne | mit |
|---|---|---|
| Übersicht, vormittags | ![](terrain/uebersicht-ohne.jpg) | ![](terrain/uebersicht-mit.jpg) |
| Von Westen, 15 Grad, Abendsonne | ![](terrain/stufe-von-westen-ohne.jpg) | ![](terrain/stufe-von-westen-mit.jpg) |
| Straße über die Stufe, von Süden, 8 Grad | ![](terrain/strasse-ueber-die-stufe-ohne.jpg) | ![](terrain/strasse-ueber-die-stufe-mit.jpg) |
| Telefon hochkant, von Westen | ![](terrain/telefon-ohne.jpg) | ![](terrain/telefon-mit.jpg) |
| Ganze Stadt von Süden | ![](terrain/stadt-ohne.jpg) | ![](terrain/stadt-mit.jpg) |
| Ganze Stadt, Norden von Westen, 14 Grad | ![](terrain/stadt-nord-ohne.jpg) | ![](terrain/stadt-nord-mit.jpg) |

- **Ganze Stadt:** von oben kein Unterschied, flach von Westen ein leichtes Ansteigen nach Osten. Ferne Kacheln, die noch nicht geladen sind,
  zeigen die Grundplatte 13 m unter der Bezugshöhe (unter dem tiefsten Boden, 540,4 m).
- **Übersicht:** kein sichtbarer Unterschied. Zehn Meter Stufe auf 1600 m Breite gehen bei 42 Grad Blickwinkel unter.
- **Von Westen und Telefon:** kaum zu unterscheiden. Die Stufe steigt vom Betrachter weg (10 m auf rund 300 m, höchstens 5 %); der hintere
  Teil der Stadt rückt etwas nach oben, als Stufe liest man das nicht. Die tiefe Sonne hilft nicht, der Hang ist zu flach für eigenen Schatten.
- **Quer zum Hang, flach:** Hier wirkt es. Der Rand steigt, die Häuser rechts stehen höher, Kirche und Wasserturm ragen weiter heraus.
- **Schlechter:** Am Rand des Ausschnitts hängen verlängerte Wände unter dem Boden heraus (nur im Versuch sichtbar). Wasser liegt als Band
  einen Meter über dem Boden, ohne Bett; an Bächen ist die Höhe geraten. Nichts flimmert, kein Weg taucht ab (Tests).

## Messwerte (acht Kacheln, mit und ohne)

| | ohne | mit |
|---|---|---|
| Dreiecke der Geometrie | 158 049 | 292 247 (+85 %); Boden und Wege 33 389 → 135 871, dazu 25 600 für den Boden selbst |
| Gezeichnete Dreiecke, Übersicht, mit Schattenlauf | 528 315 | 662 511 |
| Zeichenaufrufe, Übersicht | 113 | 120 |
| Rechnen im Worker, Summe (Chromium, vier Läufe) | 90 bis 141 ms, ein Ausreißer 394 ms | 143 bis 195 ms |
| Dasselbe in Node, Median aus 15 | 121 ms | 206 ms |
| Höhenraster nach gzip | – | ganze Stadt 77 327 Byte (405 360 roh, 401 × 481 Knoten); nur acht Kacheln wären 11 031 |
| Ganze Stadt, alle 120 Kacheln: gezeichnete Dreiecke | 4 142 548 | 5 229 963 (+26 %) |
| Ganze Stadt: Zeichenaufrufe, Rechnen im Worker (zwei Läufe) | 753; 320 und 483 ms | 841; 835 und 904 ms |
| Bildrate in der Sandbox | 5 bis 7 | 3 bis 6 |

Die Bildrate stammt von SwiftShader **ohne Grafikkarte** und sagt nichts über Mac und iPad; dort bitte selbst ablesen.
Prüfgrößen getroffen: 1. bis 99. Perzentil 543,9 bis 561,5 m, Median 552,2 m, 38 Ausreißer. Streifenwerte: Gebäude auf 0,29 m, Raster an den Standorten der Häuser auf 0,57 m, Median aller Rasterknoten je Feld auf 0,90 m (`test_terrain.py`). Interpolation über die vier nächsten Häuser; 99 % der Häuser stehen höchstens 0,94 m neben dem Raster.
Klick und Zoom arbeiten ohne Sonderfall auf der gehobenen Geometrie (`messwerte.json`, Abschnitt `bedienung`).

## Grenzen und Abweichungen
- Höhen nur aus Gebäuden: Wo keine stehen (Wiesen, Singold, Gleise), ist die Höhe **geraten**. Ein Flussbett gibt es nicht.
- Die Datei heißt `public/city/terrain/lod2-terrain.dat`, nicht `lod2/terrain.bin`: Die Tests der Kacheln lesen jede `*.bin` als Kachel.
  Nur LoD2 darin (CC BY 4.0). Sie steht nicht im Manifest; `make city` lässt sie liegen.
- Häuser nur aus OSM und Bahnsteige stehen am tiefsten Punkt unter ihren Ecken. Silos und Schlote zeichnet die Engine heute gar nicht.

## Was der Umbau kosten würde: Stellen, die Höhe 0 annehmen
1. Züge (`webgl/Trains.ts`: Wagen in 0,2 m, Schilder in 7 und 9 m): am Bahnhof läge das Gelände rund 8 m darüber.
2. Ladesäulen (`webgl/Charging.ts`: Gruppe in Höhe 0) und ihre Schilder.
3. Ortsschilder (`landmarks.ts`: feste Höhen, auch „Mein Haus“ in 16 m) und `webgl/Landmarks.ts`.
4. Kamera (`camera.ts`): Blickziele mit festem `y`, `houseView`, `clampView` und `targetCorrection` (0 bis 80 m), Startansicht.
5. Schatten (`Engine.placeShadow`: Ziel in Höhe 0) und Grundplatte (`Engine.addGroundPlate`, Farbe bei Schnee in `setLive`).
6. Regen, Schnee und Nebel (`webgl/Sky.ts`): rechnen mit Höhen über 0; im Versuch nicht geprüft.
7. Solarmodule und „Mein Haus“ gehen über die Dachflächen schon mit; das Schild und der Flug zum Haus nicht.
8. Standbild (`scripts/still.mjs`) neu, Startkacheln (`startview.py`) prüfen, Datei ins Manifest und in den Service Worker, `/methodik` ergänzen.
9. DGM1 statt Gebäudehöhen; Rand der Stadt und noch nicht geladene Kacheln gegen die flache Platte.

In der ganzen Stadt mit Live-Daten (`make dev`) stehen die Punkte 1 bis 6 sichtbar falsch: Züge fahren am Bahnhof rund 8 m unter dem Boden,
Säulen und Schilder ebenso; das Blickziel bleibt bei 0 bis 80 m, der Boden reicht im Westen bis −11,6 m.

## Empfehlung: nein, vorerst nicht
Bei 1:1 ist Schwabmünchen zu flach: In der Übersicht, im Startblick und auf dem Telefon sieht man das Gelände nicht; sichtbar wird es nur
im flachen Blick quer zum Hang, den kaum jemand einnimmt. Dafür fast doppelt so viele Dreiecke, ein weiterer Download, neun Stellen Umbau und
geratene Höhen genau dort, wo Fluss und Gleise liegen. Die Technik trägt (parallel, lückenlos, Klick und Zoom stimmen); sie lohnt erst, wenn
ein Blick auf Augenhöhe oder eine Überhöhung gewollt ist. Dann mit DGM1. Bitte auf dem iPad gegenprüfen, bevor es endgültig heißt: lohnt sich nicht.
