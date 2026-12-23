// Versuch „Gelände“ (docs/spikes/terrain.md): Bildpaare mit und ohne Gelände und die Messwerte dazu.
// Von Hand in frontend/:  VITE_TERRAIN=1 npx vite build --outDir /tmp/terrain-build --emptyOutDir
//                         E2E_BUILD=/tmp/terrain-build node scripts/terrain-spike.mjs
// Chromium über CHROME_PATH, sonst das von Playwright. Ohne Grafikkarte zeichnet SwiftShader: Die Bildrate sagt dann
// nichts über echte Geräte. Ziel der Bilder über SPIKE_OUT (Standard docs/spikes/terrain).
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.SPIKE_PORT ?? 4374);
const out = process.env.SPIKE_OUT ?? join(here, '..', '..', 'docs', 'spikes', 'terrain');
const base = `http://127.0.0.1:${port}`;

// Sommer, ohne Live-Daten: vormittags hohe Sonne, abends tief stehend aus Westnordwest
const MORNING = '2026-06-21T10:30:00+02:00';
const EVENING = '2026-06-21T19:45:00+02:00';
const DESKTOP = { width: 1280, height: 720 };
const PHONE = { width: 390, height: 844 };

/**
 * Blick als „x,y,z,Abstand,Azimut,Höhe“ (Azimut 0 = von Süden, −90 = von Westen). Ohne „town“ der Ausschnitt der acht
 * Kacheln (alle geladen, Messwerte vergleichbar); mit „town“ die ganze Stadt, geladen wird wie auf der Seite nach Blick.
 */
const SHOTS = [
  { name: 'stadt', view: '-780,0,-170,3600,0,48', time: MORNING, viewport: DESKTOP, town: true },
  { name: 'stadt-nord', view: '-900,0,-1500,900,-90,14', time: EVENING, viewport: DESKTOP, town: true },
  { name: 'uebersicht', view: '-400,0,0,1900,0,42', time: MORNING, viewport: DESKTOP },
  { name: 'stufe-von-westen', view: '-380,3,60,620,-90,15', time: EVENING, viewport: DESKTOP },
  { name: 'strasse-ueber-die-stufe', view: '-290,2,330,230,8,8', time: MORNING, viewport: DESKTOP },
  { name: 'telefon', view: '-380,3,60,520,-90,15', time: EVENING, viewport: PHONE },
];

const server = spawn('node', [join(here, '..', 'e2e', 'server.mjs')], {
  // Ohne Live-Daten: kein Schnee, keine Züge, keine Säulen
  env: { ...process.env, E2E_PORT: String(port), E2E_LIVE: 'off' },
  stdio: ['ignore', 'ignore', 'inherit'],
});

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

const number = (value) => (value === null || value === undefined ? null : Number(value));

async function shoot(browser, shot, terrain) {
  const page = await browser.newPage({ viewport: shot.viewport, deviceScaleFactor: 1, locale: 'de-DE', timezoneId: 'Europe/Berlin' });
  const failures = [];
  page.on('pageerror', (error) => failures.push(error.message));
  const requested = [];
  page.on('request', (request) => {
    if (request.url().includes('/city/')) requested.push(new URL(request.url()).pathname);
  });
  await page.clock.setFixedTime(new Date(shot.time));
  // Qualität fest auf hoch (Schatten an); auf dem Telefon gibt es die Auswahl nicht, deshalb über den Speicher
  await page.addInitScript(() => window.localStorage.setItem('singoldlive-quality', 'high'));
  await page.goto(`${base}/?gelaende=${terrain ? 1 : 0}${shot.town ? '' : '&ausschnitt=1'}&blick=${shot.view}`);
  const canvas = page.locator('canvas');
  await canvas.waitFor();
  // Fertig, wenn alle acht Kacheln da sind (ganze Stadt: wenn sich die Zahl nicht mehr ändert) und einige Sekunden
  // nichts mehr dazukommt
  let stable = 0;
  let last = null;
  for (let k = 0; k < 1200 && stable < (shot.town ? 16 : 6); k++) {
    await page.waitForTimeout(500);
    const tiles = await canvas.getAttribute('data-tiles');
    const done = shot.town ? tiles !== null && tiles !== '0' && tiles === last : tiles === '8';
    last = tiles;
    stable = done ? stable + 1 : 0;
  }
  if (stable < (shot.town ? 16 : 6)) {
    throw new Error(`${shot.name}: Kacheln nicht geladen (${await canvas.getAttribute('data-tiles')}) ${failures.join('; ')}`);
  }
  // Nur die Stadt: Tafeln, Schilder und die Zeile des Versuchs ausblenden
  await page.addStyleTag({ content: 'section, dl, [data-labels], [data-spike], [aria-label="Ansicht"], main > div > div:not(:has(canvas)) { visibility: hidden !important; }' });
  await page.waitForTimeout(4000);
  const data = await canvas.evaluate((element) => ({ ...element.dataset }));
  const file = `${shot.name}-${terrain ? 'mit' : 'ohne'}.jpg`;
  await page.screenshot({ path: join(out, file), type: 'jpeg', quality: 78 });
  await page.close();
  return {
    shot: shot.name,
    terrain,
    file,
    triangles: number(data.triangles),
    calls: number(data.calls),
    workerMs: number(data.workerMs),
    fps: number(data.fps),
    quality: data.quality,
    tiles: number(data.tiles),
    terrainFile: requested.some((path) => path.endsWith('.dat')),
    cityRequests: requested.length,
    failures,
  };
}

/**
 * Klick und Zoom arbeiten mit derselben Geometrie: Ein Klick auf ein Haus oben auf der Stufe wählt es, und das Rad zielt
 * auf den Boden unter dem Zeiger (ohne Gelände in Höhe 0 bis 1,4 m, mit Gelände in der Höhe des Geländes).
 */
async function operate(browser, terrain) {
  const page = await browser.newPage({ viewport: DESKTOP, deviceScaleFactor: 1, locale: 'de-DE', timezoneId: 'Europe/Berlin' });
  await page.clock.setFixedTime(new Date(MORNING));
  await page.addInitScript(() => window.localStorage.setItem('singoldlive-quality', 'low'));
  // Von oben auf die Hochfläche östlich der Stufe
  await page.goto(`${base}/?gelaende=${terrain ? 1 : 0}&ausschnitt=1&blick=-100,0,100,260,0,60`);
  const canvas = page.locator('canvas');
  await canvas.waitFor();
  for (let k = 0; k < 240 && (await canvas.getAttribute('data-tiles')) !== '8'; k++) {
    await page.waitForTimeout(500);
  }
  await page.waitForTimeout(3000);
  await canvas.evaluate((element) => {
    window.spikePicks = [];
    element.addEventListener('buildingpick', (event) => window.spikePicks.push(event.detail));
  });
  // Raster von Klicks über die Bildmitte: Häuser und Boden
  for (const x of [400, 520, 640, 760, 880]) {
    for (const y of [240, 330, 420]) {
      await page.mouse.click(x, y);
    }
  }
  const picks = await page.evaluate(() => window.spikePicks);
  const before = Number(await canvas.getAttribute('data-distance'));
  const surfaces = [];
  for (const [x, y] of [[400, 300], [640, 360], [880, 420]]) {
    await page.mouse.move(x, y);
    await page.mouse.wheel(0, -120);
    await page.waitForTimeout(1500);
    surfaces.push(await canvas.getAttribute('data-surface'));
  }
  const after = Number(await canvas.getAttribute('data-distance'));
  await page.close();
  return {
    terrain,
    clicks: picks.length,
    housesPicked: picks.filter((pick) => pick !== null).length,
    heightsOfPickedHouses: [...new Set(picks.filter((pick) => pick !== null).map((pick) => pick.height))].length,
    surfacesUnderPointer: surfaces,
    distanceBeforeZoom: before,
    distanceAfterZoom: after,
  };
}

let browser;
try {
  mkdirSync(out, { recursive: true });
  await waitForServer();
  browser = await chromium.launch({
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-dev-shm-usage'],
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
  });
  const results = [];
  for (const shot of SHOTS) {
    if (process.env.SPIKE_ONLY && !process.env.SPIKE_ONLY.split(',').includes(shot.name)) continue;
    for (const terrain of [false, true]) {
      const result = await shoot(browser, shot, terrain);
      console.log(JSON.stringify(result));
      results.push(result);
    }
  }
  const operation = [];
  if (!process.env.SPIKE_ONLY || process.env.SPIKE_ONLY === 'bedienung') {
    for (const terrain of [false, true]) {
      const result = await operate(browser, terrain);
      console.log(JSON.stringify(result));
      operation.push(result);
    }
  }
  if (!process.env.SPIKE_ONLY) {
    writeFileSync(join(out, 'messwerte.json'), `${JSON.stringify({ bilder: results, bedienung: operation }, null, 1)}\n`);
  }
} finally {
  await browser?.close();
  server.kill();
}
