#!/usr/bin/env bash
# Meldet einen fehlgeschlagenen Rauchtest als Issue: GitHub schickt dem Betreiber dafür eine Mail mit den fehlerhaften
# Adressen im Text, zusätzlich zur Mail über den fehlgeschlagenen Workflow. Braucht nur das Token des Laufs
# (GH_TOKEN mit issues: write), keine eigenen Zugangsdaten. Ist schon ein Issue offen, kommt ein Kommentar dazu,
# damit wiederholte Deploys nicht jedes Mal ein neues anlegen.
# Aufruf: smoke-alert.sh <Datei mit der Ausgabe des Rauchtests> <Adresse des Laufs>
set -euo pipefail

log="${1:?Aufruf: smoke-alert.sh <Ausgabe> <Adresse des Laufs>}"
run="${2:?Aufruf: smoke-alert.sh <Ausgabe> <Adresse des Laufs>}"
title="Rauchtest nach dem Deploy fehlgeschlagen"
body="$(mktemp)"
trap 'rm -f "${body}"' EXIT
{
  echo "Der Rauchtest nach dem Deploy hat Fehler gefunden. Lauf: ${run}"
  echo
  echo '```'
  # Nur die Befunde, ohne die Kennung für die Anzeige in GitHub
  grep -E '^::(error|warning)::' "${log}" | sed -E 's/^::(error|warning):://' || echo "(keine Ausgabe des Rauchtests)"
  echo '```'
} > "${body}"

open="$(gh issue list --state open --search "\"${title}\" in:title" --json number --jq '.[0].number // empty')"
if [ -n "${open}" ]; then
  gh issue comment "${open}" --body-file "${body}"
else
  gh issue create --title "${title}" --body-file "${body}"
fi
