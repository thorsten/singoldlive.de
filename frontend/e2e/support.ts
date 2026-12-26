import { expect, test as base } from '@playwright/test';

/** Feste Uhr für reproduzierbare Tests */
// Zeitpunkt der Antworten in e2e/fixtures
export const NOW = new Date('2026-12-21T19:15:00+01:00');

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
      await use(problems);
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
export type { Page } from '@playwright/test';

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
