// Start der Stadt messen (Auftrag „Die Stadt ist sofort da“, docs/DECISIONS.md): wie viele Kacheln wann gezeichnet sind
// und wann alle Kacheln im Bild da sind (data-tiles, data-visible, data-visible-ready, data-visible-loaded am Canvas). Gemessen wird der
// Produktions-Build über den Testserver (e2e/server.mjs), davor ein Durchleiter, der die Leitung nachbildet.
//
// Aufruf in frontend/, nach einem Build:  MEASURE_BUILD=/tmp/e2e-build node scripts/start-measure.mjs
//   MEASURE_CASES   Auswahl, mit Komma getrennt (Standard: alle; Namen siehe CASES)
//   MEASURE_RUNS    Läufe je Fall (Standard 3), genannt wird der mittlere nach data-visible-ready
//   MEASURE_SHOTS   Verzeichnis für Bilderreihen nach 0,5 / 1 / 2 / 4 s (eigener Lauf, ohne Zeitmessung)
//   MEASURE_GL      "gpu": Grafikkarte des Rechners statt SwiftShader
//   CHROME_PATH     Chromium des Systems statt des von Playwright geladenen
//
// Grenzen: Ohne Grafikkarte (SwiftShader) rechnet die CPU jedes Bild; die Bildrate liegt weit unter 60. Der Testserver
// spricht HTTP/1.1 (sechs Verbindungen je Host), der echte Server HTTP/2.
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createServer, request as httpRequest } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const backendPort = Number(process.env.MEASURE_PORT ?? 4377);
const port = backendPort + 1;
const base = `http://127.0.0.1:${port}`;
const runs = Number(process.env.MEASURE_RUNS ?? 3);
const shotsDir = process.env.MEASURE_SHOTS ?? null;
const SAMPLES = [0.7, 1.2, 2.2, 3.2, 5.3, 7.3, 9.4];
const SHOTS = [0.5, 1, 2, 4];

const DESKTOP = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 };
// Wie Lighthouse mobil: Moto G Power, 412 × 823, Pixeldichte 1,75
const PHONE = {
  viewport: { width: 412, height: 823 },
  deviceScaleFactor: 1.75,
  isMobile: true,
  hasTouch: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36',
};
// Leitung: kbit/s herunter, Laufzeit je Anfrage in ms. cpu: Bremsfaktor wie in den DevTools
const CASES = {
  'desktop-cache': { device: DESKTOP, warm: true, label: 'Desktop 1280 × 800, Kacheln im Cache' },
  'desktop-20mbit': { device: DESKTOP, link: { kbit: 20_000, rtt: 20 }, label: 'Desktop 1280 × 800, erster Besuch, 20 Mbit/s' },
  'phone-cache': { device: PHONE, warm: true, label: 'Telefon 412 × 823, Kacheln im Cache' },
  'phone-20mbit': { device: PHONE, link: { kbit: 20_000, rtt: 20 }, label: 'Telefon 412 × 823, erster Besuch, 20 Mbit/s' },
  // Lighthouse mobil mit angewandter Drosselung (DevTools „Slow 4G“): 1,6 Mbit/s, 150 ms, CPU vierfach gebremst
  'phone-lighthouse': { device: PHONE, link: { kbit: 1_600, rtt: 150 }, cpu: 4, label: 'Telefon wie Lighthouse mobil: 1,6 Mbit/s, 150 ms, CPU ÷ 4, erster Besuch' },
  'phone-cpu4': { device: PHONE, link: { kbit: 20_000, rtt: 20 }, cpu: 4, label: 'Telefon, 20 Mbit/s, CPU ÷ 4, erster Besuch' },
};
const chosen = (process.env.MEASURE_CASES ?? Object.keys(CASES).join(',')).split(',').filter((name) => name in CASES);

// --- Durchleiter: eine gemeinsame Leitung für alle Verbindungen, Stücke reihum -------------------------------------
let link = null;
let warmCache = false;
const waiting = [];
let pumping = false;
let transferred = 0;

async function pump() {
  if (pumping) return;
  pumping = true;
  let debt = 0;
  let last = performance.now();
  while (waiting.length > 0) {
    const job = waiting.shift();
    const chunk = job.body.subarray(job.sent, job.sent + 2048);
    job.sent += chunk.length;
    job.response.write(chunk);
    if (job.sent >= job.body.length) {
      job.response.end();
    } else {
      waiting.push(job);
    }
    if (link !== null) {
      debt += (chunk.length * 8) / link.kbit; // Millisekunden, die dieses Stück auf der Leitung braucht
      const now = performance.now();
      debt -= now - last;
      last = now;
      if (debt > 4) {
        await new Promise((resolve) => setTimeout(resolve, debt));
        const after = performance.now();
        debt -= after - last;
        last = after;
      }
      debt = Math.max(debt, -20);
    }
  }
  pumping = false;
}

const proxy = createServer((request, response) => {
  const upstream = httpRequest({ host: '127.0.0.1', port: backendPort, path: request.url, method: request.method, headers: request.headers }, (answer) => {
    const parts = [];
    answer.on('data', (part) => parts.push(part));
    answer.on('end', () => {
      const body = Buffer.concat(parts);
      const headers = { ...answer.headers };
      delete headers['transfer-encoding'];
      headers['content-length'] = String(body.length);
      // Wie der echte Server: Dateien unter /city tragen kein Cache-Control, der Browser hält sie nach ihrem Alter frisch
      if (warmCache && request.url.startsWith('/city/')) {
        headers['cache-control'] = 'public, max-age=3600';
      }
      transferred += body.length;
      setTimeout(() => {
        response.writeHead(answer.statusCode ?? 500, headers);
        if (body.length === 0) {
          response.end();
          return;
        }
        waiting.push({ response, body, sent: 0 });
        void pump();
      }, link?.rtt ?? 0);
    });
  });
  upstream.on('error', () => response.writeHead(502).end());
  request.pipe(upstream);
});

async function waitForServer(url) {
  for (let k = 0; k < 100; k++) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      // startet noch
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('Testserver startet nicht');
}

/** Schreibt in der Seite mit, wann sich die Zahlen am Canvas ändern (Millisekunden seit dem Aufruf) */
function record() {
  window.__start = [];
  new MutationObserver(() => {
    const canvas = document.querySelector('canvas');
    if (canvas !== null) {
      window.__start.push({ t: performance.now(), tiles: Number(canvas.dataset.tiles ?? 0), visible: canvas.dataset.visible ?? '', ready: canvas.dataset.visibleReady ?? null });
    }
  }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-tiles', 'data-visible', 'data-visible-ready'] });
}

async function open(browser, test) {
  const context = await browser.newContext({ ...test.device, locale: 'de-DE', timezoneId: 'Europe/Berlin', serviceWorkers: 'block' });
  const page = await context.newPage();
  await page.addInitScript(record);
  if (test.cpu !== undefined) {
    const session = await context.newCDPSession(page);
    await session.send('Emulation.setCPUThrottlingRate', { rate: test.cpu });
  }
  return { context, page };
}

/** Wartet, bis einige Sekunden keine Kachel mehr dazukommt; liefert den Verlauf */
async function settle(page) {
  let last = -1;
  let still = 0;
  for (let k = 0; k < 400 && still < 6; k++) {
    await page.waitForTimeout(500);
    const tiles = await page.evaluate(() => Number(document.querySelector('canvas')?.dataset.tiles ?? 0));
    still = tiles > 0 && tiles === last ? still + 1 : 0;
    last = tiles;
  }
  return page.evaluate(() => window.__start);
}

async function once(browser, test) {
  const { context, page } = await open(browser, test);
  try {
    if (test.warm) {
      // Erster Besuch füllt den Cache, ungebremst; gemessen wird der zweite
      link = null;
      warmCache = true;
      await page.goto(base);
      await settle(page);
    }
    link = test.link ?? null;
    transferred = 0;
    await page.goto(base, { waitUntil: 'commit' });
    const log = await settle(page);
    const lcp = await page.evaluate(
      () =>
        new Promise((resolve) => {
          new PerformanceObserver((list) => resolve(Math.round(list.getEntries().at(-1)?.startTime ?? 0))).observe({ type: 'largest-contentful-paint', buffered: true });
          setTimeout(() => resolve(null), 1000);
        }),
    );
    const insertLongest = await page.evaluate(() => document.querySelector('canvas')?.dataset.insertLongest ?? null);
    const visibleLoaded = await page.evaluate(() => document.querySelector('canvas')?.dataset.visibleLoaded ?? null);
    const at = (seconds) => log.filter((entry) => entry.t <= seconds * 1000).at(-1) ?? { tiles: 0, visible: '' };
    const final = log.at(-1) ?? { tiles: 0, visible: '', ready: null };
    return {
      tiles: SAMPLES.map((seconds) => at(seconds).tiles),
      visible: SAMPLES.map((seconds) => at(seconds).visible || '0'),
      total: final.tiles,
      allTiles: Math.round(log.find((entry) => entry.tiles === final.tiles)?.t ?? 0),
      firstTile: Math.round(log.find((entry) => entry.tiles > 0)?.t ?? 0),
      visibleReady: final.ready === null ? null : Number(final.ready),
      lcp,
      insertLongest,
      visibleLoaded: visibleLoaded === null ? null : Number(visibleLoaded),
      kB: Math.round(transferred / 1024),
    };
  } finally {
    warmCache = false;
    link = null;
    await context.close();
  }
}

async function shots(browser, name, test) {
  const { context, page } = await open(browser, test);
  try {
    if (test.warm) {
      link = null;
      warmCache = true;
      await page.goto(base);
      await settle(page);
    }
    link = test.link ?? null;
    const started = performance.now();
    await page.goto(base, { waitUntil: 'commit' });
    for (const seconds of SHOTS) {
      await page.waitForTimeout(Math.max(0, seconds * 1000 - (performance.now() - started)));
      await page.screenshot({ path: join(shotsDir, `${name}-${String(seconds).replace('.', '_')}s.png`) });
    }
  } finally {
    warmCache = false;
    link = null;
    await context.close();
  }
}

const server = spawn('node', [join(here, '..', 'e2e', 'server.mjs')], {
  env: { ...process.env, E2E_PORT: String(backendPort), ...(process.env.MEASURE_BUILD ? { E2E_BUILD: process.env.MEASURE_BUILD } : {}) },
  stdio: ['ignore', 'ignore', 'inherit'],
});
let browser;
try {
  await waitForServer(`http://127.0.0.1:${backendPort}/robots.txt`);
  await new Promise((resolve) => proxy.listen(port, '127.0.0.1', resolve));
  const gl = process.env.MEASURE_GL === 'gpu' ? [] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
  browser = await chromium.launch({ args: [...gl, '--disable-dev-shm-usage'], ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
  if (shotsDir !== null) {
    mkdirSync(shotsDir, { recursive: true });
  }
  console.log(`Zeiten in Sekunden nach dem Aufruf: ${SAMPLES.join(' | ')}`);
  for (const name of chosen) {
    const test = CASES[name];
    const results = [];
    for (let k = 0; k < runs; k++) {
      results.push(await once(browser, test));
    }
    results.sort((a, b) => (a.visibleReady ?? Infinity) - (b.visibleReady ?? Infinity));
    const median = results[Math.floor(results.length / 2)];
    console.log(`\n${name}: ${test.label}`);
    console.log(`  Kacheln da (von ${median.total}):  ${median.tiles.join(' | ')}`);
    console.log(`  davon im Bild:           ${median.visible.join(' | ')}`);
    console.log(`  alle im Bild nach ${median.visibleReady ?? '–'} ms (Läufe: ${results.map((r) => r.visibleReady ?? '–').join(', ')}), erste Kachel ${median.firstTile} ms, alle Kacheln ${median.allTiles} ms`);
    if (median.visibleLoaded !== null) {
      const loaded = results.map((r) => r.visibleLoaded).sort((a, b) => a - b);
      console.log(`  alle im Bild vom Worker geliefert nach ${loaded[Math.floor(loaded.length / 2)]} ms (Läufe: ${loaded.join(', ')}); von der Bildrate unabhängig`);
    }
    console.log(`  LCP ${median.lcp ?? '–'} ms, übertragen ${median.kB} kB${median.insertLongest === null ? '' : `, längstes Einfügen in einem Bild ${results.map((r) => r.insertLongest).join(', ')} ms`}`);
    if (shotsDir !== null) {
      await shots(browser, name, test);
    }
  }
} finally {
  await browser?.close();
  proxy.close();
  server.kill();
}
