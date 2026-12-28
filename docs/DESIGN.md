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
2. Kopf oben links: Zeichen, Suchfeld und Uhrzeit in einer Zeile, darunter die Überschrift (Plan 5.5). Ein Klick auf
   das Zeichen zeigt wieder die ganze Stadt. Gewähltes Haus, Ort, Ladesäule oder Weg stehen als eigene Karte darunter
   (Abschnitt „Hauskarte“).
3. Unten vier Werte: Bahnhof, Dächer, Ladesäulen, Himmel, mit Erklärzeile. „Bahnhof“ und „Himmel“ fliegen zu einem
   festen Blick; „Ladesäulen“ und „Dächer“ zeigen einen Überblick über alle Orte in der Stadt (Abschnitt „Schilder und
   Überblick“). Ein zweiter Klick auf denselben Wert schließt die Ansicht. Auf dem Telefon zwei mal zwei, ohne Wischen
   sichtbar.
4. Darunter eine schmale Quellenzeile (Karte, Gebäude und Adressen); alle Quellen stehen auf `/ueber#quellen`, im Menü
   verlinkt, und jede Karte nennt ihre eigene.
5. Oben rechts „Nur Stadt“ (blendet Tafeln und Schilder aus), „Vollbild“ (nur wo der Browser es kann), das Menü und
   die Bildqualität. Auf dem Telefon stehen „Nur Stadt“ und „Vollbild“ über den Werten, das Menü in der Tafel neben
   der Uhr. Im Menü (rund 240 px breit, höchstens 280 × 300 px, ohne Scrollen; gemessen 248 × 268 px): „Über das
   Projekt“, Methodik, Status, „Fehler gefunden?“; unter einem Strich klein in einer Zeile Quellen (`/ueber#quellen`),
   Impressum, Datenschutz und der Hinweis „Privates Projekt, kein Angebot der Bahn, der BRB oder der Stadt.“ Jedes
   Ziel ist 44 px hoch, die aktuelle Seite trägt `aria-current="page"`.
6. Unter der Stadt Züge, Ladesäulen und Ereignisse als Text. Eine Fußzeile gibt es nicht.
7. Die Umschalter für Tageszeit und Winter aus dem Entwurf gibt es nicht.

## Hauskarte (24.12.2026)

Entwurf: https://claude.ai/artifact/6TBgYEHKKHEH84s6AHi6Fy (Quelltext `desktop.dc.html`, `telefon.dc.html` im Auftrag
`data/raw/hauskarte/`). Umgesetzt in `frontend/src/components/house/`.

- **Eine Karte.** Suche, Klick in die Stadt und das Schild „Mein Haus“ öffnen dieselbe Karte (`HouseCard`), mit einem
  gemeinsamen Zustand „gewähltes Haus“ (`chosen.ts`). Höchstens eine Karte ist offen: Haus, Weg, Ort oder Ladesäule;
  alle stecken in derselben Hülle (`StageCard`).
- **Ansichten.** Start, Zum Bahnhof, Anderer Weg, Solarmodule. Zurück führt zur Startansicht, × schließt, Escape geht
  eine Stufe zurück. Ein Klick neben ein Haus schließt die Startansicht.
- **Kopf der Karte.** Adresse als Knopf (fliegt zum Haus), darunter „Mein Haus · 8,6 m hoch“ oder „etwa … (geschätzt)“;
  mehrere Adressen: „Hauptstraße 1 und 2 weitere“. Stern zum Merken mit `aria-pressed`. Beim Vergessen und beim
  Merken eines anderen Hauses acht Sekunden „Rückgängig“, das auch Module und Dachrichtung zurückholt.
- **Startansicht.** Hauptknopf „Zum Bahnhof“ (Hellgrün, 52 px) mit Gehzeit; das Wegenetz lädt erst mit der offenen
  Karte, bis dahin steht nur „Zum Bahnhof“ (gleiche Höhe). Darunter „Anderer Weg“ und, nur am gemerkten Haus mit
  bekanntem Dach, „Solarmodule“; sonst nimmt „Anderer Weg“ die ganze Breite. Anlagen aus dem Register stehen unter dem
  Kopf mit Quelle. Eine Adresse aus OpenStreetMap nennt ihre Quelle in der Karte; die Vermessungsverwaltung nennt die
  Quellenzeile der Seite.
- **Kopf der Seite.** Ohne Karte die große Überschrift, mit Karte die kurze Form (`headline.short` aus `/api/live`) in
  einer Zeile, gedämpft. Es bleibt ein `h1`; Twig, React und `e2e/server.mjs` schreiben dasselbe Markup.
- **Telefon.** Eine Leiste: Zeichen, kurze Überschrift (höchstens zwei Zeilen), Lupe, Menü; keine Uhr. Die Karte ist
  ein Blatt von unten (Ecken 18 px, Griff nur Zierde), höchstens 45 % der Bildhöhe, darüber scrollt der Inhalt; es
  ersetzt Werteleiste, Knöpfe und Quellenzeile, die Quellenzeile steht im Blatt. Schließen mit ×, Wischen nach unten
  (ab 70 px) und Escape. `env(safe-area-inset-bottom)` unten; die Bildschirmtastatur schiebt das Blatt hoch
  (`visualViewport`), das aktive Feld scrollt in den Blick. Unteransichten: Pfeil zurück und der Name der Ansicht
  stehen im Kopf des Blatts, der Stern nur in der Startansicht.
- **Querformat und Desktop.** Karte 376 px breit unter dem Kopf, 8 px Abstand. Ist das Bild höchstens 520 px hoch,
  weichen die Werte der offenen Karte.
- **Kamera.** Haus und Route liegen in der Mitte des freien Teils: zwischen Leiste und Blatt, am Desktop rechts neben
  der Karte (`camera.ts`, `freeInsets`, `framedView`). Dort steht auch die Marke der Tastaturbedienung.
- **Gemessen** (Playwright, `e2e/house-card.spec.ts`, Haus ohne Anlage): Startansicht am Desktop 196 px (Grenze 210),
  Blatt bei 390 × 844 239 px (Grenze 260), bei 360 × 640 255 px, im Querformat 844 × 390 196 px; mit geschätzter Höhe
  und Adresse aus OSM 196 px und 255 px. Eine Adresse aus OSM nennt die Quellenzeile („Karte und Adresse ©
  OpenStreetMap-Mitwirkende“), keine eigene Zeile in der Karte.
- **Hinweis zum Merken.** Rechts in der Zeile der Höhe, unter dem Stern: „☆ nur in diesem Browser“ (12 px, am Desktop
  13 px), für Screenreader die Beschreibung des Sterns. Die Zeile bleibt eine Zeile, die Karte wird nicht höher. Passt
  der Hinweis nicht neben die Höhe („Mein Haus · etwa 5,7 m hoch (geschätzt)“), ist er nicht zu sehen (`docs/DECISIONS.md`).
- **Bewegung.** Karte und Blatt blenden in 0,22 s ein; mit `prefers-reduced-motion` ohne Gleiten.


## Schilder und Überblick

- **Eine Rechnung für alle Schilder** (`engine/signLayout.ts`, `engine/webgl/SignBoard.ts`): Ortsschilder, „Mein Haus“,
  Züge, Haltestellen, Ladesäulen, Filter „Orte“, Start und Ziel eines Wegs. Kein Schild überdeckt ein anderes, keins
  liegt unter einer Tafel; dazwischen bleiben 6 px Luft. Wofür kein Platz ist, das ist ausgeblendet und nicht mit Tab
  erreichbar.
- **Rang:** 1 „Mein Haus“, Weg, gewähltes Schild; 2 Züge; 3 Schilder einer offenen Ansicht (Filter „Orte“, Überblick);
  4 Bahnhof, St. Michael; 5 Rathaus, Wasserturm, TSV, Singold; 6 Bäder, Schulen, Sporthallen; 7 Supermärkte;
  8 Haltestellen und Ladesäulen; 9 Spielplätze. Bei gleichem Rang gewinnt, was schon steht, dann das nähere.
  Haltestellen und Ladesäulen zeigen ihr kleines Zeichen, bevor sie ganz weichen.
- **Ruhe:** Ein stehendes Schild bleibt, bis es wirklich überdeckt wäre; ein ausgeblendetes kommt erst mit 14 px Luft
  zurück. Am Rand kommt ein Schild erst, wenn es ganz im Bild ist. Schilder ab Rang 8 kommen nur dazu, solange weniger
  als etwa 12 Schilder stehen (Telefon 6). Ein Schild mit Fokus bleibt immer. Überblenden in 0,16 s, mit
  `prefers-reduced-motion` ohne.
- **Lange Namen:** höchstens 200 px (Telefon 150 px), dann „…“; der volle Name im Namen des Knopfs und im `title`.
- **Tafeln:** Alles mit `data-block` (Kopf, Karte, Werte, Knöpfe, Menü, Bildqualität, Quellenzeile) sperrt seine Fläche;
  gemessen nach jeder Änderung der Oberfläche, nicht je Bild. Mit „Nur Stadt“ sperrt nichts. Das Menü ist nur
  vorübergehend offen (`data-block="passing"`): Schilder darunter stehen so lange nicht da, behalten aber ihren Platz
  in der Rechnung. Die anderen Schilder bleiben stehen, und der Überblick rückt die Kamera nicht.
- **Überblick „Ladesäulen“ und „Dächer“:** Die Kamera rückt alle Orte in die Mitte des größten freien Rechtecks
  zwischen den Tafeln (`engine/overview.ts`), mit 38° Blick, bei wenig Platz (Telefon mit offenem Blatt) 56°. Ein Ort,
  ein Schild; nahe Orte fallen zusammen („3 frei“, „kein Status“, „6 Dächer, 1 400 kW“), ein Tipp zoomt hinein. Farbe
  steht nie allein: Kreis frei, Quadrat belegt, Ring kein Status. Die Karte nennt oben die Summe und darunter die Liste;
  ein Eintrag fliegt hin und öffnet die vorhandene Karte, „Zurück“ führt zum Überblick.

## Orte mit Öffnungszeiten (24.12.2026)

Auftrag `data/raw/offen/AUFTRAG.md`, umgesetzt in `frontend/src/places/`, `frontend/src/components/places/` und
`engine/webgl/PoiSigns.ts`.

- **Knopf „Orte“.** Am Desktop eine Pille zwischen Suchfeld und Uhr (das Suchfeld zeigt dafür „Adresse oder Ort“), am
  Telefon in der Leiste vor der Lupe: Zeichen mit dem Wort darunter in 44 × 44 px. `aria-pressed`, solange die Karte offen ist.
- **Karte „Orte“** (am Telefon das Blatt): „Nur offene“ im Kopf neben ×, darunter die fünf Gruppen (`aria-pressed`,
  ein zweiter Tipp nimmt die Gruppe weg), dann die Liste: Zeichen, Name, Art und Zustand, Entfernung. Höchstens 40 Zeilen,
  „Alle … zeigen“ holt den Rest. Am Desktop endet die Karte über den Werten (`StageCard tall`).
- **Schilder** nur mit gewählter Gruppe, als HTML über der Stadt (kein Zeichenaufruf): offen hell (Tafelschrift als
  Fläche), zu gedämpft mit „zu“, unbekannt mit „?“, schließt bald mit „bald zu“. Nahe Schilder (56 px) fallen zusammen
  („5 offen“), höchstens 40; ein Tipp zoomt hin, stehen sie auch aus der Nähe zusammen, zeigt die Liste nur sie.
- **Karte eines Orts**: Name, Art und Adresse, Zustand groß, Woche mit hervorgehobenem Tag, „Hierher laufen“, Telefon,
  Website, „Rollstuhlgerecht“ nur bei `wheelchair=yes`, Fuß mit Quelle, Prüfdatum und „Stimmt nicht?“. Escape und der
  Pfeil führen zurück zur Liste, × beendet den Filter.

## Bedienung und Barrierefreiheit

- Fokus sichtbar über `:focus-visible`, „Zum Inhalt springen“ als erster Link.
- Karten: Fokus beim Öffnen auf die Überschrift, beim Schließen zurück zum Auslöser; Tippflächen mindestens 44 px.
- Suche und die Felder Von und Nach: Combobox mit Trefferliste (bis 80 Adressen und 6 Orte, die Liste rollt). Pfeiltasten
  wählen, Pos1 und Ende springen, Eingabe übernimmt (ohne Auswahl den ersten Treffer), Escape leert die Liste; der Fokus
  bleibt im Feld.
- Die vier Werte, die nächsten Züge und die Ladesäulen stehen immer auch als Text im HTML.
- `prefers-reduced-motion`: keine Kamerafahrten, Züge springen statt zu fahren, kein Schneetreiben.
- Neue Überschriften höchstens als `aria-live="polite"`.

## Ladeverhalten

Die Textschriften werden per `<link rel="preload">` aus dem Vite-Manifest vorgeladen (`App\Frontend\FontPreloads`).
Budget nach Plan Abschnitt 7, geprüft mit Lighthouse (`frontend/lighthouserc.json`): LCP höchstens 2,5 s,
alles zusammen höchstens 1,4 MB.

## Wann habe ich Sonne? (28.12.2026)

Umgesetzt in `frontend/src/components/sun/SunFeature.tsx`, Auftrag `data/raw/sonne/AUFTRAG.md`.

- **Einstieg.** Knopf „Wann habe ich Sonne?“ in der Startansicht der Hauskarte und in der Karte eines Orts. Die
  Hauskarte hat damit bis zu drei Knöpfe in einer Zeile (Anderer Weg, Solarmodule, Wann habe ich Sonne?); bei dreien
  ohne Zeichen und in kleinerer Schrift, damit die Höhen der Karte bleiben (`e2e/house-card.spec.ts`).
- **Stelle.** „Tippen Sie auf die Stelle.“ Ein gelber Punkt mit dunklem Rand markiert sie, im Bild immer gleich groß
  und nie verdeckt. Mit der Tastatur gilt die Mitte des freien Bilds (Eingabetaste in der Stadt oder der Knopf „Stelle
  in der Bildmitte wählen“).
- **Karte.** Zuerst ein Satz, dann der Balken von 4 bis 22 Uhr, der Regler, die Legende, die vier Tage, „Zeiten
  einzeln“ zum Aufklappen und der Text über die Grenzen mit Verweis auf `/methodik#sonne`.
- **Nie nur Farbe.** Im Balken ist Sonne ein voller gelber Balken, „hinter Bäumen“ voll hoch und schraffiert, Schatten
  ein niedriger dunkler Streifen; die Legende nennt alle drei, „Zeiten einzeln“ sagt dasselbe als Text.
- **Vorschau.** Weicht das Licht der Stadt von jetzt ab, steht über der Stadt „Vorschau: 21. Juni, 15:00 Uhr“ mit
  „Zurück zu jetzt“: am Telefon mittig unter der Leiste, ab 1100 px mittig oben, dazwischen rechts unter den Knöpfen.
  Sie verdeckt weder Kopf noch Karte noch Knöpfe (`e2e/sun.spec.ts`, 800 bis 1440 px). Kein Abspielen von selbst; mit
  „weniger Bewegung“ springt das Licht, sonst gleitet es 0,3 s.
