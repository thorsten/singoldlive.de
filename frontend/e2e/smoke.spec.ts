import AxeBuilder from '@axe-core/playwright';
import { expect, openMenu, PHONE, searchField, test } from './support';

test.describe('Startseite', () => {
  test('zeigt Überschrift, vier Werte, Züge, Ladesäulen und Ereignisse', PHONE, async ({ page }) => {
    await page.goto('/');

    await expect(page).toHaveTitle('SingoldLive – Schwabmünchen live in 3D');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Der nächste Zug nach Kempten kommt in neun Minuten\./);
    await expect(page.getByRole('term')).toHaveText(['Bahnhof', 'Dächer', 'Ladesäulen', 'Himmel']);
    await expect(page.getByRole('region', { name: 'Nächste Züge' }).getByRole('row')).toHaveCount(5);
    await expect(page.getByRole('region', { name: 'Ladesäulen' })).toContainText('Augsburger Str. 82');
    await expect(page.getByRole('region', { name: 'Gerade passiert' })).toContainText('Sonnenuntergang um 16:25 Uhr.');
    await expect(page.getByRole('contentinfo')).toHaveCount(0);
    // Alle Quellen stehen auf /ueber#quellen (e2e/about.spec.ts); das Menü verlinkt sie und nennt den Hinweis
    const menu = await openMenu(page);
    await expect(menu.getByRole('link', { name: 'Quellen' })).toHaveAttribute('href', '/ueber#quellen');
    await expect(menu).toContainText('kein Angebot der Bahn, der BRB oder der Stadt');
  });

  test('zeigt die Quellenzeile bei 360 px ganz, über der Stadt und ohne die Werte zu verdecken', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto('/');
    const line = page.getByText(/^Karte © OpenStreetMap-Mitwirkende/);
    await expect(line).toHaveText('Karte © OpenStreetMap-Mitwirkende · Gebäude und Adressen: Bayerische Vermessungsverwaltung – www.geodaten.bayern.de, CC BY 4.0, bearbeitet');
    await expect(line.getByRole('link', { name: 'CC BY 4.0' })).toHaveAttribute('href', 'https://creativecommons.org/licenses/by/4.0/deed.de');
    // Nichts abgeschnitten: Der Text bricht um, statt über den Rand der Zeile oder des Bildschirms zu laufen
    const box = await line.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, cut: element.scrollWidth > element.clientWidth || element.scrollHeight > element.clientHeight };
    });
    expect(box.cut).toBe(false);
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(360);
    expect(box.bottom).toBeLessThanOrEqual(640);
    // Die vier Werte stehen darüber und bleiben frei
    const values = await page.getByRole('term').last().evaluate((element) => element.closest('dl')?.getBoundingClientRect().bottom ?? 0);
    expect(values).toBeGreaterThan(0);
    expect(box.top).toBeGreaterThanOrEqual(values);
    await page.screenshot({ path: testInfo.outputPath('quellenzeile-360.png') });
  });

  test('öffnet „Gerade passiert“ mit einem Tipp auf die Überschrift, auch mit der Tastatur', PHONE, async ({ page }, testInfo) => {
    await page.goto('/');
    const headline = page.getByRole('button', { name: 'Gerade passiert zeigen' });
    // Der Knopf liegt unter der Überschrift und ist so groß wie sie, am Telefon mindestens 44 px hoch
    const button = await headline.boundingBox();
    const title = await page.getByRole('heading', { level: 1 }).boundingBox();
    expect(button?.height ?? 0).toBeGreaterThanOrEqual(Math.min(44, title?.height ?? 0));
    expect(button?.y ?? 0).toBeLessThanOrEqual(title?.y ?? 0);
    expect((button?.y ?? 0) + (button?.height ?? 0)).toBeGreaterThanOrEqual((title?.y ?? 0) + (title?.height ?? 0));

    // Ein Tipp mitten auf den Text der Überschrift
    await page.mouse.click((title?.x ?? 0) + (title?.width ?? 0) / 2, (title?.y ?? 0) + (title?.height ?? 0) / 2);
    const card = page.getByRole('region', { name: 'Ansicht Gerade passiert' });
    await expect(card.getByRole('listitem')).toHaveText(['16:25Sonnenuntergang um 16:25 Uhr.', '08:05Sonnenaufgang um 08:05 Uhr.']);
    await expect(headline).toHaveAttribute('aria-expanded', 'true');
    await page.screenshot({ path: testInfo.outputPath('gerade-passiert.png') });
    expect((await new AxeBuilder({ page }).include('[data-card]').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations).toEqual([]);

    await page.keyboard.press('Escape');
    await expect(card).toHaveCount(0);
    await expect(headline).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(card).toBeVisible();
    await card.getByRole('button', { name: 'Ansicht schließen' }).click();
    await expect(card).toHaveCount(0);
  });

  test('zeigt alle vier Werte ohne Wischen und ohne waagerechtes Scrollen', PHONE, async ({ page }) => {
    await page.goto('/');
    const values = page.getByRole('definition').filter({ hasText: /^(18:26|0 kW|25 von 73 frei|−0,6 °C)$/ });
    await expect(values).toHaveCount(4);
    const viewport = page.viewportSize();
    for (const value of await values.all()) {
      const box = await value.boundingBox();
      expect(box).not.toBeNull();
      expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(viewport?.height ?? 0);
    }

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

test.describe('Mein Haus', () => {
  test('sucht eine Adresse mit Tippfehler und merkt sie über das Neuladen hinweg', PHONE, async ({ page }) => {
    await page.goto('/');
    await (await searchField(page)).fill('augsburger strase 1');
    await page.getByRole('listbox', { name: 'Treffer' }).getByRole('option').first().click();

    const house = page.getByRole('region', { name: 'Gewähltes Haus' });
    await expect(house).toContainText('Augsburger Straße 1');
    await expect(house).toContainText(/\d+,\d m hoch/);
    await house.getByRole('button', { name: 'Als mein Haus merken' }).click();

    await page.reload();
    await (await searchField(page)).fill('augsburger str 1');
    await page.getByRole('listbox', { name: 'Treffer' }).getByRole('option').first().click();
    await expect(house).toContainText(/Mein Haus · \d+,\d m hoch/);
    await expect(house.getByRole('button', { name: 'Als mein Haus merken' })).toHaveAttribute('aria-pressed', 'true');
  });
});

test.describe('Weitere Seiten', () => {
  test('Methodik erklärt, was echt ist', PHONE, async ({ page }) => {
    await page.goto('/');
    await (await openMenu(page)).getByRole('link', { name: 'Methodik' }).click();

    await expect(page).toHaveURL(/\/methodik$/);
    await expect(page.getByRole('heading', { level: 2, name: 'Was ist echt?' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Die Überschrift' })).toBeVisible();
  });

  test('Status nennt jede Quelle', PHONE, async ({ page }) => {
    await page.goto('/status');
    await expect(page.getByText(/Alle Pflichtquellen sind aktuell/)).toBeVisible();
    await expect(page.getByRole('cell', { name: 'Open-Meteo', exact: true })).toBeVisible();
  });

  test('Impressum und Datenschutz über das Menü', PHONE, async ({ page }) => {
    await page.goto('/methodik');
    await (await openMenu(page)).getByRole('link', { name: 'Impressum' }).click();
    await expect(page).toHaveTitle('Impressum – SingoldLive');

    await (await openMenu(page)).getByRole('link', { name: 'Datenschutz', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Datenschutz');
  });

  test('unbekannte Seiten sagen es', PHONE, async ({ page }) => {
    await page.goto('/gibt-es-nicht');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Seite nicht gefunden');
  });
});
