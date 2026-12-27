# SingoldLive – Abkürzungen für die lokale Entwicklung
# Alle Befehle laufen in den Docker-Containern.

DC      = docker compose
# -T: ohne TTY, sonst scheitert exec in Git-Hooks ("cannot attach stdin to a TTY-enabled container")
PHP     = $(DC) exec -T php
NODE    = $(DC) run --rm node
# LOCAL=1 führt PHP- und Node-Befehle ohne Docker aus (z. B. in der CI oder in einer Sandbox)
ifdef LOCAL
PHP     =
NODE    = cd frontend &&
endif
export UID := $(shell id -u)
export GID := $(shell id -g)

.PHONY: deps help up down build restart logs sh db-reset install test coverage lint fix fmt-check analyze \
        npm-install npm-test npm-coverage typecheck check check-browser precommit migrations-check npm-build e2e lighthouse commitlint cron hooks collect daily samples \
        city city-test trees-crop prototype prototype-serve og-image icons terrain-shots terrain-measure

help: ## Diese Hilfe anzeigen
	@grep -E '^[a-zA-Z_-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[33m%-14s\033[0m %s\n", $$1, $$2}'

up: ## Umgebung starten (http://localhost:8080)
	$(DC) up -d --build

down: ## Umgebung stoppen
	$(DC) down

build: ## Images neu bauen
	$(DC) build --pull

restart: down up ## Neu starten

logs: ## Logs verfolgen
	$(DC) logs -f

sh: ## Shell im PHP-Container
	$(DC) exec php bash

install: ## Composer-Abhängigkeiten installieren (npm installiert der node-Service selbst beim Start)
	$(PHP) composer install

db-reset: ## Dev-Datenbank neu aufsetzen und migrieren
	$(PHP) bin/console doctrine:database:drop --force --if-exists
	$(PHP) bin/console doctrine:database:create
	$(PHP) bin/console doctrine:migrations:migrate -n

collect: ## Live-Sammler einmal laufen lassen (Züge, Solar, Ladesäulen, Wetter in die Dev-DB, wie der Cronjob)
	$(PHP) bin/console app:live:collect

samples: ## Echte, gekürzte Antworten aller Quellen nach var/samples speichern (Rohmaterial für Fixtures)
	$(PHP) bin/console app:live:fetch-samples

daily: ## Tägliche Arbeit: Anlagen holen und alte Daten aufräumen, wie der Cronjob
	$(PHP) bin/console app:daily

# Python-Umgebung für die Stadtdaten (scripts/city/requirements.txt), damit nichts ins System-Python muss
# --copies: bin/python ist sonst ein Symlink auf das System-Python, und touch würde dessen Zeitstempel setzen
var/venv/bin/python: scripts/city/requirements.txt
	python3 -m venv --copies var/venv
	var/venv/bin/python -m pip install --quiet -r scripts/city/requirements.txt
	touch var/venv/bin/python

# Mit data/raw/avv/GTFS_AVV.zip kommen die Buslinien dazu und der Prüfbericht der Haltestellen nach var/stops-report.md
GTFS := $(wildcard data/raw/avv/GTFS_AVV.zip)
# Mit den Kacheln des DGM1 in data/raw/dgm1 kommt das Höhenraster aus dem Geländemodell statt aus den LoD2-Hausböden
DGM := $(wildcard data/raw/dgm1/*.tif)
# Mit den Einzelbäumen der Bayerischen Vermessungsverwaltung (zugeschnitten, sonst das ganze Los) ersetzen amtliche Bäume
# die gezeichneten, Prüfbericht nach var/trees-report.md; ohne Datei wie bisher
TREES := $(firstword $(wildcard data/raw/baeume/schwabmuenchen-baeume.gpkg data/raw/baeume/126027_baeume.gpkg))

city: var/venv/bin/python ## Stadtdaten aus data/raw (OSM, LoD2, DGM1, Fahrplan des AVV) nach public/city bauen
	var/venv/bin/python -m scripts.city.build --osm data/raw/map.osm --lod2 data/raw/schwabmuenchen-lod2.zip --out public/city \
		$(if $(GTFS),--gtfs $(GTFS) --report var/stops-report.md) $(if $(DGM),--dgm data/raw/dgm1) --pois-report var/pois-report.md \
		$(if $(TREES),--trees $(TREES) --trees-report var/trees-report.md)
	var/venv/bin/python -m scripts.city.digest public/city frontend/src/engine/city-digest.json

trees-crop: var/venv/bin/python ## Einzelbäume: das Los 126027_baeume.gpkg auf die Stadt plus 100 m zuschneiden (für daten-lod2)
	var/venv/bin/python -m scripts.city.trees --crop data/raw/baeume/126027_baeume.gpkg data/raw/baeume/schwabmuenchen-baeume.gpkg

city-test: var/venv/bin/python ## pytest der Stadtdaten (Prüfgrößen aus Abschnitt 6 nur mit data/raw)
	var/venv/bin/python -m pytest -q scripts/city/tests

prototype: var/venv/bin/python ## Entwurf aus starter/ mit den echten Rohdaten bauen (var/prototype, für Phase 1)
	var/venv/bin/python -m scripts.prototype.build --osm data/raw/map.osm --lod2 data/raw/schwabmuenchen-lod2.zip --out var/prototype

prototype-serve: ## Entwurf im WLAN ausliefern: http://<IP dieses Rechners>:8090 auf Telefon und Tablet öffnen
	@echo "Im WLAN: http://$$(ipconfig getifaddr en0 2>/dev/null || hostname -I 2>/dev/null | cut -d' ' -f1):8090"
	python3 -m http.server 8090 --bind 0.0.0.0 --directory var/prototype/seite

# Gelände (docs/PLAN.md 5.7): Bilder der Seite und Messung der Dreiecke, beide im Chromium ohne Grafikkarte (SwiftShader)
terrain-shots: ## Gelände: Bilder der ausgelieferten Seite nach docs/terrain (Start, Bahnhof, Ladesäule, Mein Haus, Route, Regen, Nacht, Telefon)
	$(NODE) sh -c 'npx vite build --outDir /tmp/singoldlive-terrain-build --emptyOutDir && E2E_BUILD=/tmp/singoldlive-terrain-build node scripts/terrain-shots.mjs'

terrain-measure: ## Gelände: gezeichnete Dreiecke der ganzen Stadt mit und ohne Gelände (Build mit VITE_TERRAIN=0)
	$(NODE) sh -c 'npx vite build --outDir /tmp/singoldlive-terrain-mit --emptyOutDir && VITE_TERRAIN=0 npx vite build --outDir /tmp/singoldlive-terrain-ohne --emptyOutDir && MEASURE_BUILDS=mit=/tmp/singoldlive-terrain-mit,ohne=/tmp/singoldlive-terrain-ohne node scripts/terrain-measure.mjs'

icons: ## App-Icons der PWA aus public/favicon.svg neu erzeugen (public/icon-*.png, apple-touch-icon.png)
	$(NODE) node scripts/icons.mjs

og-image: ## Vorschaubild für geteilte Links neu erzeugen (public/og-image.png)
	$(NODE) node scripts/og-image.mjs

test: ## PHPUnit ausführen
	$(PHP) bin/phpunit

coverage: ## PHPUnit mit Coverage (Gate 80 %)
	$(PHP) php -d pcov.enabled=1 -d xdebug.mode=off bin/phpunit --coverage-text --coverage-clover var/coverage/clover.xml --coverage-html var/coverage/html
	$(PHP) php bin/coverage-check.php var/coverage/clover.xml 80

lint: ## Mago Lint
	$(PHP) vendor/bin/mago lint

fix: ## Mago Format
	$(PHP) vendor/bin/mago format

fmt-check: ## Mago Format prüfen, ohne zu schreiben
	$(PHP) vendor/bin/mago format --check

analyze: ## Mago Analyse
	$(PHP) vendor/bin/mago analyze

# Abhängigkeiten nachziehen, sobald sich eine Lock-Datei geändert hat (Stempel in var/, nicht versioniert): Nach einem
# Wechsel des Branches scheiterten Checks sonst an fehlenden Paketen (24.12.2026: „Cannot find module 'opening_hours'“)
deps: var/.deps-composer var/.deps-npm ## Composer und npm installieren, wenn sich composer.lock oder package-lock.json geändert hat

var/.deps-composer: composer.lock
	$(PHP) composer install
	@mkdir -p var && touch $@

var/.deps-npm: frontend/package-lock.json
	$(MAKE) npm-install
	@mkdir -p var && touch $@

npm-install: ## npm-Abhängigkeiten im laufenden node-Service neu installieren (nach make up)
ifdef LOCAL
	$(NODE) npm install
else
	$(DC) exec -T node npm install
endif

npm-test: ## Vitest ausführen
	$(NODE) npm run test -- --run

npm-coverage: ## Vitest mit Coverage (Gate 80 %)
	$(NODE) npm run test -- --run --coverage

typecheck: ## TypeScript prüfen
	$(NODE) npx tsc --noEmit

# Sandbox ohne MariaDB: .env.test.local zeigt auf SQLite (docs/DECISIONS.md, „Prüfen ohne Docker“)
SQLITE_TEST := $(shell grep -sl '^DATABASE_URL=.*sqlite' .env.test.local)

migrations-check: ## Migrationen frisch auf die Test-DB (MariaDB) anwenden und gegen das Mapping prüfen, wie die CI
ifneq ($(SQLITE_TEST),)
	@echo "!! Test-DB ist SQLite (.env.test.local): Migrationen NICHT gegen MariaDB ausgeführt, das prüft die CI."
	@echo "!! Ersatz: Mapping validieren und Migrationen mit dem MariaDB-DDL des Mappings vergleichen."
	$(PHP) bin/console doctrine:schema:validate --skip-sync --env=test
	$(PHP) bin/phpunit --no-coverage tests/Functional/Migrations
else
	$(PHP) bin/console doctrine:schema:drop --full-database --force --env=test
	$(PHP) bin/console doctrine:migrations:migrate -n --allow-no-migration --env=test
	$(PHP) bin/console doctrine:schema:validate --env=test
endif

npm-build: ## Vite-Build wie die CI, in ein temporäres Verzeichnis (public/build des Dev-Servers bleibt unberührt)
	$(NODE) npx vite build --outDir /tmp/singoldlive-build-check --emptyOutDir && rm -rf /tmp/singoldlive-build-check

e2e: ## Playwright (Desktop und Mobil) gegen den Vite-Build mit festen API-Daten, siehe frontend/e2e
	$(NODE) npm run e2e

lighthouse: ## Lighthouse-Budget (Performance, Barrierefreiheit, Best Practices) gegen denselben Build, siehe frontend/lighthouserc.json
	$(NODE) npm run lighthouse

commitlint: ## Commit-Nachrichten wie die CI prüfen: MSG=<Datei relativ zum Repo> oder FROM=<sha> TO=<sha>
	$(NODE) npx --no-install commitlint --config ../commitlint.config.mjs $(if $(MSG),--edit $(MSG),--from $(FROM) --to $(TO))

precommit: deps lint fmt-check analyze typecheck ## Schnelle Checks vor jedem Commit (Git-Hook pre-commit)

# Lighthouse-Läufe je Seite in make check; die CI nimmt die drei aus frontend/lighthouserc.json
LH_RUNS ?= 1

check-browser: ## Vite-Build einmal, darauf Playwright, die Zeitprüfung des Starts und das Lighthouse-Budget (in make check; einzeln: make e2e, make lighthouse)
	$(NODE) npm run build:e2e
	$(NODE) npx playwright test
	$(NODE) npm run e2e:start
	$(NODE) npx lhci autorun --collect.numberOfRuns=$(LH_RUNS)

# Jede Stufe läuft nur, wenn sich ihre Eingaben seit ihrem letzten bestandenen Lauf geändert haben (bin/check-stage,
# Stempel in var/check-stamps): Ein Commit nur an der Doku prüft nichts noch einmal, einer nur am Backend kein Playwright.
# Eine Stufe nennt alles, was ihre Tests lesen, auch über die Grenzen hinweg: PHPUnit liest frontend/e2e/fixtures und
# public, Vitest und pytest lesen public/city. FORCE=1 prüft alles; die CI kennt keine Stempel und prüft immer alles.
IN_ALL      = Makefile bin/check-stage compose.yaml docker
IN_BACKEND  = $(IN_ALL) bin config src tests templates public frontend/e2e/fixtures composer.json composer.lock symfony.lock \
              phpunit.dist.xml mago.toml .env .env.dev .env.test
IN_FRONTEND = $(IN_ALL) frontend public
IN_CITY     = $(IN_ALL) scripts public/city frontend/src/engine/city-digest.json
# Was den Lauf außer den Dateien bestimmt: ohne Docker (Ersatzchecks), Test-DB, Lighthouse-Läufe, Rohdaten der Stadt
KEY         = local=$(LOCAL) sqlite=$(SQLITE_TEST)
STAGE       = CHECK_FORCE=$(FORCE) bin/check-stage

# Merkt sich nach Erfolg den geprüften Stand (Tree von HEAD) in var/check-passed; der Hook pre-push überspringt
# make check, wenn genau dieser Stand gepusht wird. Nur bei sauberem Arbeitsbaum und nicht mit LOCAL=1 (Ersatzchecks).
check: deps ## Alles prüfen, was auch die CI prüft, je Stufe nur bei geänderten Eingaben (FORCE=1: alles; Git-Hook pre-push; commitlint prüft der Hook zusätzlich)
	@CHECK_KEY='$(KEY)' $(STAGE) backend '$(IN_BACKEND)' $(MAKE) --no-print-directory lint fmt-check analyze migrations-check coverage
	@CHECK_KEY='$(KEY)' $(STAGE) frontend '$(IN_FRONTEND)' $(MAKE) --no-print-directory typecheck npm-coverage
	@CHECK_KEY="$(KEY) raw=$$(ls -lRL data/raw 2>/dev/null | git hash-object --stdin)" $(STAGE) city '$(IN_CITY)' $(MAKE) --no-print-directory city-test
	@CHECK_KEY='$(KEY) lighthouse=$(LH_RUNS)' $(STAGE) browser '$(IN_FRONTEND)' $(MAKE) --no-print-directory check-browser
ifndef LOCAL
	@mkdir -p var; if [ -z "$$(git status --porcelain)" ]; then git rev-parse 'HEAD^{tree}' > var/check-passed; echo "✓ make check: Stand gemerkt, der nächste Push dieses Stands prüft nicht noch einmal"; else rm -f var/check-passed; echo "✓ make check (Arbeitsbaum nicht sauber: Stand nicht gemerkt)"; fi
endif

cron: ## Cron-Simulation (live alle 5 Minuten, daily alle 24 Stunden) mitstarten
	$(DC) --profile cron up -d cron

hooks: ## Git-Hooks aktivieren: commit-msg (commitlint), pre-commit (schnelle Checks), pre-push (make check)
	git config core.hooksPath .githooks
