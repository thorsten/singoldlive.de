// „Wann habe ich Sonne?“ messen (Auftrag data/raw/sonne/AUFTRAG.md, docs/DECISIONS.md): wie lange ein Tag auf einem
// mittleren Telefon rechnet. Der Baustein des Workers aus dem Produktions-Build läuft dafür im Hauptfaden einer leeren
// Seite, weil die DevTools nur diesen bremsen (Emulation.setCPUThrottlingRate); gerechnet wird derselbe Code mit
// denselben Dateien der Stadt. Je Stelle: erster Tag (Kacheln holen und aufbereiten, dann rechnen) und ein zweiter Tag
// (Kacheln sind da).
//
// Aufruf in frontend/, nach einem Build:  MEASURE_BUILD=/tmp/e2e-build node scripts/sun-measure.mjs
//   MEASURE_CPU   Bremsfaktoren, mit Komma getrennt (Standard 1,4,6; 4 entspricht Lighthouse mobil)
//   CHROME_PATH   Chromium des Systems statt des von Playwright geladenen
//
// Grenzen: Die Dateien kommen vom Testserver auf demselben Rechner, ohne Leitung; im Browser liegen die meisten nach
// dem Start der Stadt ohnehin im Cache.
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.MEASURE_PORT ?? 4379);
const base = `http://127.0.0.1:${port}`;
const build = process.env.MEASURE_BUILD ?? join(here, '..', 'e2e', '.build');
const rates = (process.env.MEASURE_CPU ?? '1,4,6').split(',').map(Number);
const entry = readdirSync(join(build, 'assets')).find((name) => /^sunWorker\.entry-.*\.js$/.test(name));
if (entry === undefined) {
  throw new Error(`no sunWorker.entry-*.js in ${build}/assets`);
}

// Stellen am Boden (Koordinaten der Stadt in Metern, Höhe des Geländes aus scripts/sun-samples.test.ts)
const SPOTS = [
  { label: 'Ortsmitte, bei der Sankt-Ulrich-Grundschule', x: -72.2, y: 7.5, z: -222.9 },
  { label: 'Seniorenfitnessplatz, im Südwesten', x: -1666.8, y: 0.8, z: 779.0 },
];

async function waitForServer(url) {
  for (let k = 0; k < 100; k++) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      // noch nicht da
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`server not reachable: ${url}`);
}

const server = spawn('node', [join(here, '..', 'e2e', 'server.mjs')], {
  env: { ...process.env, E2E_PORT: String(port), E2E_BUILD: build },
  stdio: ['ignore', 'ignore', 'inherit'],
});
let browser;
try {
  await waitForServer(`${base}/robots.txt`);
  browser = await chromium.launch({ args: ['--disable-dev-shm-usage'], ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
  console.log('Zeiten in ms: gesamt (davon Kacheln holen und aufbereiten + Tag rechnen), Kacheln');
  for (const rate of rates) {
    for (const spot of SPOTS) {
      // Je Messung ein frischer Browser-Kontext: kein Cache, der Baustein baut alles neu auf
      const context = await browser.newContext();
      const page = await context.newPage();
      await page.goto(`${base}/robots.txt`);
      const session = await context.newCDPSession(page);
      await session.send('Emulation.setCPUThrottlingRate', { rate });
      const result = await page.evaluate(
        async ({ url, at }) => {
          const answers = [];
          let done = () => undefined;
          // Der Baustein antwortet mit self.postMessage; im Hauptfaden fängt die Seite das ab
          self.postMessage = (message) => {
            answers.push(message);
            done();
          };
          const started = performance.now();
          await import(url);
          const imported = performance.now() - started;
          const ask = async (id, date) => {
            const from = performance.now();
            const answered = new Promise((resolve) => {
              done = resolve;
            });
            self.onmessage({ data: { id, spot: { ...at, normal: { x: 0, y: 1, z: 0 }, kind: 'ground' }, date } });
            await answered;
            const answer = answers[answers.length - 1];
            return { total: performance.now() - from, ok: answer.ok, load: answer.loadMs, compute: answer.computeMs, tiles: answer.tiles };
          };
          const first = await ask(1, { year: 2027, month: 6, day: 21 });
          const second = await ask(2, { year: 2027, month: 12, day: 21 });
          return { imported, first, second };
        },
        { url: `/build/assets/${entry}`, at: { x: spot.x, y: spot.y, z: spot.z } },
      );
      const show = (run) => (run.ok ? `${Math.round(run.total)} (${Math.round(run.load)} + ${Math.round(run.compute)}), ${run.tiles} Kacheln` : 'Fehler');
      console.log(`CPU ÷ ${rate}, ${spot.label}: Baustein laden ${Math.round(result.imported)} | 21. Juni ${show(result.first)} | 21. Dezember ${show(result.second)}`);
      await context.close();
    }
  }
} finally {
  await browser?.close();
  server.kill();
}
