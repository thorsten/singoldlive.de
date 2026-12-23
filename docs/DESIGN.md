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
| Tafeln über der Stadt (Vorlage)    | `#0B1330` | `panel`        |
| Tafel hervorgehoben, Treffer       | `#1C2957` | `panel-raise`  |
| Suchfeld in der Tafel              | `#111B42` | `panel-field`  |
| Rand in der Tafel                  | `#56659A` | `panel-line`   |
| Text auf der Tafel                 | `#E8ECF7` | `panel-ink`    |
| Text gedämpft auf der Tafel        | `#B9C3E0` | `panel-soft`   |
| Hellgrün der Vorlage (Mein Haus, gewählter Wert) | `#C3D66B` | `lime` |
| Zugschild                          | `#FFC94D` | `train`        |

Die Tafeln über der Stadt folgen der Vorlage aus Claude Design (Screenshot des Betreibers vom 22.12.2026, Werte aus
`starter/index.html`), nicht dem Dunkelblau der Schwesterseiten: Das dunklere Blau trägt über der hellen Stadt besser.

Einen Dunkelmodus der Textseiten gibt es vorerst nicht: Die Stadt bringt ihr eigenes Licht nach Sonnenstand mit
(Phase 3). Farben sind nie das einzige Merkmal (Ladesäulen: Farbe und Zeichen, Plan 5.4).

## Schriften

Selbst gehostet über `@fontsource` (nur Latin), keine Anfragen an Dritte:

- Überschriften: Prompt 700
- Text: Nunito Sans 400, 600, 700, Zahlen mit gleich breiten Ziffern (`tabular-nums`)

Ersatzschriften mit `size-adjust` verhindern Sprünge beim Nachladen (`app.css`, Werte aus Singoldtakt).

## Aufbau der Startseite (Plan Abschnitt 7, umgesetzt)

1. Die Stadt füllt den ersten Bildschirm (`100svh`), schräg von oben; Ortsschilder wie in der Vorlage (St. Michael,
   Bahnhof, Wasserturm, Rathaus, Freibad, TSV-Sportgelände, Singold, „Mein Haus“), ein Klick fliegt hin.
2. Tafel oben links: Zeichen und Uhrzeit, Überschrift (Plan 5.5), Adresssuche; gesuchtes oder angeklicktes Haus mit
   Adresse und Höhe. Ein Klick auf das Zeichen zeigt wieder die ganze Stadt.
3. Unten vier Werte: Bahnhof, Dächer, Ladesäulen, Himmel, mit Erklärzeile; ein Klick fliegt zum Ort. Auf dem Telefon
   zwei mal zwei, ohne Wischen sichtbar.
4. Darunter eine schmale Quellenzeile (Karte und Gebäude); alle Quellen stehen im Menü.
5. Oben rechts „Nur Stadt“ (blendet Tafeln und Schilder aus), „Vollbild“ (nur wo der Browser es kann), das Menü und
   die Bildqualität. Auf dem Telefon stehen „Nur Stadt“ und „Vollbild“ über den Werten, das Menü in der Tafel neben
   der Uhr. Im Menü: Methodik, Status, Impressum, Datenschutz, alle Quellen und der Hinweis, wer das macht.
6. Unter der Stadt Züge, Ladesäulen und Ereignisse als Text. Eine Fußzeile gibt es nicht.
7. Die Umschalter für Tageszeit und Winter aus dem Entwurf gibt es nicht.

## Bedienung und Barrierefreiheit

- Fokus sichtbar über `:focus-visible`, „Zum Inhalt springen“ als erster Link.
- Die vier Werte, die nächsten Züge und die Ladesäulen stehen immer auch als Text im HTML.
- `prefers-reduced-motion`: keine Kamerafahrten, Züge springen statt zu fahren, kein Schneetreiben.
- Neue Überschriften höchstens als `aria-live="polite"`.

## Ladeverhalten

Die Textschriften werden per `<link rel="preload">` aus dem Vite-Manifest vorgeladen (`App\Frontend\FontPreloads`).
Budget nach Plan Abschnitt 7, geprüft mit Lighthouse (`frontend/lighthouserc.json`): LCP höchstens 2,5 s,
alles zusammen höchstens 1,4 MB.
