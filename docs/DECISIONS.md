# Entscheidungen

Abweichungen vom Plan (`docs/PLAN.md`) und Wahl zwischen Alternativen, jeweils mit Begründung. Offene Punkte für den
Betreiber stehen gesammelt am Anfang.

## Offen für Thorsten

Punkte, die ohne den Betreiber nicht zu erledigen sind. Die Haken in `docs/PLAN.md` fehlen genau dort.

| Punkt                                                                                                   | Phase |
|---------------------------------------------------------------------------------------------------------|-------|
| `build` prüfen und nach `main` bringen; `main` auf GitHub als Standardbranch setzen (Push nur durch ihn) | 0     |
| Domain `singoldlive.de`, PHP 8.5 und Document Root `public/` im KAS, MariaDB anlegen, `.env.local` per FTP | 0     |
| GitHub-Secrets im Environment `production`: `FTP_SERVER`, `FTP_USERNAME`, `FTP_PASSWORD`, `IMPORT_TOKEN` | 0     |
| Ersten Deploy aus der Action auslösen und den Smoke-Test abwarten (Meilenstein Phase 0)                  | 0     |
| Kontaktadresse im Impressum: vorerst `thorsten@singoldtakt.de`, eigene Adresse für `singoldlive.de`?     | 0     |
| Kürzester Cron-Abstand im KAS (Plan, Abschnitt 10); Cronjobs `live` und `daily` einrichten               | 4     |
| Kontakt im User-Agent der Abrufe: vorerst die Projekt-URL, keine Mailadresse (siehe unten)               | 4     |
| Meilenstein Phase 4: 24 Stunden Betrieb ohne Lücke, Stichprobe von zehn Zügen gegen `singoldtakt.de`     | 4     |
| Workflow `build-city.yml` einmal von Hand starten und den Pull Request prüfen                            | 2     |
| Phase 1 (Messung auf echten Geräten) und damit Phase 3                                                  | 1, 3  |

## Vorlage: Singoldtakt aus `vorlage/` (Phase 0)

Übernommen wurde der Stand von Singoldtakt, wie er am 22.12.2026 unter `vorlage/` lag (nur gelesen, nicht versioniert).
Spätere Verbesserungen dort (Hooks, CI, Deploy) sind nicht automatisch hier und müssen bei Bedarf nachgezogen werden.

## Gerüst: Fachliches entfernt, Querschnitt behalten (Phase 0)

Behalten: Kernel (UTC, kürzeste Fließkommazahlen in JSON, Cache-Verzeichnis je Build), Token-Firewall für
`/api/internal/*`, Migrations-Endpoint für den Deploy, `DevNoCacheListener`, `FontPreloads`, Twig-Hülle, Hooks, CI,
Deploy, Watchdog, Makefile, Docker Compose, Mago, PHPUnit, Vitest, Playwright und Lighthouse.
Entfernt: Fahrplan, Archiv, Statistik, Anschlüsse, Rückblick, Sitemap und der Import-Workflow.

Vorerst weggelassen, weil die Platzhalterseite sie nicht braucht: Theme-Umschalter (die Stadt hat ein eigenes Licht
nach Tageszeit), Service Worker und Web-App-Manifest (Phase 8, PWA), Vorschaubild (Phase 7), Sitemap (Phase 7).
`frontend/package-lock.json` stammt aus Singoldtakt und ist für den neuen Paketnamen neu geschrieben.

Die Watchdog-Action prüft statt `/api/meta` den Endpunkt `/api/status`, der laut Plan mit HTTP 503 antwortet, sobald
eine Pflichtquelle veraltet ist. Sie bleibt aus, bis die Repository-Variable `WATCHDOG` auf `on` steht.

## Zwei Tokens wie bei den Schwestern (Phase 0)

`CRON_TOKEN` steht als Query-Parameter in der Cron-URL und damit in Logs des KAS; `IMPORT_TOKEN` (Bearer-Header)
schützt die Migration. Getrennte Werte begrenzen den Schaden, falls die Cron-URL bekannt wird. Der Dev-Wert von
`APP_SECRET` in `.env.dev` ist neu erzeugt und nicht der von Singoldtakt.

## Impressum und Datenschutz schon in Phase 0

Die Platzhalterseite ist öffentlich und braucht deshalb Impressum (§ 5 DDG) und Datenschutzerklärung, übernommen aus
Singoldtakt. Die Kontaktadresse ist vorerst die von Singoldtakt, bis es eine eigene gibt (offen, siehe oben).
Der Abschnitt zu `localStorage` für „Mein Haus“ kommt mit Phase 6 dazu.

## Prüfen ohne Docker (Sandbox)

In der Arbeitsumgebung von Claude gibt es weder Docker noch MariaDB. Die Checks laufen dort mit `LOCAL=1`:

- PHPUnit und `migrations-check` gegen SQLite über `.env.test.local` (nicht versioniert) mit
  `DATABASE_URL=sqlite:///%kernel.project_dir%/var/data_test.db`; `tests/bootstrap.php` lässt das zu.
  Ob die Migrationen auf MariaDB laufen und `doctrine:schema:validate` dort passt, prüft erst die CI.
- Playwright und Lighthouse mit dem Chromium des Systems (`CHROME_PATH=/usr/bin/chromium`).
- Die Hooks laufen mit `LOCAL=1 git commit`.
