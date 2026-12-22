import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './support';

/** axe nach WCAG 2.1 A und AA (docs/PLAN.md Phase 7). Eine Prüfung mit echtem Screenreader ersetzt das nicht. */
for (const path of ['/', '/methodik', '/status', '/impressum', '/datenschutz']) {
  test(`axe findet nichts auf ${path}`, async ({ page }) => {
    // Auf / rendert die Stadt bildschirmfüllend; ohne Grafikkarte (Docker, CI) teilt sie sich die CPU mit axe. Gemessen
    // in Docker: Laden 7 s, axe 11 s, zusammen über 30 s (docs/DECISIONS.md)
    test.setTimeout(path === '/' ? 60_000 : 30_000);
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('contentinfo')).toBeVisible();
    const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(result.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`)).toEqual([]);
  });
}

test('bedienbar nur mit der Tastatur', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium');
  await page.goto('/');

  // Erster Tab: „Zum Inhalt springen“
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Zum Inhalt springen' })).toBeFocused();

  // Suche: tippen, mit Tab zum ersten Treffer, Enter wählt ihn
  await page.getByLabel('Adresse suchen').focus();
  await page.keyboard.type('Amselweg 1');
  const first = page.getByRole('list', { name: 'Treffer' }).getByRole('button').first();
  await expect(first).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(first).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('region', { name: 'Mein Haus' })).toContainText(/^.*Amselweg 1/);

  // Weiter zum Merken-Knopf und auslösen
  const remember = page.getByRole('button', { name: 'Als mein Haus merken' });
  await remember.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Nicht mehr merken' })).toBeVisible();
});
