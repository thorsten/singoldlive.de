import AxeBuilder from '@axe-core/playwright';
import { expect, PHONE, test } from './support';

/** Kioskmodus (docs/PLAN.md Phase 9): Rundflug ohne Bedienung. Die Rechnung des Flugs prüft src/engine/tour.test.ts. */

const azimuth = (page: import('@playwright/test').Page) => page.locator('canvas').getAttribute('data-azimuth').then(Number);

test('der Kiosk zeigt Überschrift, Werte und Quellen und fliegt von selbst um die Stadt', PHONE, async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/kiosk');
  await expect(page.getByRole('heading', { level: 1, name: 'Der nächste Zug nach Kempten kommt in neun Minuten.' })).toBeVisible();
  await expect(page.getByRole('term')).toHaveText(['Bahnhof', 'Dächer', 'Ladesäulen', 'Himmel']);
  await expect(page.getByText('25 von 73 frei')).toBeVisible();
  const sources = page.getByText(/OpenStreetMap-Mitwirkende/);
  await expect(sources).toContainText('Gebäude: Bayerische Vermessungsverwaltung – www.geodaten.bayern.de, CC BY 4.0, bearbeitet');
  await expect(sources).toContainText('Alle Quellen: singoldlive.de/ueber');
  await expect(sources).toContainText('kein Angebot der Bahn, der BRB oder der Stadt');

  const canvas = page.locator('canvas');
  await expect(canvas).toHaveAttribute('data-tour', 'on', { timeout: 30_000 });
  const before = await azimuth(page);
  await expect.poll(() => azimuth(page), { timeout: 20_000 }).not.toBe(before);

  // Die Tafeln liegen nicht übereinander und nicht außerhalb des Bildschirms
  const boxes = await page.locator('main [data-block]').evaluateAll((elements) => elements.map((element) => element.getBoundingClientRect().toJSON() as DOMRect));
  expect(boxes).toHaveLength(3);
  const [head, values, line] = boxes as [DOMRect, DOMRect, DOMRect];
  expect(head.bottom).toBeLessThanOrEqual(values.top);
  expect(values.bottom).toBeLessThanOrEqual(line.top);
  const size = page.viewportSize();
  expect(line.bottom).toBeLessThanOrEqual(size?.height ?? 0);
  expect(Math.max(head.right, values.right, line.right)).toBeLessThanOrEqual(size?.width ?? 0);
});

test('der Kiosk nimmt keine Bedienung an: kein Fokus, kein Klick, kein Mausrad', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/kiosk');
  const canvas = page.locator('canvas');
  await expect(canvas).toHaveAttribute('data-tour', 'on', { timeout: 30_000 });

  // Nichts außerhalb der Stadt lässt sich bedienen, und die Stadt selbst ist inert (samt ihrer Schilder)
  expect(await page.locator('a, button, input, select, textarea, [tabindex]').evaluateAll((elements) => elements.filter((element) => element.closest('[inert]') === null).length)).toBe(0);
  for (let i = 0; i < 3; i += 1) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement?.tagName)).toBe('BODY');
  }

  // Klick auf die Stadt öffnet keine Karte, das Mausrad zoomt nicht: Der Abstand bleibt der des Rundflugs
  const size = page.viewportSize() ?? { width: 0, height: 0 };
  await page.mouse.click(size.width / 2, size.height / 2);
  await page.mouse.wheel(0, -2400);
  await page.keyboard.press('+');
  await expect(page.getByRole('region')).toHaveCount(1);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const distance = Number(await canvas.getAttribute('data-distance'));
  expect(distance).toBeGreaterThan(900);
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('main') as HTMLElement).cursor)).toBe('none');
});

test('der Kiosk steht mit prefers-reduced-motion still auf der ganzen Stadt', async ({ page }) => {
  test.setTimeout(60_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/kiosk');
  const canvas = page.locator('canvas');
  await expect(canvas).toHaveAttribute('data-tour', 'still', { timeout: 30_000 });
  const before = await azimuth(page);
  await page.waitForTimeout(1500);
  expect(await azimuth(page)).toBe(before);
});

test('axe findet nichts auf /kiosk', PHONE, async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/kiosk');
  await expect(page.getByRole('heading', { level: 1, name: 'Der nächste Zug nach Kempten kommt in neun Minuten.' })).toBeVisible();
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(result.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`)).toEqual([]);
});
