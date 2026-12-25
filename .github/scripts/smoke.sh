#!/usr/bin/env bash
# Rauchtest nach dem Deploy: fragt alle öffentlichen Adressen ab und endet mit Fehler, sobald eine nicht antwortet,
# wie sie soll. Der Workflow wird dann rot, und smoke-alert.sh meldet den Befund als Issue (Mail, docs/DECISIONS.md).
# Anlass: Am 24.12.2026 fehlte nach einem Deploy die Route /api/meta, und der alte Test (nur / und /api/meta nach dem
# Fix) hätte andere fehlende Routen nicht bemerkt.
#   Seiten: HTTP 200 und die Hülle der Anwendung (<div id="app">)
#   API:    HTTP 200 und gültiges JSON
#   /api/status: auch HTTP 503 mit gültigem JSON zählt. Dann ist eine Pflichtquelle veraltet (Sache des Watchdogs),
#                die Route selbst antwortet.
#   Token-Firewall: POST /api/internal/migrate ohne Token liefert 401 (sonst fehlen .htaccess oder .env).
# Jede Abfrage bricht nach 30 s ab und wird bei Netzfehlern zweimal wiederholt: Am 25.12.2026 hing ein einzelner
# Verbindungsaufbau zu all-inkl 300 s (curl-Standard), obwohl die Seite antwortete.
# Aufruf: smoke.sh https://singoldlive.de
set -uo pipefail

base="${1:?Aufruf: smoke.sh <Basisadresse>}"
base="${base%/}"
pages=(/ /methodik /status /impressum /datenschutz)
apis=(/api/live /api/events /api/meta /api/plants /api/radar /api/status)
body="$(mktemp)"
trap 'rm -f "${body}"' EXIT
failed=0
curl_opts=(-sS --connect-timeout 10 --max-time 30 --retry 2 --retry-delay 5 --retry-all-errors)

fail() {
  echo "::error::$1"
  failed=$((failed + 1))
}

for path in "${pages[@]}" "${apis[@]}"; do
  code=$(curl "${curl_opts[@]}" -o "${body}" -w '%{http_code}' "${base}${path}") || code="000"
  case "${path}" in
    /api/status)
      if [ "${code}" != "200" ] && [ "${code}" != "503" ]; then
        fail "${path} antwortet mit ${code} statt 200 oder 503"
      elif ! jq -e '.sources | type == "object"' "${body}" > /dev/null 2>&1; then
        fail "${path} antwortet mit ${code}, aber ohne die Liste der Quellen"
      elif [ "${code}" = "503" ]; then
        echo "::warning::${path} antwortet mit 503: mindestens eine Pflichtquelle ist veraltet"
      else
        echo "ok   ${code} ${path}"
      fi
      ;;
    /api/*)
      if [ "${code}" != "200" ]; then
        fail "${path} antwortet mit ${code} statt 200"
      elif ! jq -e . "${body}" > /dev/null 2>&1; then
        fail "${path} antwortet mit 200, aber nicht mit JSON"
      else
        echo "ok   ${code} ${path}"
      fi
      ;;
    *)
      if [ "${code}" != "200" ]; then
        fail "${path} antwortet mit ${code} statt 200"
      elif ! grep -q '<div id="app"' "${body}"; then
        fail "${path} antwortet mit 200, aber ohne die Hülle der Anwendung"
      else
        echo "ok   ${code} ${path}"
      fi
      ;;
  esac
done

code=$(curl "${curl_opts[@]}" -o /dev/null -w '%{http_code}' -X POST "${base}/api/internal/migrate") || code="000"
if [ "${code}" != "401" ]; then
  fail "/api/internal/migrate ohne Token liefert ${code} statt 401 (.htaccess oder .env fehlen?)"
else
  echo "ok   ${code} /api/internal/migrate ohne Token"
fi

total=$((${#pages[@]} + ${#apis[@]} + 1))
if [ "${failed}" -gt 0 ]; then
  echo "::error::Rauchtest: ${failed} von ${total} Adressen fehlerhaft"
  exit 1
fi
echo "Rauchtest: alle ${total} Adressen in Ordnung"
