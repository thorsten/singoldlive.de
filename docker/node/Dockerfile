FROM node:26-alpine

# node_modules liegt im Container in einem eigenen Volume (siehe compose.yaml).
# Das Verzeichnis gehört hier schon der Host-UID; Docker übernimmt den Eigentümer
# beim ersten Anlegen des Volumes, damit npm als normaler Benutzer schreiben darf.
# Die Host-UID (z. B. 501 auf macOS) hat im Image keinen Benutzer und damit kein Home:
# ohne eigenes HOME legt npm seinen Cache unter /.npm an und scheitert an den Rechten.
# git: commitlint prüft im pre-push-Hook ganze Commit-Bereiche (--from/--to)
# chromium: Playwright (make e2e) und Lighthouse (make lighthouse). Playwright lädt für Alpine (musl) keinen eigenen
# Browser; beide nehmen deshalb den des Systems über CHROME_PATH
RUN apk add --no-cache git chromium
ENV CHROME_PATH=/usr/bin/chromium \
    PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1

ARG UID=1000
ARG GID=1000
ENV HOME=/home/app
RUN mkdir -p /app/frontend/node_modules /home/app/.npm \
 && chown -R ${UID}:${GID} /app /home/app
