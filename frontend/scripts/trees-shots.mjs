// Bäume (Auftrag data/raw/baeume/AUFTRAG.md, docs/DECISIONS.md): Bilder von fünf Stellen der Stadt, vorher und nachher
// zu vergleichen. Mittag, klarer Himmel, Live-Daten aus e2e/fixtures, Chromium ohne Grafikkarte (SwiftShader). Die
// Stellen erreicht das Skript über die Bedienung der Seite: Bahnhof über seinen Knopf, die übrigen über die Suche.
//
// Aufruf in frontend/, nach einem Build:  E2E_BUILD=/tmp/build SHOTS_OUT=/tmp/bilder node scripts/trees-shots.mjs
//   SHOTS_PORT   Port des Testservers (Standard 4386)
//   SHOTS        Auswahl, mit Komma getrennt (Standard: alle; Namen siehe PLACES)
//   CHROME_PATH  Chromium des Systems statt des von Playwright geladenen
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.SHOTS_PORT ?? 4386);
const out = process.env.SHOTS_OUT ?? join(here, '..', '..', 'docs', 'trees');
const base = `http://127.0.0.1:${port}`;
const live = JSON.parse(readFileSync(join(here, '..', 'e2e', 'fixtures', 'live.json'), 'utf8'));
const NOON = '2026-06-21T12:30:00+02:00';
const DESKTOP = { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 };
/** Klarer Sommertag ohne Schnee: Bäume grün, Schatten deutlich */
const clear = { ...live, weather: { ...live.weather, weatherCode: 0, snowing: false, snowfall: 0, snowDepth: 0, precipitation: 0, cloudCover: 10, visibility: 30_000 } };

/** Stelle: Knopf oder Adresse in der Suche (die Suche fliegt zum Haus) */
const PLACES = {
  bahnhof: { button: 'Bahnhof zeigen', zoomOut: 1, note: 'Bahnhof über den Knopf „Bahnhof zeigen“' },
  'st-michael': { address: 'ferdinand-wagner-straße 4', note: 'Stadtpfarrkirche St. Michael (Ferdinand-Wagner-Straße 4)' },
  friedhof: { address: 'holzheystraße 45', note: 'Friedhof an der Holzheystraße (Holzheystraße 45)' },
  singold: { address: 'bleichergasse 7', note: 'Singold westlich der Altstadt (Bleichergasse 7)' },
  wohnviertel: { address: 'altmühlstraße 6', note: 'Wohnviertel (Altmühlstraße 6)' },
};

async function serveLive(page, data) {
  const body = JSON.stringify(data);
  await page.route('**/api/live', (route) => route.fulfill({ contentType: 'application/json', body }));
  await page.route(`${base}/`, async (route) => {
    const response = await route.fetch();
    const html = (await response.text()).replace(/(<script type="application\/json" id="live-data">).*?(<\/script>)/s, (_, open, close) => `${open}${body.replace(/</g, '\\u003C')}${close}`);
    await route.fulfill({ response, body: html });
  });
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

async function shoot(browser, name, place) {
  const context = await browser.newContext({ ...DESKTOP, locale: 'de-DE', timezoneId: 'Europe/Berlin', serviceWorkers: 'block' });
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
  await page.clock.setFixedTime(new Date(NOON));
  await page.addInitScript(() => window.localStorage.setItem('singoldlive-quality', 'high'));
  await serveLive(page, clear);
  await page.goto(base);
  await page.locator('canvas[data-visible-ready]').waitFor({ state: 'attached', timeout: 120_000 });
  await settle(page, 3);
  if (place.button !== undefined) {
    await page.getByRole('button', { name: place.button }).click();
  } else {
    const opener = page.getByRole('button', { name: 'Suche öffnen' });
    if (await opener.isVisible()) {
      await opener.click();
    }
    await page.getByLabel('Adresse oder Ort suchen').fill(place.address);
    await page.getByRole('listbox', { name: 'Treffer' }).getByRole('option').first().click();
  }
  await page.waitForTimeout(5000);
  // Etwas weiter weg als der Blick aufs Haus, damit Bäume rundherum im Bild sind; Minus zoomt in Stufen heraus
  await page.locator('canvas').focus();
  await page.addStyleTag({ content: '#stadt-tasten { display: none !important; }' });
  for (let k = 0; k < (place.zoomOut ?? 2); k++) {
    await page.keyboard.press('-');
  }
  await page.waitForTimeout(2000);
  await settle(page, 3);
  const data = await page.locator('canvas').evaluate((element) => ({ ...element.dataset }));
  await page.screenshot({ path: join(out, `${name}.jpg`), type: 'jpeg', quality: 85 });
  await context.close();
  return { name, note: place.note, tiles: Number(data.tiles), target: data.target, distance: Number(data.distance), problems };
}

mkdirSync(out, { recursive: true });
const server = spawn('node', [join(here, '..', 'e2e', 'server.mjs')], { env: { ...process.env, E2E_PORT: String(port) }, stdio: ['ignore', 'ignore', 'inherit'] });
const results = [];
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
  for (const [name, place] of Object.entries(PLACES)) {
    if (only.length === 0 || only.includes(name)) {
      try {
        results.push(await shoot(browser, name, place));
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
