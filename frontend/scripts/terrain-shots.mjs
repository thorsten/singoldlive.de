// Gelände (docs/PLAN.md 5.7): Bilder der ausgelieferten Seite mit Gelände nach docs/terrain, mit den Live-Daten aus
// e2e/fixtures, im Chromium ohne Grafikkarte (SwiftShader). Ohne URL-Parameter: Alles geht über die Bedienung der Seite.
// Aufruf in frontend/ nach einem Build:  E2E_BUILD=/tmp/build node scripts/terrain-shots.mjs
// Zu jedem Bild schreibt es die Werte am Canvas (Gelände, Kacheln, Höhe der Kamera) nach docs/terrain/bilder.json.
import { chromium, devices } from '@playwright/test';
import { spawn } from 'node:child_process';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.SHOTS_PORT ?? 4376);
const out = process.env.SHOTS_OUT ?? join(here, '..', '..', 'docs', 'terrain');
const base = `http://127.0.0.1:${port}`;
// Ohne den Block rain: Das trockene Radar der Fixture ginge dem Wetter vor, das hier eingesetzt wird
const { rain: _dry, ...live } = JSON.parse(readFileSync(join(here, '..', 'e2e', 'fixtures', 'live.json'), 'utf8'));

const NOON = '2026-12-21T12:30:00+01:00';
const NIGHT = '2026-12-22T18:17:00+01:00';
/** 20 Sekunden vor der Abfahrt des RE nach Augsburg (Fixture) */
const TRAIN = '2026-12-22T17:29:40Z';
const DESKTOP = { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 };

/** Andere Live-Daten als die Fixture, im ersten HTML und unter /api/live (wie e2e/sky.spec.ts) */
async function serveLive(page, data) {
  const body = JSON.stringify(data);
  await page.route('**/api/live', (route) => route.fulfill({ contentType: 'application/json', body }));
  await page.route(`${base}/`, async (route) => {
    const response = await route.fetch();
    const html = (await response.text()).replace(/(<script type="application\/json" id="live-data">).*?(<\/script>)/s, (_, open, close) => `${open}${body.replace(/</g, '\\u003C')}${close}`);
    await route.fulfill({ response, body: html });
  });
}

/** Ohne Nebel und Wolken aus der Fixture: klarer Wintertag, damit das Gelände zu sehen ist */
const clear = { ...live, weather: { ...live.weather, weatherCode: 0, snowing: false, snowfall: 0, snowDepth: 0, precipitation: 0, cloudCover: 10, visibility: 30_000 } };
const rain = { ...live, weather: { ...live.weather, weatherCode: 63, snowing: false, snowfall: 0, snowDepth: 0, precipitation: 1.2, cloudCover: 50, windSpeed: 24, windDirection: 270, visibility: 20_000 } };

async function open(browser, { time, device = DESKTOP, data = clear, before } = {}) {
  const context = await browser.newContext({ ...device, locale: 'de-DE', timezoneId: 'Europe/Berlin' });
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
  await page.clock.setFixedTime(new Date(time));
  await page.addInitScript(() => window.localStorage.setItem('singoldlive-quality', 'high'));
  if (data !== null) {
    await serveLive(page, data);
  }
  await before?.(page);
  await page.goto(base);
  const canvas = page.locator('canvas');
  await canvas.waitFor();
  await page.waitForFunction(() => document.querySelector('canvas')?.dataset['terrain'] !== undefined, null, { timeout: 120_000 });
  await settle(page);
  return { page, canvas, problems, context };
}

/** Warten, bis keine Kachel mehr nachkommt */
async function settle(page, rounds = 6) {
  const canvas = page.locator('canvas');
  let stable = 0;
  let last = null;
  for (let k = 0; k < 400 && stable < rounds; k++) {
    await page.waitForTimeout(500);
    const tiles = await canvas.getAttribute('data-tiles');
    stable = tiles !== null && tiles !== '0' && tiles === last ? stable + 1 : 0;
    last = tiles;
  }
  await page.waitForTimeout(2500);
}

async function search(page, text) {
  const opener = page.getByRole('button', { name: 'Suche öffnen' });
  if (await opener.isVisible()) {
    await opener.click();
  }
  const field = page.getByLabel('Adresse suchen');
  await field.fill(text);
  await page.getByRole('list', { name: 'Treffer' }).getByRole('button').first().click();
  await page.waitForTimeout(5000);
}

async function clickCentre(page) {
  const box = await page.locator('canvas').boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

const results = [];
async function save(name, { page, canvas, problems, context }, note) {
  const data = await canvas.evaluate((element) => ({ ...element.dataset }));
  await page.screenshot({ path: join(out, `${name}.jpg`), type: 'jpeg', quality: 80 });
  results.push({ name, note, terrain: data.terrain, tiles: Number(data.tiles), target: data.target, cameraHeight: Number(data.height), distance: Number(data.distance), route: data.route ?? '', problems });
  await context.close();
}

const SHOTS = {
  start: async (browser) => save('start', await open(browser, { time: NOON }), 'Startansicht, Mittag'),
  bahnhof: async (browser) => {
    const view = await open(browser, { time: TRAIN, data: { ...clear, departures: live.departures } });
    await view.page.getByRole('button', { name: 'Bahnhof zeigen' }).click();
    await view.page.waitForTimeout(4000);
    await settle(view.page, 3);
    await save('bahnhof-mit-zug', view, 'Bahnhof, RE nach Augsburg steht am Bahnsteig');
  },
  ladesaeule: async (browser) => {
    const view = await open(browser, { time: NOON });
    await view.page.locator('[data-charging-dot]').first().click();
    await view.page.waitForTimeout(4000);
    await settle(view.page, 3);
    await save('ladesaeule', view, 'Flug zur ersten Ladesäule über ihr Zeichen');
  },
  meinHaus: async (browser) => {
    const view = await open(browser, { time: NOON });
    await search(view.page, 'altmühlstr. 6');
    await view.page.getByRole('button', { name: 'Als mein Haus merken' }).click();
    const modules = view.page.getByLabel('Eigene Solarmodule');
    await modules.waitFor({ timeout: 60_000 });
    await modules.selectOption('Sonnenseite');
    await settle(view.page, 3);
    await save('mein-haus', view, 'Mein Haus (Altmühlstraße 6) mit eigenen Modulen');
  },
  route: async (browser) => {
    const view = await open(browser, { time: NOON });
    await search(view.page, 'herbststraße 22');
    await clickCentre(view.page);
    await view.page.getByRole('region', { name: 'Gewähltes Haus' }).getByRole('button', { name: 'Zum Bahnhof' }).click();
    await view.page.waitForTimeout(12_000);
    await save('route-ueber-die-stufe', view, 'Weg von der Herbststraße 22 (westlich der Singold) zum Bahnsteig, über die Geländestufe');
  },
  routeFlach: async (browser) => {
    const view = await open(browser, { time: NOON });
    await search(view.page, 'herbststraße 22');
    await clickCentre(view.page);
    await view.page.getByRole('region', { name: 'Gewähltes Haus' }).getByRole('button', { name: 'Zum Bahnhof' }).click();
    await view.page.waitForTimeout(12_000);
    // Flacher Blick von Süden: Shift und Pfeil nach unten neigen in Schritten von 5 Grad
    await view.page.locator('canvas').focus();
    // Die Belegung der Tasten erscheint, solange die Stadt per Tastatur den Fokus hat; fürs Bild ausblenden
    await view.page.addStyleTag({ content: '#stadt-tasten { display: none !important; }' });
    for (let k = 0; k < 3; k++) {
      await view.page.keyboard.press('+');
    }
    for (let k = 0; k < 5; k++) {
      await view.page.keyboard.press('Shift+ArrowDown');
    }
    await settle(view.page, 3);
    await save('route-ueber-die-stufe-flach', view, 'Derselbe Weg, näher und flacher (dreimal Plus, 25 Grad tiefer geneigt)');
  },
  regen: async (browser) => save('regen', await open(browser, { time: NOON, data: rain }), 'Regen am Mittag, Wind aus Westen'),
  nacht: async (browser) => save('nacht', await open(browser, { time: NIGHT }), 'Startansicht um 18:17 Uhr'),
  telefon: async (browser) => save('telefon', await open(browser, { time: NOON, device: devices['Pixel 7'] }), 'Telefon hochkant (Pixel 7), Startansicht am Bahnhof'),
};

mkdirSync(out, { recursive: true });
const server = spawn('node', [join(here, '..', 'e2e', 'server.mjs')], { env: { ...process.env, E2E_PORT: String(port) }, stdio: ['ignore', 'ignore', 'inherit'] });
let browser;
try {
  for (let k = 0; k < 100; k++) {
    try {
      if ((await fetch(`${base}/robots.txt`)).ok) break;
    } catch {
      // startet noch
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  browser = await chromium.launch({
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-dev-shm-usage'],
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
  });
  const only = (process.env.SHOTS ?? '').split(',').filter(Boolean);
  for (const [name, take] of Object.entries(SHOTS)) {
    if (only.length === 0 || only.includes(name)) {
      try {
        await take(browser);
      } catch (error) {
        results.push({ name, error: String(error).split('\n')[0] });
      }
    }
  }
} finally {
  await browser?.close();
  server.kill();
}
writeFileSync(join(out, 'bilder.json'), `${JSON.stringify(results, null, 1)}\n`);
process.stdout.write(`${JSON.stringify(results, null, 1)}\n`);
