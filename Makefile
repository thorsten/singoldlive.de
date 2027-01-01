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
        npm-install npm-test npm-coverage typecheck check check-browser hooks-test precommit migrations-check npm-build e2e lighthouse commitlint cron hooks collect daily samples \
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

# Python-Umgebung für die Stadtdaten (scripts/city/requirements.txt), damit nichts ins System-Python muss.
# Je Betriebssystem und Prozessor eine eigene (var/venv-Darwin-arm64, var/venv-Linux-aarch64): Mac und Sandbox teilen
# sich den Ordner, und die Umgebung des einen startet auf dem anderen nicht („exec format error“).
VENV   := var/venv-$(shell uname -s)-$(shell uname -m)
PYTHON := $(VENV)/bin/python

# --copies: bin/python ist sonst ein Symlink auf das System-Python, und touch würde dessen Zeitstempel setzen.
# Fehlt dem System-Python ensurepip (Debian ohne python3-venv), installiert sein pip in die Umgebung hinein.
$(PYTHON): scripts/city/requirements.txt
	python3 -m venv --copies $(VENV) 2>/dev/null || python3 -m venv --copies --without-pip $(VENV)
	$(PYTHON) -m pip --version >/dev/null 2>&1 \
		&& $(PYTHON) -m pip install --quiet -r scripts/city/requirements.txt \
		|| python3 -m pip --python $(PYTHON) install --quiet -r scripts/city/requirements.txt
	touch $(PYTHON)

# Mit data/raw/avv/GTFS_AVV.zip kommen die Buslinien dazu und der Prüfbericht der Haltestellen nach var/stops-report.md
GTFS := $(wildcard data/raw/avv/GTFS_AVV.zip)
# Mit den Kacheln des DGM1 in data/raw/dgm1 kommt das Höhenraster aus dem Geländemodell statt aus den LoD2-Hausböden
DGM := $(wildcard data/raw/dgm1/*.tif)
# Mit den Einzelbäumen der Bayerischen Vermessungsverwaltung (zugeschnitten, sonst das ganze Los) ersetzen amtliche Bäume
# die gezeichneten, Prüfbericht nach var/trees-report.md; ohne Datei wie bisher
TREES := $(firstword $(wildcard data/raw/baeume/schwabmuenchen-baeume.gpkg data/raw/baeume/126027_baeume.gpkg))

city: $(PYTHON) ## Stadtdaten aus data/raw (OSM, LoD2, DGM1, Fahrplan des AVV) nach public/city bauen
	$(PYTHON) -m scripts.city.build --osm data/raw/map.osm --lod2 data/raw/schwabmuenchen-lod2.zip --out public/city \
		$(if $(GTFS),--gtfs $(GTFS) --report var/stops-report.md) $(if $(DGM),--dgm data/raw/dgm1) --pois-report var/pois-report.md \
		$(if $(TREES),--trees $(TREES) --trees-report var/trees-report.md)
	$(PYTHON) -m scripts.city.digest public/city frontend/src/engine/city-digest.json

trees-crop: $(PYTHON) ## Einzelbäume: das Los 126027_baeume.gpkg auf die Stadt plus 100 m zuschneiden (für daten-lod2)
	$(PYTHON) -m scripts.city.trees --crop data/raw/baeume/126027_baeume.gpkg data/raw/baeume/schwabmuenchen-baeume.gpkg

city-test: $(PYTHON) ## pytest der Stadtdaten (Prüfgrößen aus Abschnitt 6 nur mit data/raw)
	$(PYTHON) -m pytest -q scripts/city/tests

prototype: $(PYTHON) ## Entwurf aus starter/ mit den echten Rohdaten bauen (var/prototype, für Phase 1)
	$(PYTHON) -m scripts.prototype.build --osm data/raw/map.osm --lod2 data/raw/schwabmuenchen-lod2.zip --out var/prototype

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
	$(PHP_TEST) bin/phpunit

coverage: ## PHPUnit mit Coverage (Gate 80 %)
	$(PHP_TEST) php -d pcov.enabled=1 -d xdebug.mode=off bin/phpunit --coverage-text --coverage-clover var/coverage/clover.xml --coverage-html var/coverage/html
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

# Test-DB. Ohne Docker (LOCAL=1) darf .env.test.local auf SQLite zeigen (Sandbox ohne MariaDB, docs/DECISIONS.md,
# „Prüfen ohne Docker“): Dann läuft für die Migrationen eine Ersatzprüfung. Im Docker gilt immer die MariaDB aus
# .env.test (db-test), auch wenn die Sandbox ihre .env.test.local im gemeinsamen Ordner liegen hat: Sonst liefe der
# Ersatz auch dort, und die echte Prüfung bliebe allein der CI.
ifdef LOCAL
SQLITE_TEST := $(shell grep -sl '^DATABASE_URL=.*sqlite' .env.test.local)
PHP_TEST     =
else
SQLITE_TEST :=
TEST_DB     := $(shell sed -n 's/^DATABASE_URL="\{0,1\}\([^"]*\)"\{0,1\}$$/\1/p' .env.test)
PHP_TEST     = $(DC) exec -T -e 'DATABASE_URL=$(TEST_DB)' php
endif

migrations-check: ## Migrationen frisch auf die Test-DB (MariaDB) anwenden und gegen das Mapping prüfen, wie die CI
ifneq ($(SQLITE_TEST),)
	@echo "!! Test-DB ist SQLite (.env.test.local): Migrationen NICHT gegen MariaDB ausgeführt, das prüft der Lauf im Docker vor dem Push und die CI."
	@echo "!! Ersatz: Mapping validieren und Migrationen mit dem MariaDB-DDL des Mappings vergleichen."
	$(PHP_TEST) bin/console doctrine:schema:validate --skip-sync --env=test
	$(PHP_TEST) bin/phpunit --no-coverage tests/Functional/Migrations
else
	$(PHP_TEST) bin/console doctrine:schema:drop --full-database --force --env=test
	$(PHP_TEST) bin/console doctrine:migrations:migrate -n --allow-no-migration --env=test
	$(PHP_TEST) bin/console doctrine:schema:validate --env=test
endif

npm-build: ## Vite-Build wie die CI, in ein temporäres Verzeichnis (public/build des Dev-Servers bleibt unberührt)
	$(NODE) npx vite build --outDir /tmp/singoldlive-build-check --emptyOutDir && rm -rf /tmp/singoldlive-build-check

e2e: ## Playwright (Desktop und Telefon, dann die Schilder allein) gegen den Vite-Build mit festen API-Daten, siehe frontend/e2e
	$(NODE) npm run e2e

lighthouse: ## Lighthouse-Budget (Performance, Barrierefreiheit, Best Practices) gegen denselben Build, siehe frontend/lighthouserc.json
	$(NODE) npm run lighthouse

commitlint: ## Commit-Nachrichten wie die CI prüfen: MSG=<Datei relativ zum Repo> oder FROM=<sha> TO=<sha>
	$(NODE) npx --no-install commitlint --config ../commitlint.config.mjs $(if $(MSG),--edit $(MSG),--from $(FROM) --to $(TO))

precommit: deps lint fmt-check analyze typecheck ## Schnelle Checks vor jedem Commit (Git-Hook pre-commit)

# Lighthouse-Läufe je Seite in make check; die CI nimmt die drei aus frontend/lighthouserc.json
LH_RUNS ?= 1

check-browser: ## Vite-Build einmal, darauf Playwright (Desktop und Telefon, dann die Schilder allein), die Zeitprüfung des Starts und das Lighthouse-Budget (in make check; einzeln: make e2e, make lighthouse)
	$(NODE) npm run build:e2e
	$(NODE) npx playwright test --project=desktop --project=mobile
	$(NODE) npx playwright test --project=signs
	$(NODE) npm run e2e:start
	$(NODE) npx lhci autorun --collect.numberOfRuns=$(LH_RUNS)

# Jede Stufe läuft nur, wenn sie diesen Stand noch nicht bestanden hat (bin/check-stage, Stempel in var/check-stamps):
# Ein Commit nur an der Doku prüft nichts noch einmal, einer nur am Backend kein Playwright.
# Eine Stufe nennt alles, was ihre Tests lesen, auch über die Grenzen hinweg: PHPUnit liest frontend/e2e/fixtures und
# public, Vitest und pytest lesen public/city. FORCE=1 prüft alles; die CI kennt keine Stempel und prüft immer alles.
IN_ALL      = Makefile bin/check-stage
IN_BACKEND  = $(IN_ALL) compose.yaml docker/php bin/console bin/phpunit bin/coverage-check.php config src tests templates public frontend/e2e/fixtures composer.json composer.lock \
              symfony.lock phpunit.dist.xml mago.toml .env .env.dev .env.test
IN_FRONTEND = $(IN_ALL) docker/node frontend public templates
IN_CITY     = $(IN_ALL) scripts public/city frontend/src/engine/city-digest.json
IN_HOOKS    = $(IN_ALL) bin/check-stage-test .githooks .github/scripts .env.test
# Im Schlüssel steht nur, was die Stufe außer ihren Dateien bestimmt. Frontend, Stadtdaten und Browser fahren mit und
# ohne Docker dieselben Tests gegen denselben Build: Ihr Stempel aus der Sandbox gilt auch für den Push vom Mac.
# Das Backend prüft ohne MariaDB nur einen Ersatz (SQLite): Dieser Stempel gilt nie als der echte, der Lauf im Docker
# holt die Stufe vor dem Push nach.
KEY_BACKEND = db=$(if $(SQLITE_TEST),sqlite-ersatz,mariadb)
KEY_CITY    = raw=$(shell bin/check-stage --tree-key data/raw)
KEY_BROWSER = lighthouse=$(LH_RUNS)
STAGE       = CHECK_FORCE=$(FORCE) bin/check-stage
HOOKS_TEST  = bin/check-stage-test && bash .github/scripts/deploy-ftp-test.sh

# Reihenfolge für Menschen und Agenten: erst committen, dann make check, dann pushen. Der Hook pre-push fragt die
# Stempel für genau den gepushten Commit ab (CHECK_REV) und holt nur nach, was fehlt.
hooks-test: ## Tests für bin/check-stage, den Hook pre-push (bin/check-stage-test) und das Deploy-Skript (.github/scripts/deploy-ftp-test.sh)
	$(HOOKS_TEST)

check: deps ## Alles prüfen, was auch die CI prüft, je Stufe nur einmal je Stand (FORCE=1: alles; Git-Hook pre-push; commitlint prüft der Hook zusätzlich)
	@CHECK_KEY='' $(STAGE) hooks '$(IN_HOOKS)' $(MAKE) --no-print-directory hooks-test
	@CHECK_KEY='$(KEY_BACKEND)' $(STAGE) backend '$(IN_BACKEND)' $(MAKE) --no-print-directory lint fmt-check analyze migrations-check coverage
	@CHECK_KEY='' $(STAGE) frontend '$(IN_FRONTEND)' $(MAKE) --no-print-directory typecheck npm-coverage
	@CHECK_KEY='$(KEY_CITY)' $(STAGE) city '$(IN_CITY)' $(MAKE) --no-print-directory city-test
	@CHECK_KEY='$(KEY_BROWSER)' $(STAGE) browser '$(IN_FRONTEND)' $(MAKE) --no-print-directory check-browser

cron: ## Cron-Simulation (live alle 5 Minuten, daily alle 24 Stunden) mitstarten
	$(DC) --profile cron up -d cron

hooks: ## Git-Hooks aktivieren: commit-msg (commitlint), pre-commit (schnelle Checks), pre-push (make check)
	git config core.hooksPath .githooks
