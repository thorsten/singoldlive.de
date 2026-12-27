# SingoldLive

Schwabmünchen als lebendige 3D-Miniatur im Vollbild: Züge, Solarstrom, Ladesäulen und Wetter verändern das Bild.
Drittes Projekt neben Singoldstrom (`thorsten/singoldstrom.de`) und Singoldtakt (`thorsten/singoldtakt.de`).
Singoldtakt ist die Vorlage für Aufbau, Tooling, CI, Hooks und Deployment: Was dort gelöst ist, wird übernommen und
nicht neu erfunden. Neu ist nur three.js.

Der Plan liegt in `docs/PLAN.md`. Arbeite die Phasen dort der Reihe nach ab und hake erledigte Punkte ab.
Entscheidungen, Abweichungen vom Plan und offene Punkte für den Betreiber stehen mit Begründung in `docs/DECISIONS.md`.
Referenz-Entwurf: https://claude.ai/artifact/5SJUYxJb6vcp64WuFeQE1d, Code des Entwurfs in `starter/` (kein Produktionscode).

## Stack
- Backend: Symfony 8, PHP 8.5, Doctrine, MariaDB. Reine JSON-API unter `/api`.
- Frontend: React 19, TypeScript (strict), Tailwind CSS 4, Vite in `frontend/`, Build nach `public/build` (pentatrion/vite-bundle).
- 3D: three.js als npm-Paket, ohne React-Wrapper. Die Engine ist eine eigene Klasse, React zeichnet nur die Oberfläche.
  Rechnen (Zugposition, Sonnenstand, Dekodierung, Kamerafahrt, Überschrift) getrennt von Zeichnen, als reine Funktionen.
- Stadtdaten: Python-Skripte in `scripts/city/` (pytest), Ausgabe nach `public/city/`. Gebäude (LoD2, CC BY 4.0) und
  OpenStreetMap (ODbL) bleiben in getrennten Dateien.
- Lokal: Docker Compose (`compose.yaml`, `make help` zeigt alle Befehle). App unter http://localhost:8080, Vite unter :5173, Adminer unter :8081.
- Hosting: all-inkl, **nur FTP, kein SSH**. Cronjobs bei all-inkl rufen URLs auf. Jede Arbeit, die der Cron anstößt,
  liegt deshalb in einem Service, den sowohl ein Console-Command (lokal) als auch ein Endpoint unter
  `/api/internal/cron/*` (Server) aufruft. Schwere Arbeit (Stadtdaten) läuft in GitHub Actions.

## Regeln
- Sprache in UI und Doku: Deutsch. Code, Bezeichner und Commits: Englisch.
- Commits nach **Conventional Commits**: `<type>(<scope>): <description>`, Beschreibung im Imperativ, klein geschrieben, ohne Punkt.
  - Typen: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`
  - Scopes: `api`, `live`, `city`, `engine`, `frontend`, `ui`, `docker`, `deploy`, `deps`
  - Breaking Changes mit `!` und `BREAKING CHANGE:` im Body
  - Keine `Co-Authored-By`-Zeile und kein „Generated with Claude Code“ in Commits oder PR-Beschreibungen.
  - Ein Commit pro logischer Änderung. Der Hook `.githooks/commit-msg` prüft mit commitlint und `commitlint.config.mjs`, also mit denselben Regeln wie die CI. Nur die Scopes oben sind erlaubt, sonst keinen Scope angeben.
- Testabdeckung mindestens 80 %, sowohl Backend (PHPUnit 13) als auch Frontend (Vitest). Die CI bricht darunter ab.
  Ausgenommen ist nur der dünne WebGL-Teil der Engine; jede Ausnahme steht in `docs/DECISIONS.md`.
- Stadtdaten: pytest und die Prüfgrößen aus Abschnitt 6 von `docs/PLAN.md`. Zwei Läufe liefern bytegleiche Dateien
  (feste Zufallszahlen, sortierte Ausgabe).
- Lokal läuft alles, was die CI prüft, bevor es dort landet. Die Git-Hooks (`make hooks`) erzwingen das für Menschen und Agenten:
  - `commit-msg`: commitlint
  - `pre-commit`: `make precommit` (Mago lint, format, analyze, `tsc --noEmit`)
  - `pre-push`: commitlint über die neuen Commits und `make check` (zusätzlich Migrationen gegen MariaDB mit `doctrine:schema:validate`, PHPUnit und Vitest mit Coverage ≥ 80 %, pytest der Stadtdaten, Vite-Build, Playwright und das Lighthouse-Budget; einzeln `make e2e` und `make lighthouse`). Jede Stufe von `make check` (Hooks, Backend, Frontend, Stadtdaten, Browser) läuft nur, wenn sie genau diese Eingaben noch nicht bestanden hat (`bin/check-stage`, Stempel in `var/check-stamps`, Eingaben im `Makefile`); `make check FORCE=1` prüft alles. Der Hook fragt jede Stufe für den gepushten Commit einzeln ab, sagt in einer Zeile, was er überspringt und was er nachholt, und holt nur das nach. Frontend, Stadtdaten und Browser gelten auch aus der Sandbox (`LOCAL=1`); das Backend zählt nur gegen MariaDB und läuft nach einem Lauf mit SQLite beim Push im Docker noch einmal. Liest ein Test eine Datei außerhalb der Pfade seiner Stufe, den Pfad dort ergänzen. `make hooks-test` prüft `bin/check-stage`, den Hook und das Deploy-Skript gegen Attrappen.
- Agenten führen diese Checks selbst aus: `make precommit` vor jedem Commit, `make check` und commitlint vor jedem Merge, Push oder „fertig“. Reihenfolge: erst committen, dann `make check`, dann „fertig“; so gilt der Lauf für genau den Commit, der gepusht wird, und der Push prüft ihn nicht noch einmal. Kommt ein neuer Check in `.github/workflows/ci.yml` dazu, gehört er auch in `make check`.
- Kann ein Check in der Umgebung nicht laufen (z. B. MariaDB oder Docker in einer Sandbox), ihn mit dem nächstbesten Ersatz ausführen und im Bericht ausdrücklich nennen, was nicht geprüft wurde. `--no-verify` nur in diesem Fall und nie stillschweigend.
- Im Frontend kein `any`.
- Gebaut wird ausschließlich in GitHub Actions (Composer ohne Dev-Pakete, Vite-Build). Deployment per FTP auf all-inkl aus der Action, nie manuell vom Rechner.
- Externe HTTP-Calls (Singoldtakt, Singoldstrom, Open-Meteo, Downloads) in Tests immer mocken. Fixtures stammen aus
  echten, gekürzten Antworten; selbst gebaute Beispiele sind als solche gekennzeichnet.
- Der Browser spricht nur mit `singoldlive.de`. Das Backend sammelt, speichert und liefert aus; keine IP-Adresse geht an Dritte.
- Keine Daten erfinden. Fehlt eine Zahl oder ein Feld, nachfragen oder als offen markieren. Was nur gezeichnet ist,
  steht auf `/methodik`; fehlt ein Wert, steht dort „keine aktuellen Daten“. Die Werte in Abschnitt 6 von `docs/PLAN.md`
  sind Prüfgrößen für die Datenaufbereitung, keine Anzeigewerte.
- Jede Zahl auf der Seite ist über die Methodik nachvollziehbar. Freche Überschriften nur, wenn eine Zahl auf derselben
  Seite sie trägt; keine Ursachen behaupten, keine Schuldzuweisung, kein Spott über Personal.
- Zugarten nennen (RE, BRB), keine Betreiberfirmen. Lackierung neutral, keine Logos.
- Solaranlagen einzeln nur aus `/api/plants` von Singoldstrom, nie private. Eigene Module nur im `localStorage`.
- Keine Cookies, kein Tracking, keine Drittanbieter-Skripte, keine extern geladenen Fonts, kein CDN für three.js.
- Keine Logos der Bahn, der BRB, der Stadt oder von Geschäften, auch nicht an Gebäuden. Kein Stadtwappen.
  Namen von Orten (Supermärkte, Schulen, Bäder, Sporthallen, Spielplätze) stehen als Text auf Ortsschildern, so wie OpenStreetMap
  sie nennt: ohne Logo, ohne Markenfarben, in der Schrift der Seite.
  Hinweis im Menü: „kein Angebot der Bahn, der BRB oder der Stadt“.
- Interne Endpoints (`/api/internal/*`) nur mit Token; Tokenvergleich mit `hash_equals`.
- Zugangsdaten, API-Schlüssel und Tokens nur in `.env.local` und in den Secrets von GitHub. Nie auslesen, nie ausgeben,
  nie in Dateien schreiben, die ins Repository gehen.
- Alle Quellen stehen auf `/ueber#quellen`, im Menü verlinkt (eine Fußzeile gibt es nicht); Karte und Gebäude immer in der
  Quellenzeile, jede Karte nennt ihre Quelle: „Quelle: DB InfraGO AG, OpenBoards“, Marktstammdatenregister, Ladesäulenregister,
  Open-Meteo (CC BY 4.0), „Radardaten: Deutscher Wetterdienst, bearbeitet“ (CC BY 4.0, über Bright Sky),
  „© OpenStreetMap-Mitwirkende“ (ODbL), „Bayerische Vermessungsverwaltung – www.geodaten.bayern.de“ (bearbeitet).
- Rohdaten (LoD2) liegen auf dem Branch `daten-lod2` und kommen nicht nach `main`. Lokal liegen sie in `data/raw/` (nicht versioniert).
- Vor Unumkehrbarem fragen: Repository veröffentlichen, auf `main` pushen, deployen, Daten löschen.
