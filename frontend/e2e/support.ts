import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test as base } from '@playwright/test';
import type { LiveResponse } from '../src/api/types';

/** Feste Uhr für reproduzierbare Tests: Zeitpunkt der Antworten in e2e/fixtures (Dienstag, 22.12.2026, 18:17 Uhr) */
export const NOW = new Date('2026-12-22T18:17:00+01:00');

/**
 * Jede Seite läuft mit fester Uhr und sammelt Fehler: Ausnahmen im Skript, console.error und fehlgeschlagene Anfragen
 * an die eigene Adresse lassen den Test scheitern.
 */
export const test = base.extend<{ problems: string[] }>({
  problems: [
    async ({ page }, use) => {
      const problems: string[] = [];
      page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
      page.on('console', (message) => {
        if (message.type() === 'error') {
          problems.push(`console: ${message.text()}`);
        }
      });
      page.on('response', (response) => {
        if (response.status() >= 400) {
          problems.push(`${response.status()} ${response.url()}`);
        }
      });
      await page.clock.setFixedTime(NOW);
      // React ersetzt das erste HTML erst, wenn der Browser es als gezeichnet gemeldet hat (src/lib/firstHtml.ts). Wer
      // vorher tippt oder den Fokus setzt, trifft Elemente, die gleich verschwinden; deshalb wartet jeder Aufruf darauf.
      const replaced = () => page.locator('[data-first-html]').waitFor({ state: 'detached' });
      const goto = page.goto.bind(page);
      const reload = page.reload.bind(page);
      page.goto = async (...args) => {
        const response = await goto(...args);
        await replaced();
        return response;
      };
      page.reload = async (...args) => {
        const response = await reload(...args);
        await replaced();
        return response;
      };
      await use(problems);
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});

/**
 * Jeder Test läuft im Projekt desktop. Mit PHONE läuft er auch im Projekt mobile (Pixel 7): für Aussagen, bei denen die
 * Breite etwas ändert (Kopf, Suche hinter der Lupe, Blatt statt Karte, Tippflächen, Platz für Schilder). Was nur die
 * Engine, Daten oder das Netz prüft, läuft einmal. PHONE_ONLY läuft nur am Telefon.
 */
export const PHONE = { tag: '@phone' };
export const PHONE_ONLY = { tag: ['@phone', '@phone-only'] };

export { expect };
export type { Page } from '@playwright/test';

const fixtureFile = (file: string): string => readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'fixtures', file), 'utf8');

/** Andere Live-Daten als die des Testservers: im ersten HTML (id="live-data") und unter /api/live */
export async function serveLive(page: import('@playwright/test').Page, data: LiveResponse) {
  const body = JSON.stringify(data);
  await page.route('**/api/live', (route) => route.fulfill({ contentType: 'application/json', body }));
  await page.route('/', async (route) => {
    const response = await route.fetch();
    const html = (await response.text()).replace(
      /(<script type="application\/json" id="live-data">).*?(<\/script>)/s,
      (_, open: string, close: string) => `${open}${body.replace(/</g, '\\u003C')}${close}`,
    );
    await route.fulfill({ response, body: html });
  });
}

/**
 * Die abgewandelten Antworten statt der echten (e2e/fixtures/README.md): Schneefall mit 4 cm Schnee, der RE nach Kempten
 * sieben Minuten zu spät, ein Standort voll belegt. Keine echten Antworten der Quellen; wer das aufruft, sagt es im Test.
 * Die Überschrift im ersten HTML des Testservers bleibt bis zum Start von React die echte.
 */
export async function serveAltered(page: import('@playwright/test').Page): Promise<LiveResponse> {
  const live = { ...(JSON.parse(fixtureFile('live-altered.json')) as LiveResponse), generatedAt: NOW.toISOString() };
  await serveLive(page, live);
  await page.route('**/api/events', (route) => route.fulfill({ contentType: 'application/json', body: fixtureFile('events-altered.json') }));
  return live;
}

/** Öffnet das Menü oben rechts (Seiten, Link zu den Quellen, Hinweis) und gibt seine Tafel zurück; eine Fußzeile gibt es nicht */
export async function openMenu(page: import('@playwright/test').Page) {
  await page.getByRole('button', { name: 'Menü öffnen' }).click();
  return page.getByRole('navigation', { name: 'Weitere Seiten' }).locator('..');
}

/** Das Suchfeld der Startseite; auf dem Telefon klappt es erst mit der Lupe auf */
export async function searchField(page: import('@playwright/test').Page) {
  const open = page.getByRole('button', { name: 'Suche öffnen' });
  if (await open.isVisible()) {
    await open.click();
  }
  return page.getByLabel('Adresse oder Ort suchen');
}

/**
 * Mitte des freien Teils der Stadt (zwischen Kopf, Karte oder Blatt und Werten): Dort liegt ein gewähltes Haus, dort
 * wählt die Eingabetaste. Die Engine schreibt die verdeckten Ränder an das Canvas (data-insets: oben, rechts, unten, links).
 */
export async function freeCentre(page: import('@playwright/test').Page): Promise<{ x: number; y: number }> {
  const canvas = page.locator('canvas');
  const box = await canvas.boundingBox();
  if (box === null) {
    throw new Error('canvas without box');
  }
  const [top = 0, right = 0, bottom = 0, left = 0] = ((await canvas.getAttribute('data-insets')) ?? '0,0,0,0').split(',').map(Number);
  return { x: box.x + (left + box.width - right) / 2, y: box.y + (top + box.height - bottom) / 2 };
}

/**
 * Wartet, bis die Engine wirklich gezeichnet hat: mindestens `ms` Millisekunden und mindestens drei Bilder. Feste
 * Wartezeiten reichen unter Last nicht (CI mit SwiftShader): Dann zeichnet die Seite nur wenige Bilder je Sekunde, die
 * Schilder stehen noch an der alten Stelle, und ein Test, der danach die nächste Taste wählt, schießt übers Ziel hinaus.
 */
export async function settle(page: import('@playwright/test').Page, ms: number): Promise<void> {
  await page.evaluate(
    (wait) =>
      new Promise<void>((resolve) => {
        const start = performance.now();
        let frames = 0;
        const tick = (time: number) => {
          frames += 1;
          if (frames >= 3 && time - start >= wait) {
            resolve();
          } else {
            requestAnimationFrame(tick);
          }
        };
        requestAnimationFrame(tick);
      }),
    ms,
  );
}

/**
 * Wartet auf einen Zustand statt auf die Uhr: Die Engine schreibt data-rest="1" ans Canvas, sobald die Kamera steht
 * (kein Flug, kein Nachlauf) und keine Kachel mehr lädt oder aufs Einfügen wartet. Fertig ist das Bild, wenn das `hold`
 * Millisekunden und mindestens drei Bilder lang so bleibt: Ein Flug beginnt erst im Bild nach dem Klick, und die
 * Schilder setzen sich alle 100 ms neu und blenden 160 ms über.
 * Vorher standen hier feste Wartezeiten (1,5 bis 12 s). Sie waren allein zu lang und unter Last zu kurz: Ohne
 * Grafikkarte dauert derselbe Flug neben anderen Tests ein Mehrfaches.
 *
 * turning: true lässt auch data-rest="turning" gelten (Flug zu Ende, Kacheln da, die Steuerung meldet aber weiter
 * Bewegung). Nur für den Blick auf eine Route in schmalen Fenstern: Dort steht die Kamera an der Obergrenze von
 * 7 500 m und kommt nie zur Ruhe (offener Punkt in docs/DECISIONS.md, „Prüfen schneller“). Die festen Wartezeiten
 * hatten das verdeckt.
 */
export async function atRest(page: import('@playwright/test').Page, options: { hold?: number; timeout?: number; turning?: boolean } = {}): Promise<void> {
  const { hold = 500, timeout = 45_000, turning = false } = options;
  const state = await page.evaluate(
    ([wait, limit, alsoTurning]) =>
      new Promise<string>((resolve) => {
        const canvas = document.querySelector('canvas');
        const begun = performance.now();
        let since: number | null = null;
        let frames = 0;
        const tick = (time: number) => {
          const rest = canvas?.dataset['rest'];
          if (rest === '1' || (alsoTurning && rest === 'turning')) {
            since ??= time;
            frames += 1;
            if (frames >= 3 && time - since >= wait) {
              resolve('rest');
              return;
            }
          } else {
            since = null;
            frames = 0;
          }
          if (time - begun > limit) {
            resolve(`data-rest="${rest ?? 'kein Canvas'}", data-tiles="${canvas?.dataset['tiles'] ?? ''}", data-distance="${canvas?.dataset['distance'] ?? ''}"`);
            return;
          }
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
    [hold, timeout, turning] as const,
  );
  expect(state, `Das Bild kommt in ${timeout / 1000} s nicht zur Ruhe`).toBe('rest');
}
