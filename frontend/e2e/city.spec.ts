import { expect, test } from './support';

/**
 * Die 3D-Stadt im echten Browser (docs/PLAN.md Phase 3): lädt Kacheln, fliegt zu Orten, ohne Fehler in der Konsole.
 * Bildschirmfotos landen in e2e/.results: Start und Bahnhof bei Nacht (Uhr der Fixtures, 19:15 Uhr), Mittag, und alles
 * auch im Projekt „mobile“ (Telefon). Verglichen wird noch nicht pixelgenau.
 */
test('zeichnet die Stadt und fliegt zum Bahnhof', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  await page.goto('/');
  const canvas = page.getByRole('img').or(page.locator('canvas'));
  await expect(canvas).toBeVisible();
  await expect.poll(async () => Number((await page.locator('canvas').getAttribute('data-tiles')) ?? 0), { timeout: 60_000 }).toBeGreaterThan(3);
  await page.waitForTimeout(1500);
  await page.locator('canvas').screenshot({ path: testInfo.outputPath('start.png') });

  await page.getByRole('navigation', { name: 'Orte in der Stadt' }).getByRole('button', { name: 'Bahnhof' }).click();
  await page.waitForTimeout(3000);
  await page.locator('canvas').screenshot({ path: testInfo.outputPath('bahnhof.png') });
});

test('stellt die Sonne nach der Uhrzeit', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  await page.clock.setFixedTime(new Date('2026-12-21T12:30:00+01:00'));
  await page.goto('/');
  await expect.poll(async () => Number((await page.locator('canvas').getAttribute('data-tiles')) ?? 0), { timeout: 60_000 }).toBeGreaterThan(3);
  await page.waitForTimeout(1500);
  await page.locator('canvas').screenshot({ path: testInfo.outputPath('mittag.png') });
});
