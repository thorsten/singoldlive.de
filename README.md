# singoldlive.de

Schwabmünchen als lebendige 3D-Miniatur im Vollbild: Züge fahren ein, wenn sie wirklich kommen, Solardächer leuchten,
wenn die Sonne Strom macht, Ladesäulen zeigen, ob sie frei sind, und es schneit, wenn es schneit.
Drittes Projekt neben [Singoldstrom](https://singoldstrom.de) und [Singoldtakt](https://singoldtakt.de).

- Backend: Symfony 8 / PHP 8.5, MariaDB, reine JSON-API unter `/api`
- Frontend: React 19, TypeScript, Tailwind CSS 4, Vite, three.js (`frontend/`)
- Stadtdaten: Python-Skripte in `scripts/city/` aus OpenStreetMap (ODbL) und LoD2 der Bayerischen Vermessungsverwaltung (CC BY 4.0)

## Lokal starten

```
make hooks          # Git-Hooks aktivieren: commitlint, schnelle Checks vor dem Commit, make check vor dem Push
make up             # Docker-Umgebung: App http://localhost:8080, Vite :5173, Adminer :8081
make install        # Composer-Abhängigkeiten (npm installiert der node-Service beim Start)
make db-reset       # Dev-Datenbank anlegen und migrieren
```

Prüfen wie die CI: `make check` (Mago, Migrationen gegen MariaDB mit `doctrine:schema:validate`, PHPUnit mit Coverage ≥ 80 %, `tsc`, Vitest mit Coverage ≥ 80 %, Vite-Build, Playwright, Lighthouse-Budget).
Jede Stufe (Hooks, Backend, Frontend, Stadtdaten, Browser) läuft nur, wenn sie genau diese Eingaben noch nicht bestanden hat; `git push` fragt jede Stufe für den gepushten Commit ab und holt nur nach, was fehlt. Also erst committen, dann `make check`, dann pushen. `make check FORCE=1` prüft alles. In `make check` läuft Lighthouse je Seite einmal (`LH_RUNS=3 make check` für drei Läufe wie in der CI).
Einzeln: `make e2e` (Playwright: Desktop und Telefon, danach die Schilder allein) und `make lighthouse`. Beide bauen das Frontend nach `frontend/e2e/.build` und starten dafür einen kleinen Testserver (`frontend/e2e/server.mjs`), ohne PHP und Datenbank.
Commit-Nachrichten: `make commitlint MSG=<Datei>` oder `make commitlint FROM=<sha> TO=<sha>`.
Ohne Docker, z. B. in einer Sandbox: `LOCAL=1` an `make` bzw. an `git commit`/`git push` hängen.

## Dokumentation

- [docs/PLAN.md](docs/PLAN.md) – Projektplan und Phasen
- [docs/DECISIONS.md](docs/DECISIONS.md) – getroffene Entscheidungen und offene Punkte
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) – Deployment auf all-inkl, Secrets, Cronjobs
- [docs/DESIGN.md](docs/DESIGN.md) – Farben, Schriften, Oberfläche
