// Schilder messen (Auftrag data/raw/schilder/AUFTRAG.md, docs/DECISIONS.md): wann alle Kacheln im Bild gezeichnet sind
// (data-visible-ready) und wie viele Bilder je Sekunde die Stadt zeichnet, während die Kamera langsam dreht. Gezählt
// werden gezeichnete Bilder (die Engine schreibt je Bild data-distance), nicht Aufrufe von requestAnimationFrame.
//
// Aufruf in frontend/, nach einem Build:  MEASURE_BUILD=/tmp/e2e-build node scripts/signs-measure.mjs
//   MEASURE_RUNS    Läufe je Gerät (Standard 3), genannt wird der mittlere
//   MEASURE_SHOTS   Verzeichnis für je ein Bild der Startansicht
//   MEASURE_PORT    Port des Testservers (Standard 4381)
//   CHROME_PATH     Chromium des Systems statt des von Playwright geladenen
//
// Grenze: Ohne Grafikkarte (SwiftShader) rechnet die CPU jedes Bild; die Zahlen taugen nur zum Vergleich zweier Stände
// auf demselben Rechner.
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.MEASURE_PORT ?? 4381);
const base = `http://127.0.0.1:${port}`;
const runs = Number(process.env.MEASURE_RUNS ?? 3);
const shots = process.env.MEASURE_SHOTS ?? null;
const DEVICES = {
  desktop: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 },
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};

const server = spawn('node', [join(here, '..', 'e2e', 'server.mjs')], {
  env: { ...process.env, E2E_PORT: String(port), ...(process.env.MEASURE_BUILD ? { E2E_BUILD: process.env.MEASURE_BUILD } : {}) },
  stdio: 'ignore',
});
const stop = () => server.kill();
process.on('exit', stop);

async function waitForServer() {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    try {
      if ((await fetch(`${base}/robots.txt`)).ok) return;
    } catch {
      // noch nicht da
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error('Testserver antwortet nicht');
}

const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

async function run(browser, name, device, index) {
  const context = await browser.newContext({ ...device, locale: 'de-DE', timezoneId: 'Europe/Berlin', serviceWorkers: 'block' });
  const page = await context.newPage();
  await page.goto(base);
  const canvas = page.locator('canvas[data-visible-ready]');
  await canvas.waitFor({ state: 'attached', timeout: 120_000 });
  const ready = Number(await canvas.getAttribute('data-visible-ready'));
  await page.waitForTimeout(1500);
  if (shots !== null && index === 0) {
    mkdirSync(shots, { recursive: true });
    await page.screenshot({ path: join(shots, `${name}-start.png`) });
  }
  // Bilder zählen, während die Kamera fünf Sekunden lang in kleinen Schritten dreht (Umschalt und Ziehen)
  await page.evaluate(() => {
    const target = document.querySelector('canvas[data-visible-ready]');
    window.__frames = 0;
    new MutationObserver((records) => {
      window.__frames += records.length;
    }).observe(target, { attributes: true, attributeFilter: ['data-distance'] });
  });
  const { width, height } = device.viewport;
  const y = Math.round(height * 0.5);
  let x = Math.round(width * 0.6);
  await page.keyboard.down('Shift');
  await page.mouse.move(x, y);
  await page.mouse.down();
  const before = await page.evaluate(() => window.__frames);
  const start = Date.now();
  while (Date.now() - start < 5000) {
    x += 1;
    await page.mouse.move(x, y);
    await page.waitForTimeout(16);
  }
  const seconds = (Date.now() - start) / 1000;
  const frames = (await page.evaluate(() => window.__frames)) - before;
  await page.mouse.up();
  await page.keyboard.up('Shift');
  await context.close();
  return { ready, fps: frames / seconds };
}

await waitForServer();
const browser = await chromium.launch({
  args: ['--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
});
for (const [name, device] of Object.entries(DEVICES)) {
  const results = [];
  for (let index = 0; index < runs; index += 1) {
    results.push(await run(browser, name, device, index));
  }
  console.log(
    `${name}: data-visible-ready ${median(results.map((r) => r.ready))} ms (${results.map((r) => r.ready).join(', ')}), Bildrate beim Drehen ${median(results.map((r) => r.fps)).toFixed(1)} (${results.map((r) => r.fps.toFixed(1)).join(', ')})`,
  );
}
await browser.close();
stop();
