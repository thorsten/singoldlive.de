# Design

Grundlage sind der Referenz-Entwurf (https://claude.ai/artifact/5SJUYxJb6vcp64WuFeQE1d, Code in `starter/`) und die
Tokens der Schwesterseiten Singoldstrom und Singoldtakt. Umgesetzt in `frontend/src/styles/app.css`.

## Farben

| Rolle                              | Wert      | Token          |
|------------------------------------|-----------|----------------|
| Kopffläche, Oberfläche über der Stadt | `#1B2A5E` | `hero`       |
| Akzent, leuchtende Solarmodule     | `#ABC950` | `sun`          |
| Problemwerte, belegte Ladesäulen   | `#C93A32` | `problem`      |
| Seitenhintergrund der Textseiten   | `#F4F6FA` | `page`         |
| Text                               | `#121A33` | `text`         |
| Text gedämpft                      | `#4A5570` | `muted`        |
| Text gedämpft auf Dunkelblau       | `#C2CBE6` | `hero-muted`   |
| Links                              | `#0A69CE` | `link`         |

Einen Dunkelmodus der Textseiten gibt es vorerst nicht: Die Stadt bringt ihr eigenes Licht nach Sonnenstand mit
(Phase 3). Farben sind nie das einzige Merkmal (Ladesäulen: Farbe und Zeichen, Plan 5.4).

## Schriften

Selbst gehostet über `@fontsource` (nur Latin), keine Anfragen an Dritte:

- Überschriften: Prompt 700
- Text: Nunito Sans 400, 600, 700, Zahlen mit gleich breiten Ziffern (`tabular-nums`)

Ersatzschriften mit `size-adjust` verhindern Sprünge beim Nachladen (`app.css`, Werte aus Singoldtakt).

## Aufbau der Startseite (Ziel, Plan Abschnitt 7)

1. Die Stadt im Vollbild, schräg von oben.
2. Oben links Überschrift (Plan 5.5) und Adresssuche.
3. Unten vier Werte: Bahnhof, Dächer, Ladesäulen, Himmel. Auf dem Telefon zwei mal zwei, ohne Wischen sichtbar.
4. Darunter eine schmale Quellenzeile, rechts „Nur Stadt“ und „Vollbild“.
5. Die Umschalter für Tageszeit und Winter aus dem Entwurf gibt es nur in der Entwicklung.

Bis zur Engine (Phase 3) zeigt `/` eine Platzhalterseite ohne Zahlen.

## Bedienung und Barrierefreiheit

- Fokus sichtbar über `:focus-visible`, „Zum Inhalt springen“ als erster Link.
- Die vier Werte, die nächsten Züge und die Ladesäulen stehen immer auch als Text im HTML.
- `prefers-reduced-motion`: keine Kamerafahrten, Züge springen statt zu fahren, kein Schneetreiben.
- Neue Überschriften höchstens als `aria-live="polite"`.

## Ladeverhalten

Die Textschriften werden per `<link rel="preload">` aus dem Vite-Manifest vorgeladen (`App\Frontend\FontPreloads`).
Budget nach Plan Abschnitt 7, geprüft mit Lighthouse (`frontend/lighthouserc.json`): LCP höchstens 2,5 s,
alles zusammen höchstens 1,4 MB.
