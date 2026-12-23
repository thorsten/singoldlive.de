// Gelände (docs/PLAN.md 5.7): gezeichnete Dreiecke und Zeichenaufrufe der ganzen Stadt mit und ohne Gelände, im
// Chromium ohne Grafikkarte (SwiftShader). Je Build: Seite ohne URL-Parameter öffnen, mit der Minustaste ganz
// herauszoomen, warten, bis alle Kacheln geladen sind, dann die Werte am Canvas ablesen (data-triangles mit Schattenlauf).
// Aufruf in frontend/, nach zwei Builds (mit Gelände und mit VITE_TERRAIN=0):
//   MEASURE_BUILDS="mit=/tmp/b-mit,ohne=/tmp/b-ohne" node scripts/terrain-measure.mjs
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.MEASURE_PORT ?? 4375);
const base = `http://127.0.0.1:${port}`;
const builds = (process.env.MEASURE_BUILDS ?? '').split(',').filter(Boolean).map((pair) => pair.split('='));

async function waitForServer() {
  for (let k = 0; k < 100; k++) {
    try {
      if ((await fetch(`${base}/robots.txt`)).ok) return;
    } catch {
      // startet noch
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('Testserver startet nicht');
}

async function measure(browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1, locale: 'de-DE', timezoneId: 'Europe/Berlin' });
  const requested = [];
  page.on('request', (request) => request.url().includes('/city/') && requested.push(new URL(request.url()).pathname));
  await page.clock.setFixedTime(new Date('2026-06-21T10:30:00+02:00'));
  await page.addInitScript(() => window.localStorage.setItem('singoldlive-quality', 'high'));
  await page.goto(base);
  const canvas = page.locator('canvas');
  await canvas.waitFor();
  await page.waitForFunction(() => document.querySelector('canvas')?.dataset['terrain'] !== undefined, null, { timeout: 120_000 });
  await canvas.focus();
  for (let k = 0; k < 14; k++) {
    await page.keyboard.press('-');
    await page.waitForTimeout(200);
  }
  let stable = 0;
  let last = null;
  for (let k = 0; k < 1200 && stable < 16; k++) {
    await page.waitForTimeout(500);
    const tiles = await canvas.getAttribute('data-tiles');
    stable = tiles !== null && tiles !== '0' && tiles === last ? stable + 1 : 0;
    last = tiles;
  }
  // Ein Bild nach dem Laden: kleine Drehung, damit sicher neu gezeichnet wird
  await page.keyboard.press('Shift+ArrowLeft');
  await page.waitForTimeout(4000);
  const data = await canvas.evaluate((element) => ({ ...element.dataset }));
  await page.close();
  return {
    terrain: data.terrain,
    tiles: Number(data.tiles),
    distance: Number(data.distance),
    triangles: Number(data.triangles),
    calls: Number(data.calls),
    rasterLoaded: requested.some((path) => path.endsWith('.dat')),
  };
}

const results = {};
for (const [name, dir] of builds) {
  const server = spawn('node', [join(here, '..', 'e2e', 'server.mjs')], { env: { ...process.env, E2E_PORT: String(port), E2E_BUILD: dir, E2E_LIVE: 'off' }, stdio: ['ignore', 'ignore', 'inherit'] });
  let browser;
  try {
    await waitForServer();
    browser = await chromium.launch({
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-dev-shm-usage'],
      ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
    });
    results[name] = await measure(browser);
  } finally {
    await browser?.close();
    server.kill();
  }
}
if (results.mit !== undefined && results.ohne !== undefined) {
  results.mehr = `${((results.mit.triangles / results.ohne.triangles - 1) * 100).toFixed(1)} %`;
}
process.stdout.write(`${JSON.stringify(results, null, 1)}\n`);
