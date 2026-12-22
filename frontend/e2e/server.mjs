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
const buildDir = join(here, '.build');
const publicDir = join(here, '..', '..', 'public');
const port = Number(process.env.E2E_PORT ?? 4173);

/** Feste API-Antworten je Pfad mit Abfrage, aus e2e/fixtures (README dort). Die Platzhalterseite fragt noch nichts ab. */
const API = {};
const fixturesDir = join(here, 'fixtures');

const TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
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

function shell() {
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
    <div id="app"></div>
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
  send(request, response, 200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300' }, Buffer.from(shell()));
}).listen(port, () => {
  console.log(`Singoldlive-Testserver auf http://127.0.0.1:${port}`);
});
