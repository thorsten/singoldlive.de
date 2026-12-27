// Start gepaart messen (Auftrag data/raw/baeume/AUFTRAG.md, docs/DECISIONS.md): zwei Stände abwechselnd Lauf für Lauf,
// zwei Testserver gleichzeitig, damit wechselnde Last des Rechners beide gleich trifft. Je Lauf data-visible-ready und
// die Zeit des Hauptthreads bis dahin (Chrome: Performance.getMetrics, TaskDuration). Ausgabe JSON auf stdout.
//
// Aufruf in frontend/:  BEFORE_DIR=/tmp/main/frontend BEFORE_BUILD=/tmp/build-main AFTER_BUILD=/tmp/build \
//   PAIRS=20 DEVICES=desktop,phone node scripts/start-paired.mjs
// Jeder Stand braucht seinen eigenen Checkout (e2e/server.mjs liefert public/ daneben aus) und einen Vite-Build.
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
const SIDES = [
  { name: 'vorher', dir: process.env.BEFORE_DIR, build: process.env.BEFORE_BUILD, port: 4501 },
  { name: 'nachher', dir: new URL('..', import.meta.url).pathname.replace(/\/$/, ''), build: process.env.AFTER_BUILD, port: 4502 },
];
const DEVICES = {
  desktop: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 },
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};
const pairs = Number(process.env.PAIRS ?? 15);
const servers = SIDES.map((s) => spawn('node', [`${s.dir}/e2e/server.mjs`], { env: { ...process.env, E2E_PORT: String(s.port), E2E_BUILD: s.build }, stdio: 'ignore' }));
process.on('exit', () => servers.forEach((s) => s.kill()));
for (const s of SIDES) for (let k = 0; k < 50; k++) { try { if ((await fetch(`http://127.0.0.1:${s.port}/robots.txt`)).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
const browser = await chromium.launch({ args: ['--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'], ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
async function run(side, device) {
  const context = await browser.newContext({ ...device, locale: 'de-DE', timezoneId: 'Europe/Berlin', serviceWorkers: 'block' });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable');
  await page.goto(`http://127.0.0.1:${side.port}/`);
  await page.locator('canvas[data-visible-ready]').waitFor({ state: 'attached', timeout: 120_000 });
  const metrics = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
  const ready = Number(await page.locator('canvas').getAttribute('data-visible-ready'));
  await context.close();
  return { ready, task: Math.round(metrics.TaskDuration * 1000) };
}
const out = {};
for (const [dev, device] of Object.entries(DEVICES).filter(([n]) => (process.env.DEVICES ?? n).split(',').includes(n))) {
  out[dev] = [];
  for (let k = 0; k < pairs; k++) {
    const order = k % 2 === 0 ? SIDES : [...SIDES].reverse();
    const r = {};
    for (const s of order) r[s.name] = await run(s, device);
    out[dev].push(r);
  }
}
await browser.close();
console.log(JSON.stringify(out));
process.exit(0);
