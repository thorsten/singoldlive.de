# Starter

Code des 3D-Entwurfs vom 22.12.2026. Vorlage für die Phasen 2 und 3, kein Produktionscode.

- `index.html`, `stadt.js`: Oberfläche und Engine. Die Seite lädt `daten.json`, die hier fehlt (3,8 MB); `baue.py` erzeugt sie.
- `lies.py`: liest den OpenStreetMap-Auszug. `lod2.py`: liest die CityGML-Kacheln vom Branch `daten-lod2`.
  `baue.py`: führt beides zusammen.

Die Pfade in den Skripten sind fest eingetragen und müssen angepasst werden. Zugzeiten, Leistung, Ladestatus und Wetter
im Entwurf sind Beispielwerte.

Lokal mit den echten Rohdaten (für die Messung auf Geräten, Phase 1): `make prototype` baut `daten.json` aus
`data/raw` nach `var/prototype/seite`, `make prototype-serve` liefert die Seite im WLAN auf Port 8090 aus. Die Skripte
hier bleiben unverändert, `scripts/prototype/build.py` ersetzt nur ihre festen Pfade. three.js kommt wie im Entwurf
vom CDN; das gilt nur für dieses Messwerkzeug, nicht für die Seite.
Die gebaute Kopie zeigt oben rechts eine Messanzeige (`scripts/prototype/messung.js`): Bilder je Sekunde (Mittel der
letzten 10 s, schlechteste Sekunde der letzten 60 s), Bildzeit p95, Ladezeit bis zum fertigen Bild und Speicher (nur
Chrome). „Messwerte kopieren“ gibt eine Zeile JSON mit Gerät und GPU für `docs/DECISIONS.md`.
