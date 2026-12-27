import { expect, PHONE, test } from './support';

/**
 * Wie viele Kacheln in der Szene waren, als der Worker alle Kacheln im Bild geliefert hatte, und ob das Standbild davor
 * zu sehen war. Gezählt wird beim Liefern, nicht beim Zeichnen: Ohne Grafikkarte dauert ein Bild bis zu einer Sekunde,
 * in der die Engine weiter einfügt, und beim nächsten gezeichneten Bild ist dann schon die halbe Stadt da.
 * Die Seite schreibt es selbst mit: Von außen abgefragt wäre der Augenblick vorbei.
 */
interface StartLog {
  tilesAtLoaded: number | null;
  still: string[];
}

/** So viele Kacheln dürfen über die im Bild hinaus schon da sein: die gleichzeitig unterwegs sind, mit Luft */
const AHEAD = 24;

/**
 * Start der Stadt (Auftrag „Die Stadt ist sofort da“, docs/DECISIONS.md): Das Standbild liegt über der ladenden Stadt
 * und geht, sobald die Kacheln im Bild gezeichnet sind; die kommen zuerst. Die Engine nennt den Zeitpunkt in
 * data-visible-ready (Millisekunden seit dem Aufruf). Vor dem Umbau kamen die Kacheln im Bild zuletzt (am Desktop erst
 * mit der 70. von 88). Wie lange das dauern darf, prüft e2e/start-timing.spec.ts in einem eigenen Lauf: Neben anderen
 * Tests schwankt die Zeit ohne Grafikkarte um das Mehrfache.
 */
test('hat die Kacheln im Bild zuerst da und zeigt bis dahin das Standbild', PHONE, async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => {
    const log: StartLog = { tilesAtLoaded: null, still: [] };
    (window as unknown as { startLog: StartLog }).startLog = log;
    new MutationObserver(() => {
      const state = document.querySelector('[data-start-still]')?.getAttribute('data-start-still') ?? 'gone';
      if (log.still.at(-1) !== state) {
        log.still.push(state);
      }
      const canvas = document.querySelector('canvas');
      if (log.tilesAtLoaded === null && canvas?.dataset['visibleLoaded'] !== undefined) {
        log.tilesAtLoaded = Number(canvas.dataset['tiles'] ?? 0);
      }
    }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-start-still', 'data-visible-loaded', 'data-tiles'] });
  });
  // Die Kacheln kommen erst, wenn das Standbild steht. Sonst entscheidet unter Last der Zufall, wer zuerst da ist:
  // Am 27.12.2026 war die Stadt im überlasteten Container vor dem Bild gezeichnet, das Standbild ging von „loading“
  // gleich zu „fading“, und „shown“ fehlte. Die Reihenfolge der Kacheln untereinander bleibt, wie die Engine sie anfragt.
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(/\/city\/(lod2|osm)\/x-?\d+z-?\d+\.bin$/, async (route) => {
    await held;
    await route.continue();
  });
  await page.goto('/');
  await expect(page.locator('[data-start-still]')).toHaveAttribute('data-start-still', 'shown', { timeout: 60_000 });
  release();
  const canvas = page.locator('canvas');
  await expect(canvas).toHaveAttribute('data-visible-ready', /^\d+$/, { timeout: 60_000 });

  const ready = Number(await canvas.getAttribute('data-visible-ready'));
  const loaded = Number(await canvas.getAttribute('data-visible-loaded'));
  const [have, total] = ((await canvas.getAttribute('data-visible')) ?? '').split('/').map(Number);
  testInfo.annotations.push({ type: 'data-visible-ready', description: `${ready} ms (vom Worker geliefert nach ${loaded} ms), ${total} Kacheln im Bild` });
  expect(total).toBeGreaterThan(3);
  expect(have).toBe(total);
  expect(ready).toBeGreaterThan(0);
  expect(loaded).toBeLessThanOrEqual(ready);

  const log = await page.evaluate(() => (window as unknown as { startLog: StartLog }).startLog);
  // Reihenfolge: Als die Kacheln im Bild geliefert waren, fehlte vom Rest der Stadt noch das meiste
  expect(log.tilesAtLoaded).not.toBeNull();
  expect(log.tilesAtLoaded ?? Infinity).toBeLessThanOrEqual((total ?? 0) + AHEAD);

  // Das Standbild war zu sehen, blendet aus und ist dann weg; nie leere Fläche
  expect(log.still).toContain('shown');
  await expect(page.locator('[data-start-still]')).toHaveCount(0);
  const order = await page.evaluate(() => (window as unknown as { startLog: StartLog }).startLog.still);
  expect(order.indexOf('shown')).toBeLessThan(order.indexOf('fading'));
  expect(order.at(-1)).toBe('gone');
  // Danach lädt der Rest der Stadt weiter
  await expect.poll(async () => Number((await canvas.getAttribute('data-tiles')) ?? 0), { timeout: 60_000 }).toBeGreaterThan(total ?? 0);
});

test('nimmt das Standbild mit prefers-reduced-motion ohne Überblenden weg', async ({ page }) => {
  test.setTimeout(90_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    const states: string[] = [];
    (window as unknown as { stillStates: string[] }).stillStates = states;
    new MutationObserver(() => {
      const state = document.querySelector('[data-start-still]')?.getAttribute('data-start-still') ?? 'gone';
      if (states.at(-1) !== state) {
        states.push(state);
      }
    }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-start-still'] });
  });
  await page.goto('/');
  await expect(page.locator('canvas')).toHaveAttribute('data-visible-ready', /^\d+$/, { timeout: 60_000 });
  await expect(page.locator('[data-start-still]')).toHaveCount(0);
  const states = await page.evaluate(() => (window as unknown as { stillStates: string[] }).stillStates);
  expect(states).toContain('shown');
  expect(states).not.toContain('fading');
});

test('lässt das Standbild sofort gehen, wenn der Blick sich bewegt', async ({ page }) => {
  test.setTimeout(90_000);
  // Kacheln zurückhalten: Das Standbild bliebe sonst nur kurz
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(/\/city\/(lod2|osm)\/x-?\d+z-?\d+\.bin$/, async (route) => {
    await held;
    await route.continue();
  });
  await page.goto('/');
  const still = page.locator('[data-start-still]');
  await expect(still).toHaveAttribute('data-start-still', 'shown', { timeout: 60_000 });
  await expect(page.locator('canvas')).toHaveAttribute('data-terrain', /on|flat|failed/, { timeout: 60_000 });
  await page.getByRole('button', { name: 'Bahnhof zeigen' }).click();
  await expect(still).toHaveCount(0);
  release();
  await expect(page.locator('canvas')).toHaveAttribute('data-visible-ready', /^\d+$/, { timeout: 60_000 });
});

test('nimmt das Standbild nach vier Sekunden weg, auch wenn Kacheln fehlen, und lässt keine leere Fläche', async ({ page }) => {
  test.setTimeout(90_000);
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(/\/city\/(lod2|osm)\/x-?\d+z-?\d+\.bin$/, async (route) => {
    await held;
    await route.continue();
  });
  await page.goto('/');
  const still = page.locator('[data-start-still]');
  await expect(still).toHaveAttribute('data-start-still', 'shown', { timeout: 60_000 });
  // Keine Kachel ist da, trotzdem geht das Bild: spätestens vier Sekunden nach dem Aufruf, dazu das Überblenden
  await expect(still).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator('canvas')).not.toHaveAttribute('data-visible-ready', /^\d+$/);
  // Unter Standbild und Stadt liegt der Platzhalter der Bühne
  const veil = await page.locator('.city-veil').evaluate((element) => getComputedStyle(element).backgroundImage);
  expect(veil).toContain('data:image/webp');
  release();
  await expect(page.locator('canvas')).toHaveAttribute('data-visible-ready', /^\d+$/, { timeout: 60_000 });
});
