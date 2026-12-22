// Vorschaubild für geteilte Links (public/og-image.png, 1200 × 630). Ohne Zahlen, damit es nicht veraltet.
// Aufruf in frontend/: node scripts/og-image.mjs   (Chromium über CHROME_PATH, sonst das von Playwright)
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const font = (path) => readFileSync(join(here, '..', 'node_modules', '@fontsource', path)).toString('base64');
const prompt = font('prompt/files/prompt-latin-700-normal.woff2');
const promptRegular = font('prompt/files/prompt-latin-400-normal.woff2');
const nunito = font('nunito-sans/files/nunito-sans-latin-400-normal.woff2');

const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
@font-face { font-family: Prompt; font-weight: 400; src: url(data:font/woff2;base64,${promptRegular}) format('woff2'); }
@font-face { font-family: Prompt; font-weight: 700; src: url(data:font/woff2;base64,${prompt}) format('woff2'); }
@font-face { font-family: Nunito; font-weight: 400; src: url(data:font/woff2;base64,${nunito}) format('woff2'); }
html, body { margin: 0; }
body { width: 1200px; height: 630px; background: #1b2a5e; color: #fff; font-family: Nunito; display: flex; flex-direction: column; justify-content: space-between; box-sizing: border-box; padding: 72px 80px; }
.logo { display: flex; align-items: center; gap: 18px; font-family: Prompt; font-weight: 400; font-size: 56px; }
h1 { font-family: Prompt; font-size: 76px; line-height: 1.08; margin: 0; max-width: 1040px; }
h1 em { font-style: normal; color: #abc950; }
.foot { display: flex; justify-content: space-between; font-size: 30px; color: #c2cbe6; }
.band { position: absolute; left: 0; right: 0; bottom: 0; height: 16px; background: #abc950; }
</style></head><body>
<div class="logo"><svg width="44" height="44" viewBox="0 0 18 18"><rect x="1" y="9" width="5" height="8" fill="#abc950"/><path d="M7 17V6l4-4 4 4v11z" fill="#abc950"/></svg><span>Singold<b>Live</b></span></div>
<h1>Schwabmünchen, <em>live</em> in 3D.</h1>
<div class="foot"><span>Züge, Solarstrom, Ladesäulen und Wetter, wie sie gerade sind</span><span>singoldlive.de</span></div>
<div class="band"></div>
</body></html>`;

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(html);
await page.evaluate(() => document.fonts.ready);
const target = join(here, '..', '..', 'public', 'og-image.png');
await page.screenshot({ path: target });
await browser.close();
console.log(`geschrieben: ${target}`);
