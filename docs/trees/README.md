# Echte Bäume: fünf Stellen vorher und nachher

Gebaut am 27.12.2026 mit `frontend/scripts/trees-shots.mjs`: Produktions-Build, Testserver mit den Live-Daten aus
`frontend/e2e/fixtures` (Wetter klar, Mittag am 21. Juni), Chromium ohne Grafikkarte (SwiftShader), Bildqualität
„hoch“, 1280 × 720. Jede Stelle über die Bedienung der Seite: Bahnhof über „Bahnhof zeigen“, die übrigen über die
Suche, danach eine (Bahnhof) bzw. zwei Stufen herausgezoomt. **Vorher** ist `main` mit den gezeichneten Bäumen,
**nachher** der Branch `feat/real-trees` mit den amtlichen Einzelbäumen. Die Überschrift „Es schneit“ und die Werte
stammen aus dem festen HTML und den Fixtures des Testservers, nicht aus dem Bild. In beiden Läufen keine Fehler in der
Konsole (`nachher/bilder.json`).

| Stelle | Vorher | Nachher | Was sich ändert |
|---|---|---|---|
| Bahnhof | ![](vorher/bahnhof.jpg) | ![](nachher/bahnhof.jpg) | Südlich der Gleise eine Reihe hoher Bäume statt weniger gezeichneter; am Parkplatz vor dem Bahnhof Bäume, die vorher fehlten. |
| St. Michael | ![](vorher/st-michael.jpg) | ![](nachher/st-michael.jpg) | Um die Kirche stehen gemessene Bäume in den Höfen; Stämme und Höhe (bis über die Dachtraufe) sind zu sehen, kein Baum steht in einem Haus. |
| Friedhof | ![](vorher/friedhof.jpg) | ![](nachher/friedhof.jpg) | Der Friedhof an der Holzheystraße ist dicht mit hohen Bäumen bestanden; vorher standen dort nur wenige gezeichnete. |
| Singold | ![](vorher/singold.jpg) | ![](nachher/singold.jpg) | Am Ufer der Singold die gemessenen Bäume, manche mit der Krone über dem Wasser; vorher gezeichnete in festem Abstand. |
| Wohnviertel | ![](vorher/wohnviertel.jpg) | ![](nachher/wohnviertel.jpg) | Im neuen Viertel an der Altmühlstraße kein Baum mehr in den Gärten: Das Amt verzeichnet dort keinen (es erkennt Bäume ab 5,5 m), und erfunden wird nichts mehr. Im älteren Viertel dahinter die gemessenen Bäume. |
