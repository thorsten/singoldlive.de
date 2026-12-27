import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import { expect, openMenu, PHONE, test, type Page } from './support';

/**
 * „Fehler gefunden?“: Tastatur, Fokus im Dialog, Escape, axe, Senden ohne Adresse und Bildschirmfotos. /api/meta ist
 * die Antwort aus e2e/fixtures/meta.json mit einem selbst gebauten Block `report` (Versand eingerichtet, Stempel);
 * POST /api/report beantwortet der Test selbst und hält fest, was gesendet wurde. Es geht keine Mail hinaus.
 */
const META = { ...(JSON.parse(readFileSync(new URL('fixtures/meta.json', import.meta.url), 'utf8')) as object), build: 'e2e', report: { available: true, token: '1766344500.e2e' } };

const HOME = { street: 'Musterstraße', number: '1', x: 41.7, z: -12.3, buildings: [{ set: 'lod2', i: 0, j: 0, index: 1 }], sources: ['lod2'] };

const SHOTS = process.env.E2E_RESULTS ?? 'e2e/.results';

async function routes(page: Page): Promise<string[]> {
  const bodies: string[] = [];
  await page.route('/api/meta', (route) => route.fulfill({ json: META, headers: { 'Cache-Control': 'no-store' } }));
  await page.route('/api/report', async (route) => {
    bodies.push(route.request().postDataBuffer()?.toString('utf8') ?? '');
    await route.fulfill({ json: { ok: true }, headers: { 'Cache-Control': 'no-store' } });
  });
  return bodies;
}

/** Öffnet das Formular über das Menü, nur mit der Tastatur auf dem Menüpunkt */
async function openReport(page: Page) {
  const panel = await openMenu(page);
  const item = panel.getByRole('button', { name: 'Fehler gefunden?' });
  await item.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Fehler gefunden?' });
  await expect(dialog).toBeVisible();
  // Version aus /api/meta steht in „Das wird mitgeschickt“: Der Stempel ist da
  await expect(dialog.getByText('e2e', { exact: true })).toBeAttached();
  return dialog;
}

const axe = async (page: Page) =>
  (await new AxeBuilder({ page }).include('dialog').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations.map(
    (violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`,
  );

test('Fehler melden: Tastatur, Fokus im Dialog, Escape und axe', PHONE, async ({ page }) => {
  test.setTimeout(60_000);
  await routes(page);
  await page.goto('/methodik');
  const dialog = await openReport(page);
  const text = dialog.getByRole('textbox', { name: /Was stimmt nicht\?/ });
  await expect(text).toBeFocused();
  expect(await axe(page)).toEqual([]);

  // Tab erreicht nichts hinter dem Dialog (modal): Nach dem letzten Feld geht der Fokus in die Leiste des Browsers
  // (activeElement ist dann body) und von dort wieder in den Dialog
  const where = () => page.evaluate(() => (document.activeElement === null || document.activeElement === document.body ? 'browser' : document.activeElement.closest('dialog') === null ? 'page' : 'dialog'));
  const seen = new Set<string>();
  for (let i = 0; i < 30; i += 1) {
    await page.keyboard.press('Tab');
    seen.add(await where());
  }
  expect(seen.has('page')).toBe(false);
  await page.keyboard.press('Tab');
  if ((await where()) === 'browser') {
    await page.keyboard.press('Tab');
  }
  expect(await where()).toBe('dialog');
  // „Das wird mitgeschickt“ klappt mit der Tastatur auf; axe auch dann
  await dialog.getByText('Das wird mitgeschickt').focus();
  await page.keyboard.press('Enter');
  await expect(dialog.getByRole('switch', { name: 'Diese Angaben mitschicken' })).toBeVisible();
  expect(await axe(page)).toEqual([]);

  // Leer: Escape schließt sofort, der Fokus geht zum Knopf des Menüs
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: 'Menü öffnen' })).toBeFocused();

  // Mit begonnenem Text fragt Escape nach; „Abbrechen“ der Frage lässt alles stehen
  await openReport(page);
  await text.fill('Angefangener Text');
  const questions: string[] = [];
  page.once('dialog', (question) => {
    questions.push(question.message());
    void question.dismiss();
  });
  await page.keyboard.press('Escape');
  await expect.poll(() => questions).toEqual(['Die begonnene Meldung verwerfen?']);
  await expect(dialog).toBeVisible();
  await expect(text).toHaveValue('Angefangener Text');
  page.once('dialog', (question) => void question.accept());
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('mit gemerktem Haus gehen weder Adresse noch genaue Lage mit', async ({ page }) => {
  test.setTimeout(60_000);
  await page.addInitScript((home) => window.localStorage.setItem('singoldlive-home', JSON.stringify(home)), HOME);
  const bodies = await routes(page);
  await page.goto('/');
  await expect(page.locator('canvas[data-target]')).toBeAttached({ timeout: 30_000 });
  await page.waitForFunction(() => document.querySelector('[data-start-still]') === null, undefined, { timeout: 30_000 });
  const dialog = await openReport(page);
  await expect(dialog.getByRole('switch', { name: 'Adresse „Musterstraße 1“ mitschicken' })).not.toBeChecked();
  const city = dialog.getByRole('switch', { name: /Bild der Stadt mitschicken/ });
  await expect(city).toBeAttached({ timeout: 10_000 });
  await expect(city).not.toBeChecked();

  await dialog.getByRole('textbox', { name: /Was stimmt nicht\?/ }).fill('Die Brücke über die Singold fehlt.');
  await dialog.getByRole('button', { name: 'Senden' }).click();
  await expect(dialog.getByText('Danke, ist angekommen.')).toBeVisible({ timeout: 10_000 });

  expect(bodies).toHaveLength(1);
  const body = bodies[0] ?? '';
  expect(body).toContain('Die Brücke über die Singold fehlt.');
  expect(body).toContain('auf 100 m gerundet');
  expect(body).not.toContain('name="address"');
  expect(body).not.toContain('name="image"');
  expect(body).not.toContain('Musterstraße');
});

test('Bildschirmfotos des Formulars', PHONE, async ({ page }, testInfo) => {
  test.setTimeout(60_000);
  await routes(page);
  await page.goto('/');
  await expect(page.locator('canvas[data-target]')).toBeAttached({ timeout: 30_000 });
  // Die Stadt hat gezeichnet: Dann zeigt die Vorschau ein Bild
  await page.waitForFunction(() => document.querySelector('[data-start-still]') === null, undefined, { timeout: 30_000 });
  const dialog = await openReport(page);
  await expect(dialog.getByRole('img', { name: /Vorschau: Bild der Stadt/ })).toBeVisible({ timeout: 10_000 });
  await dialog.getByRole('textbox', { name: /Was stimmt nicht\?/ }).fill('Am Bahnhof fehlt die zweite Bahnsteigkante.');
  const project = testInfo.project.name;
  await page.screenshot({ path: `${SHOTS}/report-${project}.png` });
  if (project === 'mobile') {
    // Bildschirmtastatur: Android verkleinert den sichtbaren Bereich etwa um die Hälfte (Pixel 7: 915 auf rund 480 px)
    const size = page.viewportSize();
    await page.setViewportSize({ width: size?.width ?? 412, height: 480 });
    await dialog.getByRole('textbox', { name: /Was stimmt nicht\?/ }).focus();
    await expect(dialog.getByRole('button', { name: 'Senden' })).toBeInViewport();
    await page.screenshot({ path: `${SHOTS}/report-mobile-tastatur.png` });
  }
});
