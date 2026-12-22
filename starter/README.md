# Starter

Code des 3D-Entwurfs vom 22.12.2026. Vorlage für die Phasen 2 und 3, kein Produktionscode.

- `index.html`, `stadt.js`: Oberfläche und Engine. Die Seite lädt `daten.json`, die hier fehlt (3,8 MB); `baue.py` erzeugt sie.
- `lies.py`: liest den OpenStreetMap-Auszug. `lod2.py`: liest die CityGML-Kacheln vom Branch `daten-lod2`.
  `baue.py`: führt beides zusammen.

Die Pfade in den Skripten sind fest eingetragen und müssen angepasst werden. Zugzeiten, Leistung, Ladestatus und Wetter
im Entwurf sind Beispielwerte.
