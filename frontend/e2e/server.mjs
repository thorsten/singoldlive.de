// Testserver für Playwright und Lighthouse: liefert den Vite-Build (e2e/.build) aus, ohne PHP und ohne Datenbank.
// Die HTML-Hülle bildet templates/app.html.twig nach (Titel, Beschreibung, Schriften); wer dort etwas ändert, das Tests
// oder Lighthouse betrifft, zieht es hier nach. Die API-Antworten sind echte Antworten aus e2e/fixtures (README dort).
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

/** Feste API-Antworten je Pfad mit Abfrage, aus e2e/fixtures (README dort). */
const API = {
  '/api/live': 'live.json',
  '/api/events': 'events.json',
  '/api/status': 'status.json',
  '/api/plants': 'plants.json',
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
  const values = live.values
    .map(
      (value) => `<div class="rounded-2xl bg-hero-card p-4"><dt class="text-sm text-hero-muted">${escape(value.label)}</dt>` +
        `<dd class="mt-1 font-display text-2xl font-bold tabular-nums ${value.stale ? 'text-hero-muted' : 'text-sun'}">${escape(value.value)}</dd>` +
        `<dd class="mt-1 text-sm text-hero-muted">${escape(value.detail)}</dd></div>`,
    )
    .join('');
  return `<div class="flex min-h-screen flex-col"><a href="#inhalt" class="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-white focus:px-4 focus:py-2 focus:text-hero">Zum Inhalt springen</a>` +
    `<header class="bg-hero pt-[env(safe-area-inset-top)] text-white"><div class="container-page flex items-center py-4"><a href="/" class="inline-flex min-h-11 items-center gap-2 font-display text-xl font-bold tracking-tight"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" class="text-sun"><rect x="1" y="9" width="5" height="8" fill="currentColor"></rect><path d="M7 17V6l4-4 4 4v11z" fill="currentColor"></path></svg>Singoldlive</a></div></header>` +
    `<main id="inhalt" class="flex-1"><section class="bg-hero pb-10 pt-6 text-white" aria-labelledby="schlagzeile"><div class="container-page"><h1 id="schlagzeile" class="font-display text-3xl font-bold sm:text-5xl" aria-live="polite">${escape(live.headline.text)}</h1>` +
    `<dl class="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">${values}</dl></div></section></main></div>`;
}

function shell(path) {
  // Wie FrontendController: nur die Startseite bringt die Live-Daten im ersten HTML mit
  const live = path === '/' ? JSON.parse(readFileSync(join(fixturesDir, 'live.json'), 'utf8')) : null;
  const app = live === null
    ? '<div id="app"></div>'
    : `<script type="application/json" id="live-data">${JSON.stringify(live).replace(/</g, '\\u003C')}</script><div id="app">${liveHero(live)}</div>`;
  const preloads = FONTS.map((href) => `<link rel="preload" href="${href}" as="font" type="font/woff2" crossorigin="anonymous">`).join('\n    ');
  return `<!DOCTYPE html>
<html lang="de">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <title>Singoldlive</title>
    <meta name="description" content="Testserver für Singoldlive: der Vite-Build mit festen Beispieldaten.">
    <meta name="theme-color" content="#1B2A5E">
    <link rel="icon" href="/favicon.svg" type="image/svg+xml">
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

/** Wie mod_deflate in public/.htaccess: Text wird komprimiert, Schriften und Bilder nicht */
const COMPRESSIBLE = new Set(['.css', '.js', '.json', '.svg', '.txt', '.webmanifest']);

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

  if (path.startsWith('/api/')) {
    const file = API[path + url.search];
    const body = file ? readFileSync(join(fixturesDir, file)) : Buffer.from(JSON.stringify({ error: 'Not found' }));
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
  console.log(`Singoldlive-Testserver auf http://127.0.0.1:${port}`);
});
