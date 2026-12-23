# Gelände in der ausgelieferten Seite: Bilder

Gebaut mit `make terrain-shots` am 23.12.2026: Produktions-Build ohne URL-Parameter, Live-Daten aus
`frontend/e2e/fixtures` (Wetter für die Bilder auf klar oder Regen gesetzt), Chromium ohne Grafikkarte (SwiftShader),
Bildqualität „hoch“. Werte am Canvas je Bild in `bilder.json`; bei allen steht `data-terrain="on"`, ohne Fehler in der
Konsole. Die Überschrift „Es schneit“ stammt aus dem festen HTML des Testservers, nicht aus dem Bild.

| Bild | Was zu sehen ist |
|---|---|
| ![](start.jpg) Start, Mittag | Startansicht der ganzen Stadt. Alle Schilder stehen über ihren Orten, die fernen Kacheln schließen ohne Kante an; von oben ist das Gelände wie erwartet kaum zu erkennen. |
| ![](bahnhof-mit-zug.jpg) Bahnhof mit Zug | RE nach Augsburg, 20 Sekunden vor der Abfahrt (19:29 Uhr, dunkel). Die vier Wagen stehen auf dem Gleis neben dem Bahnsteig, nicht darin und nicht darüber; das Schild „RE Augsburg Hbf · +1 min“ steht über dem zweiten Wagen. Gleise und Bahnsteige liegen eben. |
| ![](ladesaeule.jpg) Ladesäule | Flug über das Zeichen der Übersicht zur Säule Musterstraße 1 östlich der Bahn. Säule und Kopf stehen auf der Wiese, das Schild „Ladesäule: frei“ darüber; dahinter Gleise und Bahnsteigdach auf gleicher Höhe. |
| ![](mein-haus.jpg) Mein Haus | Altmühlstraße 6 (nur OpenStreetMap, Dach geschätzt) mit eigenen Modulen auf der Sonnenseite. Haus, Module und das Schild „Mein Haus“ stehen auf dem Boden; die Nachbarhäuser auf ihrer eigenen Höhe. |
| ![](route-ueber-die-stufe.jpg) Route über die Stufe | Weg von der Herbststraße 22 westlich der Singold zum Bahnsteig Richtung Augsburg (1,7 km). Das helle Band ist von Start bis Bahnsteig durchgehend zu sehen, nirgends vom Gelände verdeckt. |
| ![](route-ueber-die-stufe-flach.jpg) Dieselbe Route, flacher | Näher und flacher von Süden: Das Band läuft über die Singold und die Stufe hinauf zur Altstadt; die Singold liegt in ihrem Bett. |
| ![](regen.jpg) Regen | Regen am Mittag, Wind aus Westen: Schlieren über der ganzen Stadt, der Kasten des Niederschlags steht auf dem Boden am Blickpunkt. |
| ![](nacht.jpg) Nacht | Startansicht um 19:15 Uhr: Fenster leuchten, Schilder lesbar, keine Lücken im Boden. |
| ![](telefon.jpg) Telefon | Pixel 7 hochkant, Startansicht am Bahnhof: Gleise, Bahnsteige, Ladesäule (Zeichen) und Bahnhofsgebäude auf dem Gelände, die Tafeln frei. |

Messung (`make terrain-measure`, ganze Stadt, 120 Kacheln): 4 413 102 gezeichnete Dreiecke flach, 5 034 367 mit Gelände
(+14,1 %), Zeichenaufrufe 883 und 1 003.
