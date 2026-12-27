#!/usr/bin/env bash
# FTP-Deploy auf all-inkl mit lftp (docs/DEPLOYMENT.md). Aufruf aus .github/workflows/deploy.yml im gebauten Checkout.
#
# Was sich selten ändert, geht nur hoch, wenn es sich geändert hat. Der Server merkt sich dazu in .deploy-state (im
# Projektordner, oberhalb von public/) je eine Prüfsumme:
#   vendor  composer.lock und die Liste aller Dateien in vendor/ mit Größe (ohne vendor/composer)
#   city    Inhalt aller Dateien in public/city (darin manifest.json mit der dataVersion)
# Stimmt die Prüfsumme, entfällt der Vergleich von 14 714 Dateien in vendor/ (Stand 27.12.2026) und
# der Upload der Stadt. Im Zweifel geht alles hoch: ohne .deploy-state, bei anderer Prüfsumme, mit DEPLOY_FULL=1.
# Bevor ein Teil hochgeht, verliert der Server dessen Prüfsumme; sie kommt erst zurück, wenn alles oben ist. Bricht der
# Lauf ab, vergleicht der nächste wieder jede Datei mit dem Server und setzt fort (Größe, wie bisher).
#
# Bleibt wie bisher (Lehren vom 24.12.2026, docs/DECISIONS.md): vendor/composer und die Autoloader immer ganz,
# Manifest und Entrypoints des Builds immer ganz, .env.prod zuletzt, drei Versuche.
#
#   FTP_SERVER, FTP_USERNAME, LFTP_PASSWORD   Zugang (Secrets des Environments production)
#   FTP_SERVER_DIR                            Projektordner auf dem Server (Standard: .)
#   DEPLOY_FULL=1                             alles hochladen, Prüfsummen nicht beachten
#   LFTP                                      Programm (Standard: lftp; der Test setzt einen Nachbau ein)
#   LFTP_SETTINGS                             zusätzliche Zeilen vor „open“ (nur für den Test)
set -euo pipefail

: "${FTP_SERVER:?Secret FTP_SERVER fehlt im Environment production}"
: "${FTP_USERNAME:?Secret FTP_USERNAME fehlt im Environment production}"
: "${LFTP_PASSWORD:?Secret FTP_PASSWORD fehlt im Environment production}"
dir=${FTP_SERVER_DIR:-.}
lftp=${LFTP:-lftp}
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

connect() {
  cat <<SCRIPT
set ftp:ssl-force true
set ftp:ssl-protect-data true
set ssl:verify-certificate yes
set net:timeout 30
set net:max-retries 4
set net:reconnect-interval-base 10
set net:reconnect-interval-max 60
${LFTP_SETTINGS:-}
open --env-password -u "${FTP_USERNAME}" "${FTP_SERVER}"
cd "${dir}"
# Scheitert ein Befehl, endet lftp dort mit Fehler: Nach einem unvollständigen mirror kommen weder die Prüfsumme
# noch .env.prod auf den Server, der nächste Versuch setzt fort
set cmd:fail-exit true
SCRIPT
}

# Prüfsummen des gebauten Stands. vendor: composer.lock und die Liste der Dateien mit Größe (ohne vendor/composer, das
# immer ganz hochgeht). public/city: Inhalt jeder Datei. Mit python3 statt find -printf und sha256sum, damit der Test
# (deploy-ftp-test.sh) auch auf dem Mac läuft
sums=$(python3 - <<'PY'
import hashlib, os

def files(root, skip=None):
    for base, dirs, names in os.walk(root):
        dirs[:] = sorted(d for d in dirs if os.path.join(base, d) != skip)
        for name in sorted(names):
            yield os.path.join(base, name)

vendor = hashlib.sha256(open('composer.lock', 'rb').read())
for path in sorted(files('vendor', 'vendor/composer')):
    vendor.update(f'{path} {os.path.getsize(path)}\n'.encode())
city = hashlib.sha256()
for path in sorted(files('public/city')):
    city.update(f'{path} {hashlib.sha256(open(path, "rb").read()).hexdigest()}\n'.encode())
print(vendor.hexdigest(), city.hexdigest())
PY
)
vendor_sum=${sums%% *}
city_sum=${sums##* }

# Stand des Servers; fehlt die Datei oder scheitert der Abruf, gilt nichts als hochgeladen
{
  connect
  echo "get .deploy-state -o \"$tmp/remote\""
} > "$tmp/fetch.script"
"$lftp" -f "$tmp/fetch.script" > /dev/null 2>&1 || true
remote_vendor=$(sed -n 's/^vendor=//p' "$tmp/remote" 2>/dev/null || true)
remote_city=$(sed -n 's/^city=//p' "$tmp/remote" 2>/dev/null || true)

upload_vendor=1
upload_city=1
if [ -z "${DEPLOY_FULL:-}" ]; then
  if [ "$remote_vendor" = "$vendor_sum" ]; then upload_vendor=0; fi
  if [ "$remote_city" = "$city_sum" ]; then upload_city=0; fi
fi
if [ "$upload_vendor" = 1 ]; then
  echo "vendor/: geht hoch (Server: ${remote_vendor:-keine Prüfsumme}, Build: $vendor_sum)"
else
  echo "vendor/: unverändert seit dem letzten vollständigen Deploy, übersprungen (vendor/composer und die Autoloader gehen immer hoch)"
fi
if [ "$upload_city" = 1 ]; then
  echo "public/city: geht hoch (Server: ${remote_city:-keine Prüfsumme}, Build: $city_sum)"
else
  echo "public/city: unverändert seit dem letzten vollständigen Deploy, übersprungen"
fi

# Während des Uploads kennt der Server nur die Prüfsummen der Teile, die nicht angefasst werden
: > "$tmp/pending"
if [ "$upload_vendor" = 0 ]; then echo "vendor=$vendor_sum" >> "$tmp/pending"; fi
if [ "$upload_city" = 0 ]; then echo "city=$city_sum" >> "$tmp/pending"; fi
printf 'vendor=%s\ncity=%s\n' "$vendor_sum" "$city_sum" > "$tmp/done"

# Was nie auf den Server gehört
patterns=(
  '(^|/)\.git' '^\.github/' '^\.githooks/' '^\.claude/'
  '^\.env\.local$' '^\.env\..*\.local$' '^\.env\.dev$' '^\.env\.test$'
  '^var/' '^tests/' '^frontend/' '^docs/' '^starter/' '^data/' '^vorlage/' '^scripts/'
  '^PROMPT\.md$' '^README\.md$' '^CLAUDE\.md$' '^docker/' '^compose\.yaml$' '^Makefile$'
  '^mago\.toml$' '^phpunit\.dist\.xml$' '^commitlint\.config\.mjs$' '(^|/)node_modules/'
  '^vendor/' '^public/build/' '^lftp\.script$' '^\.env\.prod$' '^\.deploy-state$'
  '^bin/check-stage'
)
if [ "$upload_city" = 0 ]; then
  patterns+=('^public/city/')
fi
# In lftp ist | eine Pipe: jedes Muster in einfache Anführungszeichen
exclude=$(printf " -x '%s'" "${patterns[@]}")

# Zeit je Abschnitt ins Protokoll: „!“ führt in lftp einen Befehl des Runners aus
mark() {
  echo "!echo \"\$(date '+%H:%M:%S') $1\""
}

{
  connect
  mark "Start"
  echo "put \"$tmp/pending\" -o .deploy-state"
  if [ "$upload_vendor" = 1 ]; then
    # Viele Dateien, die sich selten ändern: nach Größe vergleichen, damit ein neuer Versuch fortsetzt
    echo "mirror -R --ignore-time --no-perms --parallel=3 vendor vendor"
    mark "vendor/ fertig"
  fi
  # vendor/composer (Autoloader) geht immer ganz hoch
  echo "mirror -R --no-perms --parallel=3 vendor/composer vendor/composer"
  # vendor/autoload.php nennt die Autoloader-Klasse aus vendor/composer und bleibt gleich groß, wenn sich nur deren
  # Name ändert (neuer content-hash im composer.lock): immer hoch, sonst Fatal Error bei jedem Aufruf
  echo "put -O vendor vendor/autoload.php"
  echo "put -O vendor vendor/autoload_runtime.php"
  mark "Autoloader fertig"
  # Build-Dateien tragen einen Hash im Namen: nach Größe vergleichen
  echo "mirror -R --ignore-time --no-perms --parallel=3 public/build public/build"
  # Manifest und Entrypoints tragen keinen Hash im Namen und bleiben gleich groß, wenn sich nur Hashes ändern:
  # immer ganz hoch, sonst lädt die Seite weiter die alten Dateien
  echo "mirror -R --no-perms --parallel=3 public/build/.vite public/build/.vite"
  mark "public/build fertig"
  # Der Rest, gut hundert Dateien (mit neuer Stadt 316 mehr): immer ganz, damit jede Änderung sicher ankommt
  echo "mirror -R --no-perms --parallel=3${exclude} . ."
  mark "Rest fertig"
  echo "put \"$tmp/done\" -o .deploy-state"
  # Zuletzt .env.prod mit der neuen APP_BUILD_ID: Erst dann baut Symfony den Cache des neuen Builds
  # (var/cache/prod-<id>). Käme sie früher, könnte eine Anfrage während des Uploads diesen Cache aus halb
  # hochgeladenem src/ bauen, und er bliebe für den ganzen Build (24.12.2026: Route /api/meta fehlte)
  echo "put .env.prod"
  mark "Ende"
} > "$tmp/upload.script"

for attempt in 1 2 3; do
  echo "Versuch ${attempt}"
  if "$lftp" -f "$tmp/upload.script"; then
    exit 0
  fi
  sleep "${DEPLOY_RETRY_SLEEP:-30}"
done
echo "::error::FTP-Upload nach drei Versuchen nicht vollständig; erneut starten setzt fort"
exit 1
