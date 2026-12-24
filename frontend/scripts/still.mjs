// Standbilder der Stadt (docs/PLAN.md Abschnitt 7): public/city/still.webp für Browser ohne WebGL und als Bild über der
// ladenden Stadt am Desktop, public/city/still-phone.webp für das Telefon hochkant (engine/startStill.ts). Zeichnet die
// Startansicht mit der eigenen Engine an einem Sommervormittag, ohne Live-Daten (kein Schnee), Qualität hoch.
// Läuft im Workflow build-city.yml nach den Kacheln; von Hand in frontend/: npm run still
// Voraussetzung: Vite-Build in E2E_BUILD (Standard e2e/.build). Chromium über CHROME_PATH, sonst das von Playwright.
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.STILL_PORT ?? 4373);
// Anderes Verzeichnis über STILL_DIR, um die Bilder zu prüfen, ohne public/city anzufassen
const targetDir = process.env.STILL_DIR ?? join(here, '..', '..', 'public', 'city');
// Formate der Bilder; engine/startStill.ts (STILLS) und CityView.tsx nennen dieselben Maße. Das hohe Bild ist so
// schmal, dass die Kamera den größten Abstand des Telefons nimmt (fitDistance, Faktor 1,9); schmalere Telefone
// schneiden nur die Seiten ab.
const STILLS = [
  { file: 'still.webp', width: 1600, height: 680, quality: 0.6 },
  { file: 'still-phone.webp', width: 720, height: 1096, quality: 0.7 },
];
const base = `http://127.0.0.1:${port}`;

const server = spawn('node', [join(here, '..', 'e2e', 'server.mjs')], {
  env: { ...process.env, E2E_PORT: String(port) },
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

let browser;
try {
  await waitForServer();
  browser = await chromium.launch({
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-dev-shm-usage'],
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
  });
  for (const shot of STILLS) {
    const { width: WIDTH, height: HEIGHT } = shot;
    const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1, locale: 'de-DE', timezoneId: 'Europe/Berlin' });
    // Ohne Live-Daten: keine Schneedecke, nichts, was wie ein Messwert aussieht. Der Testserver bettet sie auch ins HTML
    // ein (id="live-data", mit Schnee aus der Fixture); die fliegen hier raus.
    await page.route('**/api/**', (route) => route.abort());
    await page.route(`${base}/`, async (route) => {
      const response = await route.fetch();
      const html = (await response.text()).replace(/<script type="application\/json" id="live-data">.*?<\/script>/s, '');
      await route.fulfill({ response, body: html });
    });
    await page.clock.setFixedTime(new Date('2026-06-21T10:30:00+02:00'));
    await page.goto(base);

    const canvas = page.locator('canvas');
    await canvas.waitFor();
    await page.getByRole('combobox', { name: 'Bildqualität' }).selectOption('high');
    // Fertig, wenn einige Sekunden lang keine Kachel mehr dazukommt
    let last = -1;
    let still = 0;
    for (let k = 0; k < 240 && still < 8; k++) {
      await page.waitForTimeout(500);
      const tiles = Number((await canvas.getAttribute('data-tiles')) ?? 0);
      still = tiles > 0 && tiles === last ? still + 1 : 0;
      last = tiles;
    }
    if (last <= 0) {
      throw new Error('keine Kacheln geladen (WebGL?)');
    }
    // Nur die Stadt: Die Bühne füllt den Bildschirm, Überschrift, Knöpfe und Schilder liegen über dem Canvas. Unsichtbar
    // statt entfernt, damit sich am Layout nichts ändert; unabhängig davon, wie die Seite verschachtelt ist.
    await page.addStyleTag({ content: 'body * { visibility: hidden !important; } canvas { visibility: visible !important; }' });
    await page.waitForTimeout(1500);
    await canvas.scrollIntoViewIfNeeded();
    const box = await canvas.boundingBox();
    if (box === null) {
      throw new Error('canvas without box');
    }
    if (Math.round(box.width) !== WIDTH || Math.round(box.height) !== HEIGHT) {
      throw new Error(`canvas is ${Math.round(box.width)} × ${Math.round(box.height)}, expected ${WIDTH} × ${HEIGHT}`);
    }
    const png = await page.screenshot({ clip: box });
    // WebP kodiert der Browser selbst, ohne weiteres Paket
    const webp = await page.evaluate(async ([base64, quality]) => {
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      canvas.getContext('2d').drawImage(bitmap, 0, 0);
      const blob = await canvas.convertToBlob({ type: 'image/webp', quality });
      const out = new Uint8Array(await blob.arrayBuffer());
      let text = '';
      for (const byte of out) text += String.fromCharCode(byte);
      return btoa(text);
    }, [png.toString('base64'), shot.quality]);
    const buffer = Buffer.from(webp, 'base64');
    const target = join(targetDir, shot.file);
    writeFileSync(target, buffer);
    await page.close();
    console.log(`geschrieben: ${target} (${Math.round(box.width)} × ${Math.round(box.height)}, ${Math.round(buffer.length / 1024)} kB, ${last} Kacheln)`);
  }
} finally {
  await browser?.close();
  server.kill();
}
