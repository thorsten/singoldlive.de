import { expect, test, type Page } from '@playwright/test';

/**
 * Wie schnell die Stadt da ist (Auftrag „Die Stadt ist sofort da“, docs/DECISIONS.md), damit das nicht wieder unbemerkt
 * langsamer wird. Läuft allein und nacheinander (npm run e2e:start, in make check und in der CI nach den übrigen
 * Tests): Neben anderen Tests schwankt die Zeit ohne Grafikkarte um das Mehrfache.
 *
 * Die Engine nennt am Canvas die Millisekunden seit dem Aufruf: data-visible-loaded (der Worker hat alle Kacheln im Bild
 * geliefert) und data-visible-ready (sie sind gezeichnet). Die Grenzen liegen zwischen heute und früher, im
 * Testbrowser ohne Grafikkarte (SwiftShader) gemessen:
 *   Desktop  gezeichnet nach 1,7 bis 2,0 s; früher 5,8 s
 *   Telefon  gezeichnet nach 0,7 bis 1,1 s; früher 2,5 s
 * Auf einem langsameren Rechner der CI können die Grenzen zu eng sein; dann dort neu messen, nicht blind anheben.
 * Die genauen Zahlen, auch mit gedrosselter Leitung, misst scripts/start-measure.mjs.
 */
const LIMITS: Record<string, { loaded: number; ready: number }> = {
  'start-desktop': { loaded: 3000, ready: 4000 },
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
  test.setTimeout(240_000);
  const limits = LIMITS[testInfo.project.name];
  if (limits === undefined) {
    throw new Error(`no limits for project ${testInfo.project.name}`);
  }
  // Erster Aufruf wärmt Browser und Grafik auf. Danach fünf Aufrufe, es zählt der schnellste: Ohne Grafikkarte dauert
  // ein einzelnes Bild beim Start 0,7 s und mehr, data-visible-ready ist deshalb auf ganze Bilder gerastet. Reicht ein
  // Bild, steht die Stadt am Telefon nach etwa 0,7 s, braucht es ein zweites, nach 1,5 s und mehr (gemessen am
  // 28.12.2026, docs/DECISIONS.md); mit drei Aufrufen traf ein Lauf dreimal das zweite Bild. Ein echter Rückschritt
  // macht alle fünf langsam
  await start(page);
  const tries = [await start(page), await start(page), await start(page), await start(page), await start(page)];
  const { loaded, ready, visible } = tries.reduce((best, next) => (next.ready < best.ready ? next : best));
  console.log(`${testInfo.project.name}, alle Aufrufe (loaded/ready in ms): ${tries.map((next) => `${next.loaded}/${next.ready}`).join(' ')}`);
  const text = `${testInfo.project.name}: data-visible-loaded ${loaded} ms, data-visible-ready ${ready} ms, im Bild ${visible}`;
  console.log(text);
  testInfo.annotations.push({ type: 'start', description: text });
  expect(loaded).toBeGreaterThan(0);
  expect(loaded).toBeLessThan(limits.loaded);
  expect(ready).toBeLessThan(limits.ready);
});
