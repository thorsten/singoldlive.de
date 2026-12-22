// App-Icons für die PWA aus dem Logo in public/favicon.svg (Vorlage Singoldtakt: frontend/scripts/icons.mjs).
// icon-192.png und icon-512.png mit Rundung wie das Favicon; icon-maskable-512.png und apple-touch-icon.png randlos,
// das Motiv in der inneren Sicherheitszone, weil Android und iOS selbst zuschneiden.
// Aufruf in frontend/: node scripts/icons.mjs   (Chromium über CHROME_PATH, sonst das von Playwright)
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const publicDir = join(here, '..', '..', 'public');
const favicon = readFileSync(join(publicDir, 'favicon.svg'), 'utf8');
// Das Motiv ohne den gerundeten Hintergrund
const motif = favicon.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '').replace(/<rect[^>]*\/>/, '');

const rounded = favicon;
/** Randlos: Hintergrund über die ganze Fläche, Motiv um padding Einheiten eingerückt (Logo ist 34 Einheiten breit) */
const fullBleed = (padding) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-padding} ${-padding} ${34 + 2 * padding} ${34 + 2 * padding}">` +
  `<rect x="${-padding}" y="${-padding}" width="${34 + 2 * padding}" height="${34 + 2 * padding}" fill="#1B2A5E"/>${motif}</svg>`;

const ICONS = [
  ['icon-192.png', 192, rounded],
  ['icon-512.png', 512, rounded],
  // Sicherheitszone für maskable: innere 80 %, also 34 / 0.8 ≈ 42.5 Einheiten
  ['icon-maskable-512.png', 512, fullBleed(4.25)],
  ['apple-touch-icon.png', 180, fullBleed(2)],
];

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
for (const [file, size, svg] of ICONS) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(
    `<!DOCTYPE html><html><head><style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style></head><body>${svg}</body></html>`,
  );
  await page.screenshot({ path: join(publicDir, file), omitBackground: true });
  await page.close();
  console.log(`geschrieben: public/${file}`);
}
await browser.close();
