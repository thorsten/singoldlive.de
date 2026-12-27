# Deployment auf all-inkl

Gebaut und deployt wird ausschließlich in GitHub Actions (`.github/workflows/deploy.yml`), nie vom eigenen Rechner.
Der Workflow startet nach grüner CI auf `main` oder manuell. Aufbau wie bei Singoldtakt.

## Einmalig einrichten

1. **Document Root** der Domain `singoldlive.de` im KAS auf das Unterverzeichnis `public/` stellen.
2. **PHP-Version** im KAS auf 8.5 stellen.
3. **MariaDB-Datenbank** im KAS anlegen.
4. **`.env.local`** per FTP ins Projektverzeichnis legen (wird vom Deploy nie überschrieben):

   ```dotenv
   APP_ENV=prod
   APP_SECRET=<32 zufällige Hex-Zeichen>
   DATABASE_URL="mysql://<user>:<passwort>@localhost:3306/<db>?serverVersion=<Version aus dem KAS>&charset=utf8mb4"
   CRON_TOKEN=<openssl rand -hex 32>
   IMPORT_TOKEN=<openssl rand -hex 32, anderer Wert>
   ```

   Ohne `CRON_TOKEN`/`IMPORT_TOKEN` in `.env.local` lehnen die internen Endpoints jede Anfrage ab
   (die Defaults in `.env` sind leer, die lokalen Dev-Tokens stehen nur in `.env.dev`).
   Für Singoldtakt, Singoldstrom und Open-Meteo braucht es keine Zugangsdaten.
5. **GitHub Secrets** (Environment `production`): `FTP_SERVER`, `FTP_USERNAME`, `FTP_PASSWORD`, `IMPORT_TOKEN`
   (gleicher Wert wie in `.env.local`). Optional als Variablen: `APP_URL`, `FTP_SERVER_DIR`.
6. **Cronjobs** im KAS (Ziel: `live` alle 5 Minuten, `daily` einmal nachts):
   `https://singoldlive.de/api/internal/cron/live?token=<CRON_TOKEN>` (Züge, Solar, Ladesäulen, Wetter; jede Quelle
   nur, wenn ihr Abrufabstand nach Plan 5.1 erreicht ist) und
   `https://singoldlive.de/api/internal/cron/daily?token=<CRON_TOKEN>` (Anlagen holen, alte Daten aufräumen).
   Lokal dasselbe mit `make collect` und `make daily`.
7. **Watchdog:** Sobald die Cronjobs laufen, in GitHub die Repository-Variable `WATCHDOG` auf `on` setzen. Dann prüft
   `.github/workflows/watchdog.yml` alle 30 Minuten `/api/status` und schlägt fehl, wenn eine Pflichtquelle veraltet ist.
8. **Stadtdaten:** Der Workflow `.github/workflows/build-city.yml` wird von Hand gestartet. Er liest die Rohdaten vom
   Branch `daten-lod2` und den OSM-Auszug, baut `public/city/` samt Standbild für Browser ohne WebGL
   (`public/city/still.webp`) und öffnet einen Pull Request. Die Kacheln gehen mit dem
   nächsten Deploy auf den Server.

9. **„Fehler gefunden?“** (Meldungen als E-Mail, siehe unten). Ohne diese Werte bietet das Formular nur
   „E-Mail schreiben“ an die Adresse aus dem Impressum an.

## „Fehler gefunden?“ einrichten

Meldungen aus dem Formular gehen als reiner Text an `ADMIN_EMAIL`. Gespeichert wird auf dem Server nichts; die
Zähler gegen Missbrauch liegen höchstens 24 Stunden in `var/cache` (nur ein HMAC, nie die IP-Adresse).

1. **Postfach anlegen:** Im KAS unter „E-Mail“ ein Postfach für den Absender anlegen, zum Beispiel
   `noreply@singoldlive.de`, mit eigenem Passwort. Es verschickt nur; Antworten gehen über `Reply-To` direkt an die
   Person, die gemeldet hat (nur wenn sie eine Adresse eingetragen hat).
2. **Drei Zeilen in `.env.local`** per FTP ergänzen (Platzhalter ersetzen; Host und Port stehen im KAS beim Postfach,
   Sonderzeichen im Passwort URL-kodieren, etwa `@` als `%40`):

   ```dotenv
   MAILER_DSN=smtp://<postfach>:<passwort>@<smtp-host>:587
   MAILER_FROM=<postfach>
   ADMIN_EMAIL=<eigene Adresse, an die Meldungen gehen>
   ```

   Symfony liest `.env.local` bei jeder Anfrage; ein neuer Deploy ist dafür nicht nötig.
3. **Prüfen:** `https://singoldlive.de/api/meta` muss `"report":{"available":true,…}` zeigen.
4. **Probemeldung:** Auf der Seite im Menü „Fehler gefunden?“ öffnen, etwas Text eintragen (mindestens 10 Zeichen),
   eine eigene E-Mail-Adresse eintragen, ein paar Sekunden warten und senden. Erwartet: „Danke, ist angekommen.“ und eine
   Mail mit dem Betreff `[SingoldLive] Fehler: …`, Absender `MAILER_FROM`, Antworten an die eingetragene Adresse, ggf.
   `bild.jpg` im Anhang. Je Absender gehen 3 Meldungen in der Stunde und 10 am Tag durch, insgesamt 100 am Tag.
   Kommt „ließ sich gerade nicht verschicken“: Host, Port und Zugangsdaten im DSN prüfen; im Log steht nur
   `Report: mail failed`, ohne Inhalt.

**Grenzen von PHP:** Bilder dürfen höchstens 5 MB und 20 Megapixel groß sein. Der Browser verkleinert jedes Bild vorher
auf 2 000 px längste Kante als JPEG (meist deutlich unter 1 MB). Damit das auch ohne diese Verkleinerung ankommt,
müssen `upload_max_filesize` und `post_max_size` bei all-inkl mindestens 6 MB erlauben; die tatsächlichen Werte im KAS
(PHP-Einstellungen) oder mit `phpinfo()` nachsehen, sie sind hier noch nicht geprüft. Die Vorgabe von PHP ist 2 MB und
8 MB. Ist die Anfrage größer als `post_max_size`, verwirft PHP sie ganz; der Server antwortet dann 413 „Das Bild ist zu
groß“. GD ist bei all-inkl laut Betreiber aktiv; ob WebP dabei ist, zeigt `gd_info()` (fehlt es, scheitert ein unverkleinert hochgeladenes WebP mit 500; der Browser schickt sonst immer JPEG).

## Ablauf eines Deploys

1. Paket: `composer install --no-dev`, Vite-Build und der Prod-Cache zur Probe (`.github/actions/package`). Die CI baut
   es bei jedem Push auf `main` schon neben den Tests (Job „Deploy package“) und legt es als Artefakt `deploy-package`
   ab; der Deploy lädt es nach grüner CI nur noch herunter. Fehlt es (manueller Start, Artefakt abgelaufen), baut der
   Deploy selbst. Danach `.env.prod` mit `APP_BUILD_ID` (Commit-Hash).
2. FTP-Upload mit `lftp mirror` über FTPS (`.github/scripts/deploy-ftp.sh`), drei Versuche je Lauf:
   - `vendor/` nur, wenn sich `composer.lock` oder die Liste der Dateien mit Größe geändert hat; dann nach Dateigröße
     verglichen (ein abgebrochener Lauf setzt beim nächsten fort). `vendor/composer`, `vendor/autoload.php` und
     `vendor/autoload_runtime.php` gehen bei jedem Deploy ganz hoch.
   - `public/city` nur, wenn sich der Inhalt einer Datei darin geändert hat (darin `manifest.json` mit der
     `dataVersion`).
   - `public/build/` nach Dateigröße, `public/build/.vite` (Manifest, Entrypoints) immer ganz, der übrige Code immer ganz.
   - `.env.prod` zuletzt.

   Der Server merkt sich die Prüfsummen von `vendor/` und `public/city` in `.deploy-state` im Projektordner (oberhalb
   von `public/`, von außen nicht abrufbar). Bevor ein Teil hochgeht, verliert der Server dessen Prüfsumme; sie kommt
   erst zurück, wenn alles oben ist. Im Zweifel geht alles hoch: ohne `.deploy-state`, bei anderer Prüfsumme, nach
   einem abgebrochenen Lauf oder beim manuellen Start mit „full“ (Actions → Deploy → Run workflow). Das Protokoll
   nennt, was übersprungen wurde, und die Uhrzeit nach jedem Abschnitt.
3. `POST /api/internal/migrate` mit Bearer-Token: führt Doctrine-Migrationen aus und löscht die
   Container-Caches älterer Builds. Jeder Build bekommt über `APP_BUILD_ID` ein eigenes Cache-Verzeichnis
   (`var/cache/prod-<id>`), weil sich ohne SSH kein Cache leeren lässt.
   `.env.prod` geht als letzte Datei hoch: Bis dahin bleibt der alte Cache in Gebrauch, und keine Anfrage während des
   Uploads baut den Cache des neuen Builds aus halb hochgeladenem Code. Fehlt nach einem Deploy trotzdem eine Route,
   hilft nur ein neuer Commit (neue ID); derselbe Deploy noch einmal findet denselben Cache.
4. Smoke-Test: Startseite, `/api/meta` und `/api/internal/migrate` ohne Token (muss 401 liefern).

## Fehlersuche

- **404 auf `/api/*` mit Apache-Fehlerseite:** `public/.htaccess` fehlt auf dem Server, der Rewrite auf
  `index.php` greift nicht.
- **Leere 500 ohne `var/log/`:** Die App stirbt vor dem Symfony-Boot. Typisch: `.env` fehlt auf dem Server,
  `APP_SECRET` in `.env.local` leer oder falsche PHP-Version.
- **Upload bricht ab (`Timeout when trying to open data connection`, `ECONNRESET`):** Bei all-inkl kommt das bei vielen
  Dateien vor. Den Workflow neu starten: lftp vergleicht mit dem Server und lädt nur, was fehlt. Der erste Deploy
  (rund 5.700 Dateien, fast alle in `vendor/`) kann mehrere Läufe brauchen.
- **Eine geänderte Datei in `vendor/` kommt nicht an:** `vendor/` wird nur nach Größe verglichen. Ändert ein Update
  eine Datei, ohne ihre Größe zu ändern, die Datei per FTP löschen und neu deployen.
- **Auf dem Server fehlt etwas in `vendor/` oder `public/city`, der Deploy überspringt den Teil aber:** Jemand hat
  per FTP gelöscht, die Prüfsumme in `.deploy-state` stimmt noch. Den Deploy von Hand mit „full“ starten oder
  `.deploy-state` auf dem Server löschen; dann vergleicht der nächste Lauf wieder jede Datei.
- **`Bearer ` ohne `***` im Log des Migrate-Schritts:** Secret `IMPORT_TOKEN` fehlt im Environment `production`.
