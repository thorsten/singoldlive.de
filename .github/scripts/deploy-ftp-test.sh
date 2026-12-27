#!/usr/bin/env bash
# Test für .github/scripts/deploy-ftp.sh mit einem Nachbau von lftp (fake-lftp.py): Was geht wann hoch, was bleibt
# nach einem Abbruch, und .env.prod kommt immer zuletzt. Läuft in make check (Stufe hooks) und in der CI.
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
failures=0
count=0

ok() {
  count=$((count + 1))
  echo "  ✓ $1"
}

fail() {
  count=$((count + 1))
  failures=$((failures + 1))
  echo "  ✖ $1"
  sed 's/^/      /' "$FAKE_FTP_LOG"
}

sent() {
  grep -q -- "$1" "$FAKE_FTP_LOG"
}

expect_sent() {
  if sent "$2"; then ok "$1"; else fail "$1: „$2“ nicht hochgeladen"; fi
}

expect_not_sent() {
  if sent "$2"; then fail "$1: „$2“ hochgeladen"; else ok "$1"; fi
}

expect_last() {
  if [ "$(tail -n1 "$FAKE_FTP_LOG")" = "$2" ]; then ok "$1"; else fail "$1: zuletzt kam „$(tail -n1 "$FAKE_FTP_LOG")“"; fi
}

# Gebauter Stand, wie ihn der Workflow vor dem Upload hat
build=$work/build
mkdir -p "$build"/{vendor/acme/lib,vendor/composer,public/build/assets,public/build/.vite,public/city/osm,src,tests,docs,bin,var}
cd "$build"
echo '{"content-hash": "a"}' > composer.lock
echo '<?php // lib' > vendor/acme/lib/Lib.php
echo '<?php // real' > vendor/composer/autoload_real.php
echo '<?php // autoload' > vendor/autoload.php
echo '<?php // runtime' > vendor/autoload_runtime.php
echo 'js' > public/build/assets/main-abc123.js
echo '{}' > public/build/.vite/manifest.json
echo '{"dataVersion": "1"}' > public/city/manifest.json
echo 'tile' > public/city/osm/x0z0.bin
echo '<?php' > public/index.php
echo '<?php' > src/Kernel.php
echo 'test' > tests/SomeTest.php
echo 'doc' > docs/PLAN.md
echo 'console' > bin/console
echo 'cache' > var/cache
echo 'APP_ENV=prod' > .env
echo 'APP_BUILD_ID=abc' > .env.prod

export LFTP="$here/fake-lftp.py" FAKE_FTP_ROOT="$work/server" FAKE_FTP_LOG="$work/log"
export FTP_SERVER=ftp.example.invalid FTP_USERNAME=user LFTP_PASSWORD=secret FTP_SERVER_DIR=. DEPLOY_RETRY_SLEEP=0
mkdir -p "$FAKE_FTP_ROOT"

deploy() {
  : > "$FAKE_FTP_LOG"
  "$here/deploy-ftp.sh" > "$work/out" 2>&1
}

echo "deploy-ftp.sh"

echo "1. Erster Deploy auf einen leeren Server"
deploy
expect_sent "vendor/ geht hoch" '^vendor/acme/lib/Lib.php$'
expect_sent "Autoloader geht hoch" '^vendor/composer/autoload_real.php$'
expect_sent "Build geht hoch" '^public/build/assets/main-abc123.js$'
expect_sent "Stadt geht hoch" '^public/city/osm/x0z0.bin$'
expect_sent "Code geht hoch" '^src/Kernel.php$'
expect_not_sent "Tests bleiben unten" '^tests/'
expect_not_sent "var/ bleibt unten" '^var/'
expect_last ".env.prod zuletzt" '.env.prod'
if [ "$(grep -c '^vendor=\|^city=' "$FAKE_FTP_ROOT/.deploy-state")" = 2 ]; then ok "Server merkt sich beide Prüfsummen"; else fail "Prüfsummen fehlen"; fi

echo "2. Zweiter Deploy, nur Code geändert"
echo '<?php // new' > src/Kernel.php
echo 'APP_BUILD_ID=def' > .env.prod
deploy
expect_not_sent "vendor/ übersprungen" '^vendor/acme/'
expect_sent "vendor/composer trotzdem ganz" '^vendor/composer/autoload_real.php$'
expect_sent "vendor/autoload.php trotzdem" '^vendor/autoload.php$'
expect_sent "vendor/autoload_runtime.php trotzdem" '^vendor/autoload_runtime.php$'
expect_not_sent "Stadt übersprungen" '^public/city/'
expect_sent "Manifest des Builds trotzdem ganz" '^public/build/.vite/manifest.json$'
expect_not_sent "Build-Datei mit Hash im Namen und gleicher Größe bleibt" '^public/build/assets/'
expect_sent "Code geht hoch" '^src/Kernel.php$'
expect_last ".env.prod zuletzt" '.env.prod'
if grep -q '<?php // new' "$FAKE_FTP_ROOT/src/Kernel.php"; then ok "neuer Code ist oben"; else fail "alter Code oben"; fi

echo "3. Neues composer.lock"
echo '{"content-hash": "b"}' > composer.lock
echo '<?php // other' > vendor/acme/lib/Other.php
deploy
expect_sent "vendor/ geht hoch" '^vendor/acme/lib/Other.php$'
expect_not_sent "Stadt übersprungen" '^public/city/'
expect_last ".env.prod zuletzt" '.env.prod'

echo "4. Neue Stadt"
echo '{"dataVersion": "2"}' > public/city/manifest.json
deploy
expect_sent "Stadt geht hoch" '^public/city/manifest.json$'
expect_not_sent "vendor/ übersprungen" '^vendor/acme/'

echo "5. Abbruch mitten in vendor/, danach zurück zum alten Stand"
echo '{"content-hash": "c"}' > composer.lock
echo '<?php // third' > vendor/acme/lib/Third.php
: > "$FAKE_FTP_LOG"
if FAKE_FTP_FAIL='mirror -R --ignore-time --no-perms --parallel=3 vendor vendor' "$here/deploy-ftp.sh" > "$work/out" 2>&1; then
  fail "Lauf endet trotz Abbruch grün"
else
  ok "Lauf endet rot"
fi
expect_not_sent ".env.prod kommt nach einem Abbruch nicht" '^.env.prod$'
if grep -q '^vendor=' "$FAKE_FTP_ROOT/.deploy-state"; then fail "Server kennt noch eine Prüfsumme für vendor/"; else ok "Server kennt für vendor/ keine Prüfsumme mehr"; fi
if grep -q '^city=' "$FAKE_FTP_ROOT/.deploy-state"; then ok "Prüfsumme der Stadt bleibt"; else fail "Prüfsumme der Stadt verloren"; fi
echo '{"content-hash": "b"}' > composer.lock
rm vendor/acme/lib/Third.php
deploy
if grep -q 'vendor/: geht hoch' "$work/out"; then ok "alter Stand: vendor/ wird wieder verglichen, nicht übersprungen"; else fail "vendor/ nach Abbruch übersprungen"; fi
expect_last ".env.prod zuletzt" '.env.prod'

echo "6. Abbruch im Rest: vendor/ bleibt bekannt, .env.prod kommt nicht"
echo '<?php // newer' > src/Kernel.php
: > "$FAKE_FTP_LOG"
if FAKE_FTP_FAIL="mirror -R --no-perms --parallel=3 -x" "$here/deploy-ftp.sh" > "$work/out" 2>&1; then
  fail "Lauf endet trotz Abbruch grün"
else
  ok "Lauf endet rot"
fi
expect_not_sent ".env.prod kommt nicht" '^.env.prod$'
if grep -q '^vendor=' "$FAKE_FTP_ROOT/.deploy-state"; then ok "Prüfsumme für vendor/ bleibt"; else fail "Prüfsumme für vendor/ verloren"; fi
if grep -q 'Versuch 3' "$work/out"; then ok "drei Versuche"; else fail "keine drei Versuche"; fi
deploy
expect_not_sent "nächster Lauf überspringt vendor/" '^vendor/acme/'
expect_sent "nächster Lauf bringt den Code" '^src/Kernel.php$'
expect_last ".env.prod zuletzt" '.env.prod'

echo "7. DEPLOY_FULL=1"
: > "$FAKE_FTP_LOG"
rm "$FAKE_FTP_ROOT/vendor/acme/lib/Lib.php"
DEPLOY_FULL=1 "$here/deploy-ftp.sh" > "$work/out" 2>&1
expect_sent "vendor/ wird verglichen, Fehlendes geht hoch" '^vendor/acme/lib/Lib.php$'
expect_sent "Stadt geht hoch" '^public/city/manifest.json$'

echo "8. Ohne Zugangsdaten"
if FTP_SERVER='' "$here/deploy-ftp.sh" > "$work/out" 2>&1; then fail "läuft ohne FTP_SERVER"; else ok "bricht ohne FTP_SERVER ab"; fi
if grep -q 'secret' "$work/out" "$work"/*.script 2>/dev/null; then fail "Passwort steht in der Ausgabe"; else ok "Passwort steht in keiner Ausgabe"; fi

echo
if [ "$failures" -gt 0 ]; then
  echo "✖ $failures von $count Prüfungen fehlgeschlagen"
  exit 1
fi
echo "✓ $count Prüfungen bestanden"
