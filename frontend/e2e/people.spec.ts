import { PEOPLE_DISTANCE } from '../src/engine/people';
import { atRest, expect, test, type Page } from './support';

/** Die Stadt mit erstem vollständigem Bild in Ruhe; das Wegenetz der Menschen lädt erst beim ersten nahen Blick */
async function city(page: Page) {
  await page.goto('/');
  const canvas = page.locator('canvas');
  await expect.poll(async () => canvas.getAttribute('data-visible-ready'), { timeout: 60_000 }).not.toBeNull();
  await atRest(page);
  return canvas;
}

/**
 * Menschen (engine/people.ts, webgl/People.ts): Dekoration auf den Wegen aus osm/paths.bin. Wie viele gehen, steht für
 * Tests in data-people am Canvas. Die Uhr der Tests steht auf Dienstag, 18:17 Uhr (e2e/support.ts).
 */
test('lässt Menschen erst aus der Nähe gehen und nimmt sie von weiter oben wieder weg', async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  let loads = 0;
  page.on('request', (request) => {
    if (request.url().endsWith('/city/osm/paths.bin')) {
      loads += 1;
    }
  });
  const canvas = await city(page);
  // Im Startblick am Desktop (rund 1 000 m) geht niemand, und das Wegenetz ist nicht geladen
  expect(Number((await canvas.getAttribute('data-distance')) ?? 0)).toBeGreaterThan(PEOPLE_DISTANCE);
  await expect(canvas).toHaveAttribute('data-people', '0');
  expect(loads).toBe(0);
  // Zum Bahnhof (Blick aus gut 200 m): Jetzt lädt das Wegenetz, und Menschen gehen
  await page.getByRole('button', { name: 'Bahnhof zeigen' }).click();
  await expect.poll(async () => Number((await canvas.getAttribute('data-people')) ?? 0), { timeout: 60_000 }).toBeGreaterThan(0);
  expect(loads).toBe(1);
  await page.screenshot({ path: testInfo.outputPath('menschen.png') });
  // Mit der Minustaste wieder hinaus: weg
  await canvas.focus();
  await expect
    .poll(
      async () => {
        await page.keyboard.press('-');
        return Number((await canvas.getAttribute('data-distance')) ?? 0);
      },
      { timeout: 60_000 },
    )
    .toBeGreaterThan(PEOPLE_DISTANCE + 50);
  await expect(canvas).toHaveAttribute('data-people', '0');
});

test('kommt mit kaputtem Wegenetz ohne Menschen und ohne Fehler aus', async ({ page }) => {
  test.setTimeout(120_000);
  // Selbst gebaut: eine Datei, die nicht mit dem Kopf der Stadtdaten beginnt
  await page.route('**/city/osm/paths.bin', (route) => route.fulfill({ contentType: 'application/octet-stream', body: Buffer.from('kaputt') }));
  const canvas = await city(page);
  const paths = page.waitForResponse((response) => response.url().endsWith('/city/osm/paths.bin'), { timeout: 60_000 });
  await page.getByRole('button', { name: 'Bahnhof zeigen' }).click();
  await paths;
  await expect.poll(async () => Number((await canvas.getAttribute('data-distance')) ?? 0), { timeout: 30_000 }).toBeLessThan(PEOPLE_DISTANCE);
  await atRest(page);
  await expect(canvas).toHaveAttribute('data-people', '0');
});
