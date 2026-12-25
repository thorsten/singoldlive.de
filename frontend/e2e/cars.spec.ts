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
test('lässt nach dem ersten Bild Autos fahren und nimmt sie von weit oben weg', async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  const canvas = await city(page);
  await expect.poll(async () => Number((await canvas.getAttribute('data-cars')) ?? 0), { timeout: 30_000 }).toBeGreaterThan(0);
  await page.screenshot({ path: testInfo.outputPath('autos.png') });
  // Herauszoomen, bis die Kamera weiter als 1 600 m vom Blickpunkt ist: Dann sind Autos kleiner als ein Pixel
  const box = await canvas.boundingBox();
  if (box === null) {
    throw new Error('canvas without box');
  }
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await expect
    .poll(
      async () => {
        await page.mouse.wheel(0, 400);
        return Number((await canvas.getAttribute('data-distance')) ?? 0);
      },
      { timeout: 60_000 },
    )
    .toBeGreaterThan(1700);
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
