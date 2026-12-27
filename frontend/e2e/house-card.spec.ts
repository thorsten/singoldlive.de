import AxeBuilder from '@axe-core/playwright';
import { atRest, expect, searchField, test, type Page } from './support';

/**
 * Hauskarte in den vier Größen aus dem Auftrag (docs/DESIGN.md, Hauskarte): Höhe der Startansicht, axe mit offener
 * Karte und Bildschirmfotos aller vier Ansichten (house-<Größe>-<Ansicht>.png in e2e/.results) zum Vergleich mit dem
 * Entwurf. Läuft nur im Projekt desktop; die Größe setzt jeder Block selbst.
 */
const SIZES = [
  { name: '390x844', width: 390, height: 844, touch: true, limit: 260 },
  { name: '360x640', width: 360, height: 640, touch: true, limit: null },
  { name: 'quer-844x390', width: 844, height: 390, touch: true, limit: null },
  { name: '1440x900', width: 1440, height: 900, touch: false, limit: 210 },
] as const;

async function open(page: Page, query: string) {
  await (await searchField(page)).fill(query);
  await page.getByRole('listbox', { name: 'Treffer' }).getByRole('option').first().click();
  const card = page.getByRole('region', { name: 'Gewähltes Haus' });
  await expect(card).toBeVisible();
  // Einblenden abwarten, sonst misst der Test das Blatt mitten in der Bewegung
  await card.evaluate((element) => Promise.all(element.getAnimations().map((animation) => animation.finished)));
  return card;
}

for (const size of SIZES) {
  test.describe(size.name, () => {
    test.use({ viewport: { width: size.width, height: size.height }, hasTouch: size.touch });

    test(`Hauskarte ${size.name}: Höhe, axe und vier Ansichten`, async ({ page }, testInfo) => {
      test.setTimeout(180_000);
      await page.goto('/');
      const canvas = page.locator('canvas');
      await expect.poll(async () => Number((await canvas.getAttribute('data-tiles')) ?? 0), { timeout: 60_000 }).toBeGreaterThan(3);
      const shot = async (view: string) => {
        // Die Ansichten „Zum Bahnhof“ und „Weg“ zeigen eine Route: in schmalen Fenstern ohne Ruhe (support.ts, atRest)
        await atRest(page, { turning: true });
        await page.screenshot({ path: testInfo.outputPath(`house-${size.name}-${view}.png`) });
      };

      // Start: Haus aus dem amtlichen Modell, ohne Anlage aus dem Register
      const card = await open(page, 'augsburger strase 1');
      await expect(card.getByRole('button', { name: /^Zum Bahnhof etwa \d+ min zu Fuß$/ })).toBeVisible();
      const box = await card.boundingBox();
      const height = Math.round(box?.height ?? 0);
      testInfo.annotations.push({ type: 'Höhe Startansicht', description: `${size.name}: ${height} px` });
      console.log(`Höhe Startansicht ${size.name}: ${height} px`);
      if (size.limit !== null) {
        expect(height).toBeLessThanOrEqual(size.limit);
      }
      // Hinweis zum Merken rechts unter dem Stern (bis 26.12.2026 im Menü): ganz zu sehen, in der Zeile der Höhe
      const note = card.locator('[data-star-note]');
      await expect(note).toHaveText('☆ nur in diesem Browser');
      const fits = await note.evaluate((element) => {
        const own = element.getBoundingClientRect();
        const line = element.parentElement?.getBoundingClientRect();
        return line !== undefined && own.top >= line.top - 0.5 && own.bottom <= line.bottom + 0.5 && own.right <= line.right + 0.5;
      });
      expect(fits).toBe(true);
      await expect(card.getByRole('button', { name: 'Als mein Haus merken' })).toHaveAccessibleDescription('☆ nur in diesem Browser');
      // Kein Teil der Karte außerhalb des Bilds
      expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(size.height + 1);
      await shot('start');
      const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      expect(axe.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`)).toEqual([]);

      await card.getByRole('button', { name: /^Zum Bahnhof/ }).click();
      await expect(card.locator('[data-route-summary]')).toBeVisible();
      await shot('bahnhof');
      const station = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      expect(station.violations.map((violation) => violation.id)).toEqual([]);
      await page.keyboard.press('Escape');

      await card.getByRole('button', { name: /Anderer Weg/ }).click();
      await expect(card.getByRole('combobox', { name: 'Von' })).toHaveValue('Augsburger Straße 1');
      await shot('weg');
      await page.keyboard.press('Escape');

      // Solarmodule: nur am gemerkten Haus mit bekanntem Dach (Altmühlstraße 6, geschätztes Satteldach)
      const home = await open(page, 'altmühlstr. 6');
      await home.getByRole('button', { name: 'Als mein Haus merken' }).click();
      // Geschätzte Höhe und Quelle OSM: die längste Unterzeile, auch sie in einer Zeile
      await expect(home).toContainText(/Mein Haus · etwa \d+,\d m hoch \(geschätzt\)/);
      const line = home.getByText(/^Mein Haus · etwa/);
      const lines = await line.evaluate((element) => Math.round(element.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(element).lineHeight)));
      const estimated = Math.round((await home.boundingBox())?.height ?? 0);
      console.log(`Höhe Startansicht geschätztes Haus ${size.name}: ${estimated} px, Unterzeile ${lines} Zeile(n)`);
      expect(lines).toBe(1);
      if (size.limit !== null) {
        expect(estimated).toBeLessThanOrEqual(size.limit);
      }
      await home.getByRole('button', { name: 'Solarmodule' }).click({ timeout: 60_000 });
      await home.getByRole('group', { name: 'Seite des Dachs' }).getByRole('button', { name: 'Sonnenseite' }).click();
      await shot('solar');
      const solar = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      expect(solar.violations.map((violation) => violation.id)).toEqual([]);
    });
  });
}
