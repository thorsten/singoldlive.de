import { VISIBLE_DISTANCE } from '../src/engine/traffic';
import { expect, test, type Page } from './support';

async function city(page: Page) {
  await page.goto('/');
  const canvas = page.locator('canvas');
  await expect.poll(async () => canvas.getAttribute('data-visible-ready'), { timeout: 60_000 }).not.toBeNull();
  return canvas;
}

/**
 * Autos (engine/traffic.ts, webgl/Traffic.ts): Dekoration auf den Straßen aus osm/roads.bin, geladen nach dem ersten
 * vollständigen Bild. Wie viele fahren, steht für Tests in data-cars am Canvas.
 */
test('lässt Autos erst nah fahren und nimmt sie von weit oben wieder weg', async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  const canvas = await city(page);
  // Im Startblick am Desktop (rund 1 000 m) fahren keine: Die Seite zeichnet nach dem Laden nicht ständig neu. Am
  // Telefon liegt der Startblick näher, dort fahren sie gleich
  await page.waitForTimeout(2000);
  if (Number((await canvas.getAttribute('data-distance')) ?? 0) > VISIBLE_DISTANCE) {
    await expect(canvas).toHaveAttribute('data-cars', '0');
  }
  // Zum Bahnhof (Blick aus gut 200 m): Jetzt fahren Autos
  await page.getByRole('button', { name: 'Bahnhof', exact: true }).first().click();
  await expect.poll(async () => Number((await canvas.getAttribute('data-distance')) ?? 0), { timeout: 30_000 }).toBeLessThan(700);
  await expect.poll(async () => Number((await canvas.getAttribute('data-cars')) ?? 0), { timeout: 30_000 }).toBeGreaterThan(0);
  await page.screenshot({ path: testInfo.outputPath('autos.png') });
  // Mit der Minustaste wieder hinaus (am Telefon gibt es kein Mausrad): weg
  await canvas.focus();
  await expect
    .poll(
      async () => {
        await page.keyboard.press('-');
        return Number((await canvas.getAttribute('data-distance')) ?? 0);
      },
      { timeout: 60_000 },
    )
    .toBeGreaterThan(VISIBLE_DISTANCE + 100);
  await expect(canvas).toHaveAttribute('data-cars', '0');
});

test('kommt mit kaputtem Straßennetz ohne Autos und ohne Fehler aus', async ({ page }) => {
  test.setTimeout(90_000);
  // Selbst gebaut: eine Datei, die nicht mit dem Kopf der Stadtdaten beginnt
  await page.route('**/city/osm/roads.bin', (route) => route.fulfill({ contentType: 'application/octet-stream', body: Buffer.from('kaputt') }));
  const canvas = await city(page);
  await page.waitForTimeout(3000);
  await expect(canvas).toHaveAttribute('data-cars', '0');
});
