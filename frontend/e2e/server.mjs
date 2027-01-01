// Testserver für Playwright und Lighthouse: liefert den Vite-Build (e2e/.build) aus, ohne PHP und ohne Datenbank.
// Die HTML-Hülle bildet templates/app.html.twig nach (Titel, Beschreibung, Schriften); wer dort etwas ändert, das Tests
// oder Lighthouse betrifft, zieht es hier nach. Die API-Antworten sind Antworten des eigenen Backends aus e2e/fixtures (README dort).
// Start: node e2e/server.mjs   (Port über E2E_PORT, Standard 4173)
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { gzipSync } from 'node:zlib';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
// Eigenes Verzeichnis über E2E_BUILD, damit zwei Läufe im selben Checkout sich nicht stören (Docker und Agent)
const buildDir = process.env.E2E_BUILD ?? join(here, '.build');
const publicDir = join(here, '..', '..', 'public');
const port = Number(process.env.E2E_PORT ?? 4173);
// E2E_LIVE=off liefert die Seite ohne Live-Daten, also ohne das Wetter aus den Fixtures und mit dem Himmel nach der
// Uhr (scripts/terrain-measure.mjs). Ohne die Variable bleibt alles wie bisher.
const withoutLive = process.env.E2E_LIVE === 'off';

/** Feste API-Antworten je Pfad mit Abfrage, aus e2e/fixtures (README dort). */
const API = {
  '/api/live': 'live.json',
  '/api/events': 'events.json',
  '/api/status': 'status.json',
  '/api/plants': 'plants.json',
  '/api/meta': 'meta.json',
  // Ohne Radar, wie vor dem ersten Abruf; die Front von Westen (radar-front.json) setzt e2e/radar.spec.ts selbst ein
  '/api/radar': 'radar-none.json',
};
const fixturesDir = join(here, 'fixtures');

const TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.txt': 'text/plain; charset=utf-8',
  '.dat': 'application/octet-stream',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
};

const manifestFile = join(buildDir, '.vite', 'manifest.json');
if (!existsSync(manifestFile)) {
  console.error('Kein Build unter e2e/.build. Zuerst: npm run build:e2e');
  process.exit(1);
}
const manifest = JSON.parse(readFileSync(manifestFile, 'utf8'));
const entry = manifest['src/main.tsx'];

/** Wie vite_entry_link_tags und vite_entry_script_tags: Styles, das Modul und modulepreload für seine Importe */
function assetTags() {
  const styles = (entry.css ?? []).map((file) => `<link rel="stylesheet" href="/build/${file}">`);
  const preloads = (entry.imports ?? []).map((key) => `<link rel="modulepreload" href="/build/${manifest[key].file}">`);
  return [...styles, `<script type="module" src="/build/${entry.file}"></script>`, ...preloads].join('\n    ');
}

/** Wie App\\Frontend\\FontPreloads: die Textschriften aus dem Manifest */
const FONTS = ['nunito-sans-latin-400-normal', 'nunito-sans-latin-700-normal', 'prompt-latin-700-normal'].flatMap((font) =>
  Object.entries(manifest)
    .filter(([source]) => source.endsWith(`/${font}.woff2`))
    .map(([, value]) => `/build/${value.file}`),
);

const escape = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Wie templates/_live_hero.html.twig: Kopf, Überschrift und vier Werte im ersten HTML der Startseite */
function liveHero(live) {
  const clock = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }).format(new Date());
  const values = live.values
    .map(
      (value) =>
        `<div class="relative min-w-0 flex-auto border-t-4 px-2 pb-2 pt-1.5 sm:px-4 sm:pb-3 sm:pt-2.5 border-transparent"><dt class="truncate text-xs text-panel-soft sm:text-sm">${escape(value.label)}</dt>` +
        `<dd class="truncate font-display text-[15px] font-semibold leading-snug tabular-nums sm:text-[21px] ${value.stale ? 'text-panel-soft' : ''}">${escape(value.value)}</dd>` +
        `<dd class="hidden truncate text-xs text-panel-soft sm:block">${escape(value.detail)}</dd></div>`,
    )
    .join('');
  // data-first-html gibt es nur hier: Daran erkennen die Tests, dass React das erste HTML ersetzt hat (e2e/support.ts)
  return `<div data-first-html class="flex min-h-screen flex-col"><a href="#inhalt" class="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-white focus:px-4 focus:py-2 focus:text-hero">Zum Inhalt springen</a><main id="inhalt" class="flex-1">` +
    `<div data-pure="false" class="city-veil group relative h-[100svh] min-h-[560px] overflow-hidden bg-panel text-panel-ink">` +
    `<div class="max-sm:contents sm:absolute sm:left-4 sm:top-4 sm:z-10 sm:flex sm:w-[376px] sm:flex-col sm:gap-2"><div class="contents"><section aria-labelledby="schlagzeile" class="z-10 rounded-[14px] bg-panel text-panel-ink group-data-[pure=true]:hidden max-sm:absolute max-sm:inset-x-2 max-sm:top-2 max-sm:py-1 max-sm:pl-1 max-sm:pr-1 sm:px-4 sm:pb-3.5 sm:pt-3"><div class="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-1 sm:gap-x-2.5"><button type="button" aria-label="SingoldLive: ganze Stadt zeigen" class="col-start-1 row-start-1 grid size-11 place-items-center sm:-ml-2"><svg aria-hidden="true" width="28" height="28" viewBox="0 0 26 26"><circle cx="13" cy="8" r="5" fill="#E5484D"></circle><path d="M2 18q5.5-4 11 0t11 0M2 24q5.5-4 11 0t11 0" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"></path></svg></button><button type="button" aria-expanded="false" aria-label="Gerade passiert zeigen" title="Gerade passiert zeigen" class="col-start-2 row-start-1 -mx-1 self-stretch rounded-lg hover:bg-panel-raise sm:col-span-3 sm:col-start-1 sm:row-start-2 sm:mb-1 sm:mt-3"></button><h1 id="schlagzeile" aria-live="polite" class="pointer-events-none relative col-start-2 row-start-1 text-balance font-display font-semibold max-sm:line-clamp-2 max-sm:text-[15px] max-sm:leading-[1.3] sm:col-span-3 sm:col-start-1 sm:row-start-2 sm:mb-1 sm:mt-3 sm:text-2xl sm:leading-tight">${live.headline.short !== undefined && live.headline.short !== live.headline.text ? `<span class="max-sm:hidden">${escape(live.headline.text)}</span><span class="sm:hidden">${escape(live.headline.short)}</span>` : escape(live.headline.text)}</h1><span class="col-start-3 row-start-1 flex items-center"><button type="button" aria-pressed="false" class="inline-flex items-center justify-center rounded-full font-bold aria-pressed:bg-lime aria-pressed:text-panel max-sm:size-11 max-sm:flex-col max-sm:gap-px max-sm:text-[10px] max-sm:leading-none sm:mr-2.5 sm:min-h-11 sm:border sm:border-panel-line sm:px-3.5 sm:text-[15px] sm:aria-pressed:border-lime"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" class="sm:hidden"><path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11Z"></path><circle cx="12" cy="10" r="2.3"></circle></svg>Orte</button><button type="button" aria-expanded="false" aria-controls="adresse" aria-label="Suche öffnen" class="grid size-11 place-items-center rounded-full sm:hidden"><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="6.5"></circle><path d="m15.5 15.5 5 5"></path></svg></button><span class="font-display text-lg font-semibold tabular-nums max-sm:hidden">${clock}</span><div class="contents sm:hidden"><button type="button" aria-expanded="false" aria-label="Menü öffnen" class="grid size-11 place-items-center rounded-full -mr-0.5"><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M4 6.5h16M4 12h16M4 17.5h16"></path></svg></button></div></span><input id="adresse" type="search" autocomplete="off" aria-label="Adresse oder Ort suchen" placeholder="Adresse oder Ort" value="" class="h-11 min-w-0 rounded-full border border-panel-line bg-panel-field px-4 text-panel-ink placeholder:text-panel-soft max-sm:col-span-3 max-sm:row-start-2 max-sm:mx-2 max-sm:mb-2 max-sm:mt-1 sm:col-start-2 sm:row-start-1 max-sm:hidden"></div></section></div></div>` +
    `<dl class="absolute bottom-14 left-2.5 right-2.5 z-10 flex overflow-hidden rounded-[14px] bg-panel text-panel-ink group-data-[pure=true]:hidden sm:bottom-[34px] sm:left-1/2 sm:right-auto sm:grid sm:w-[min(940px,calc(100vw-2rem))] sm:-translate-x-1/2 sm:grid-cols-4">${values}</dl>` +
    `<p class="absolute bottom-1 left-1/2 z-10 w-max max-w-[calc(100vw-1rem)] -translate-x-1/2 rounded-xl bg-panel/90 px-3 pb-0.5 pt-px text-center text-xs text-panel-soft group-data-[pure=true]:hidden sm:text-[13px]">Karte © <a class="text-lime underline-offset-2 hover:underline" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap-Mitwirkende</a>. Gebäude und Adressen: Bayerische Vermessungsverwaltung – www.geodaten.bayern.de, <a class="text-lime underline-offset-2 hover:underline" href="https://creativecommons.org/licenses/by/4.0/deed.de" target="_blank" rel="noopener">CC BY 4.0</a>, bearbeitet</p></div></main></div>`;
}

/**
 * /api/live aus den Fixtures, aber mit generatedAt von jetzt, wie das Backend: Sonst hielte die Seite die Antwort für
 * einen alten Stand (src/lib/freshness.ts). Die Tests mit fester Uhr liegen davor, Lighthouse läuft mit der echten Uhr.
 */
function liveNow() {
  return { ...JSON.parse(readFileSync(join(fixturesDir, 'live.json'), 'utf8')), generatedAt: new Date().toISOString() };
}

function shell(path) {
  // Wie FrontendController: nur die Startseite bringt die Live-Daten im ersten HTML mit
  const live = path === '/' && !withoutLive ? liveNow() : null;
  const app = live === null
    ? '<div id="app"></div>'
    : `<script type="application/json" id="live-data">${JSON.stringify(live).replace(/</g, '\\u003C')}</script><div id="app">${liveHero(live)}</div>`;
  const preloads = FONTS.map((href) => `<link rel="preload" href="${href}" as="font" type="font/woff2" crossorigin="anonymous">`).join('\n    ');
  return `<!DOCTYPE html>
<html lang="de">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <title>SingoldLive</title>
    <meta name="description" content="Testserver für SingoldLive: der Vite-Build mit festen Beispieldaten.">
    <meta name="theme-color" content="#1B2A5E">
    <link rel="icon" href="/favicon.svg" type="image/svg+xml">
    <link rel="apple-touch-icon" href="/apple-touch-icon.png">
    <link rel="manifest" href="/manifest.webmanifest">
    ${preloads}
    ${assetTags()}
</head>
<body>
    ${app}
</body>
</html>`;
}

/** Datei unterhalb von root, oder null (auch bei Pfaden, die aus root herausführen) */
function fileIn(root, relative) {
  const file = normalize(join(root, relative));
  return file.startsWith(root) && existsSync(file) && statSync(file).isFile() ? file : null;
}

/** Wie mod_deflate in public/.htaccess: Text, Kacheln (.bin) und Höhenraster (.dat) komprimiert, Schriften und Bilder nicht */
const COMPRESSIBLE = new Set(['.css', '.js', '.json', '.svg', '.txt', '.webmanifest', '.bin', '.dat']);

function send(request, response, status, headers, body) {
  if (typeof request.headers['accept-encoding'] === 'string' && request.headers['accept-encoding'].includes('gzip')) {
    response.writeHead(status, { ...headers, 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' });
    response.end(gzipSync(body));
    return;
  }
  response.writeHead(status, headers);
  response.end(body);
}

function sendFile(request, response, file, cacheControl) {
  const headers = { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': cacheControl };
  if (COMPRESSIBLE.has(extname(file))) {
    send(request, response, 200, headers, readFileSync(file));
    return;
  }
  response.writeHead(200, headers);
  createReadStream(file).pipe(response);
}

createServer((request, response) => {
  const url = new URL(request.url ?? '/', 'http://localhost');
  const path = decodeURIComponent(url.pathname);

  if (path.startsWith('/api/') && withoutLive) {
    send(request, response, 503, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, Buffer.from(JSON.stringify({ error: 'no live data' })));
    return;
  }
  if (path.startsWith('/api/')) {
    const file = API[path + url.search];
    const body = path + url.search === '/api/live'
      ? Buffer.from(JSON.stringify(liveNow()))
      : file ? readFileSync(join(fixturesDir, file)) : Buffer.from(JSON.stringify({ error: 'Not found' }));
    send(request, response, file ? 200 : 404, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body);
    return;
  }
  if (path.startsWith('/build/')) {
    const file = fileIn(buildDir, path.slice('/build/'.length));
    if (file) {
      // Dateinamen tragen einen Hash, wie auf dem Server (public/.htaccess)
      sendFile(request, response, file, 'public, max-age=31536000, immutable');
    } else {
      response.writeHead(404).end();
    }
    return;
  }
  const asset = path === '/' ? null : fileIn(publicDir, path.slice(1));
  if (asset && extname(asset) !== '.php') {
    sendFile(request, response, asset, 'no-cache');
    return;
  }
  send(request, response, 200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300' }, Buffer.from(shell(path)));
}).listen(port, () => {
  console.log(`SingoldLive-Testserver auf http://127.0.0.1:${port}`);
});
