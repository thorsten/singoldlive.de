import AxeBuilder from '@axe-core/playwright';
import { atRest, expect, openMenu, PHONE, searchField, test } from './support';

/** axe nach WCAG 2.1 A und AA (docs/PLAN.md Phase 7). Eine Prüfung mit echtem Screenreader ersetzt das nicht. */
for (const path of ['/', '/ueber', '/methodik', '/status', '/impressum', '/datenschutz']) {
  test(`axe findet nichts auf ${path}`, PHONE, async ({ page }) => {
    // Auf / rendert die Stadt bildschirmfüllend; ohne Grafikkarte (Docker, CI) teilt sie sich die CPU mit axe. Gemessen
    // in Docker: Laden 7 s, axe 11 s, zusammen über 30 s (docs/DECISIONS.md)
    test.setTimeout(path === '/' ? 60_000 : 30_000);
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    // Mit offenem Menü, damit axe auch die Einträge und den Hinweis darin prüft
    await expect(await openMenu(page)).toBeVisible();
    const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(result.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`)).toEqual([]);
  });
}

test('bedienbar nur mit der Tastatur', PHONE, async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium');
  await page.goto('/');

  // Erster Tab: „Zum Inhalt springen“
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Zum Inhalt springen' })).toBeFocused();

  // Suche: tippen, mit Pfeil runter zum ersten Treffer, Enter wählt ihn
  await (await searchField(page)).focus();
  await page.keyboard.type('Amselweg 1');
  // Pfeiltasten wählen in der Liste, der Fokus bleibt im Feld; Eingabe übernimmt den Treffer
  const first = page.getByRole('listbox', { name: 'Treffer' }).getByRole('option').first();
  await expect(first).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await expect(first).toHaveAttribute('aria-selected', 'true');
  await expect(await searchField(page)).toBeFocused();
  // axe auch mit offener Trefferliste
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(axe.violations.map((violation) => violation.id)).toEqual([]);
  await page.keyboard.press('Enter');
  const card = page.getByRole('region', { name: 'Gewähltes Haus' });
  await expect(card).toContainText(/^.*Amselweg 1/);
  // Der Fokus liegt auf der Überschrift der Karte
  await expect(card.getByRole('heading', { level: 2 })).toBeFocused();

  // Weiter zum Stern und auslösen
  const remember = card.getByRole('button', { name: 'Als mein Haus merken' });
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(remember).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(remember).toHaveAttribute('aria-pressed', 'true');
  // Escape schließt die Karte, der Fokus geht zurück
  await page.keyboard.press('Escape');
  await expect(card).toHaveCount(0);
});

test('die 3D-Stadt ist nur mit der Tastatur bedienbar', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium');
  test.setTimeout(90_000);
  await page.goto('/');
  const canvas = page.locator('canvas');
  await expect.poll(async () => Number((await canvas.getAttribute('data-tiles')) ?? 0), { timeout: 60_000 }).toBeGreaterThan(3);
  const number = async (name: string) => Number(await canvas.getAttribute(name));

  // Die Suche fliegt zum Haus (mit der Tastatur geprüft im Test davor); danach nur noch Tasten in der Stadt
  await (await searchField(page)).fill('augsburger strase 1');
  await page.getByRole('listbox', { name: 'Treffer' }).getByRole('option').first().click();
  await expect.poll(() => number('data-distance'), { timeout: 20_000 }).toBeLessThan(250);
  await atRest(page);

  await canvas.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('region', { name: 'Gewähltes Haus' })).toContainText('Augsburger Straße 1');
  // Die Belegung steht sichtbar da, sobald die Stadt per Tastatur den Fokus hat
  await expect(page.getByText(/^Pfeiltasten verschieben/)).toBeVisible();

  const distance = await number('data-distance');
  await page.keyboard.press('-');
  await expect.poll(() => number('data-distance')).toBeGreaterThan(distance * 1.2);
  await page.keyboard.press('+');
  await expect.poll(() => number('data-distance')).toBeLessThan(distance * 1.05);

  const azimuth = await number('data-azimuth');
  await page.keyboard.press('Shift+ArrowLeft');
  await expect.poll(async () => Math.abs((await number('data-azimuth')) - azimuth)).toBeGreaterThan(10);

  // Verschieben: Das Haus ist nicht mehr in der Bildmitte
  for (let k = 0; k < 6; k++) {
    await page.keyboard.press('ArrowRight');
  }
  await atRest(page);
  await page.keyboard.press('Enter');
  // Dort steht ein anderes Haus oder keines
  await expect(page.getByRole('region', { name: 'Gewähltes Haus' }).filter({ hasText: 'Augsburger Straße 1' })).toHaveCount(0);

  // Pos1 zeigt wieder die ganze Stadt, Tab verlässt sie
  await page.keyboard.press('Home');
  await expect.poll(() => number('data-distance'), { timeout: 20_000 }).toBeGreaterThan(250);
  await page.keyboard.press('Tab');
  await expect(canvas).not.toBeFocused();
});

test('axe findet nichts im Filter „Orte“ und auf der Karte eines Orts', PHONE, async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/');
  const canvas = page.locator('canvas');
  await expect.poll(async () => Number((await canvas.getAttribute('data-tiles')) ?? 0), { timeout: 60_000 }).toBeGreaterThan(3);
  await page.getByRole('button', { name: 'Orte', exact: true }).click();
  const card = page.getByRole('region', { name: 'Orte' });
  await card.getByRole('button', { name: 'Essen und Trinken' }).click();
  // Schilder in der Stadt prüft axe in e2e/places.spec.ts (am Telefon steht im Startblick keines)
  await expect(card.locator('[data-poi-row]').first()).toBeVisible();
  await card.evaluate((element) => Promise.all(element.getAnimations({ subtree: true }).map((animation) => animation.finished)));
  // Erst messen, wenn die Kamera steht: Ein Schild, das gerade ausblendet, misst axe mit halber Deckkraft
  await atRest(page);
  const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
  const list = await new AxeBuilder({ page }).withTags(tags).analyze();
  expect(list.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`)).toEqual([]);
  await card.locator('[data-poi-row]').first().click();
  const placeCard = page.getByRole('region', { name: 'Gewählter Ort' });
  await expect(placeCard).toBeVisible();
  // Einblenden abwarten: mitten im Einblenden misst axe die halb durchsichtigen Farben
  await placeCard.evaluate((element) => Promise.all(element.getAnimations({ subtree: true }).map((animation) => animation.finished)));
  // Nach dem Flug zum Ort: Schilder blenden sonst noch über (Haltestelle „Friedhof“ am 01.01.2027 im Docker)
  await atRest(page);
  const place = await new AxeBuilder({ page }).withTags(tags).analyze();
  expect(place.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`)).toEqual([]);
});
