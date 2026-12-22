import { expect, test } from './support';

test.describe('Platzhalterseite', () => {
  test('zeigt Überschrift und Hinweis im Footer', async ({ page }) => {
    await page.goto('/');

    await expect(page).toHaveTitle('Singoldlive – Schwabmünchen live in 3D');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Schwabmünchen, live in 3D');
    await expect(page.getByRole('contentinfo')).toContainText('Kein Angebot der Bahn, der BRB oder der Stadt');
  });

  test('passt ohne waagerechtes Scrollen in die Breite', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test('führt über den Footer zu Impressum und Datenschutz', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('contentinfo').getByRole('link', { name: 'Impressum' }).click();
    await expect(page).toHaveURL(/\/impressum$/);
    await expect(page).toHaveTitle('Impressum – Singoldlive');

    await page.getByRole('contentinfo').getByRole('link', { name: 'Datenschutz' }).click();
    await expect(page).toHaveURL(/\/datenschutz$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Datenschutz');
  });

  test('unbekannte Seiten sagen es', async ({ page }) => {
    await page.goto('/gibt-es-nicht');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Seite nicht gefunden');
  });
});
