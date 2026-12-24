import { expect, test, type Page } from '@playwright/test';

/**
 * Wie schnell die Stadt da ist (Auftrag „Die Stadt ist sofort da“, docs/DECISIONS.md), damit das nicht wieder unbemerkt
 * langsamer wird. Läuft allein und nacheinander (npm run e2e:start, in make check und in der CI nach den übrigen
 * Tests): Neben anderen Tests schwankt die Zeit ohne Grafikkarte um das Mehrfache.
 *
 * Die Engine nennt am Canvas die Millisekunden seit dem Aufruf: data-visible-loaded (der Worker hat alle Kacheln im Bild
 * geliefert) und data-visible-ready (sie sind gezeichnet). Die Grenzen liegen zwischen heute und früher, im
 * Testbrowser ohne Grafikkarte (SwiftShader) gemessen:
 *   Desktop  geliefert 0,9 bis 3,3 s, gezeichnet 1,5 bis 3,3 s; früher gezeichnet ab 6,4 s
 *   Telefon  geliefert 0,7 bis 0,9 s, gezeichnet rund 1,0 s; früher gezeichnet ab 2,0 s
 * Auf einem langsameren Rechner der CI können die Grenzen zu eng sein; dann dort neu messen, nicht blind anheben.
 * Die genauen Zahlen, auch mit gedrosselter Leitung, misst scripts/start-measure.mjs.
 */
const LIMITS: Record<string, { loaded: number; ready: number }> = {
  'start-desktop': { loaded: 4000, ready: 5000 },
  'start-phone': { loaded: 1500, ready: 1700 },
};

// Bewusst ohne die feste Uhr aus ./support: Mit ihr zählt performance.now() nach dem zweiten Aufruf ab dem ersten
// weiter, die Engine meldete dann die Zeit beider Aufrufe zusammen (gemessen: 5,9 statt 2,2 s)
test.use({ trace: 'off' });

async function start(page: Page): Promise<{ loaded: number; ready: number; visible: string }> {
  await page.goto('/');
  const canvas = page.locator('canvas');
  await expect(canvas).toHaveAttribute('data-visible-ready', /^\d+$/, { timeout: 60_000 });
  return {
    loaded: Number(await canvas.getAttribute('data-visible-loaded')),
    ready: Number(await canvas.getAttribute('data-visible-ready')),
    visible: (await canvas.getAttribute('data-visible')) ?? '',
  };
}

test('hat alle Kacheln im Bild in der Zeit', async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  const limits = LIMITS[testInfo.project.name];
  if (limits === undefined) {
    throw new Error(`no limits for project ${testInfo.project.name}`);
  }
  // Erster Aufruf wärmt Browser und Grafik auf; gemessen wird der zweite, wie ein Besuch in einem laufenden Browser
  await start(page);
  const { loaded, ready, visible } = await start(page);
  const text = `${testInfo.project.name}: data-visible-loaded ${loaded} ms, data-visible-ready ${ready} ms, im Bild ${visible}`;
  console.log(text);
  testInfo.annotations.push({ type: 'start', description: text });
  expect(loaded).toBeGreaterThan(0);
  expect(loaded).toBeLessThan(limits.loaded);
  expect(ready).toBeLessThan(limits.ready);
});
