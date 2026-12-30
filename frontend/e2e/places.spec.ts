import AxeBuilder from '@axe-core/playwright';
import { atRest, expect, PHONE, PHONE_ONLY, searchField, settle, test, type Page } from './support';

/**
 * Filter „Orte“ (data/raw/offen/AUFTRAG.md): ohne Filter kein Schild, kein Paket und keine Datei mehr; mit Filter
 * Schilder der Gruppe, Liste und Karte des Orts. Uhr der Fixtures: Dienstag, 22.12.2026, 18:17 Uhr. Bildschirmfotos in
 * e2e/.results: Essen und Trinken abends (Desktop und Telefon), Liste am Telefon, Karte eines Orts, Startseite ohne
 * Filter.
 */
async function cityReady(page: Page) {
  await page.goto('/');
  const canvas = page.locator('canvas');
  await expect.poll(async () => Number((await canvas.getAttribute('data-tiles')) ?? 0), { timeout: 60_000 }).toBeGreaterThan(3);
  await expect(canvas).toHaveAttribute('data-bus-stops', '21', { timeout: 15_000 });
}

/** Am Telefon zeigt der Startblick nur den Bahnhof: hinaus und über die Innenstadt */
async function overTown(page: Page, isMobile: boolean) {
  if (!isMobile) {
    return;
  }
  const canvas = page.locator('canvas');
  await canvas.focus();
  for (const key of ['-', '-', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft']) {
    await page.keyboard.press(key);
    await settle(page, 0);
  }
  await canvas.evaluate((element) => element.blur());
  await atRest(page);
}

async function openPlaces(page: Page) {
  await page.getByRole('button', { name: 'Orte', exact: true }).click();
  const card = page.getByRole('region', { name: 'Orte' });
  await expect(card.getByRole('heading', { level: 2 })).toHaveText('Orte');
  await card.evaluate((element) => Promise.all(element.getAnimations().map((animation) => animation.finished)));
  return card;
}

const AXE = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

async function axe(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(AXE).analyze();
  return result.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`);
}

test('ohne Filter: kein Schild, kein Paket und keine Datei der Orte', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  await cityReady(page);
  // Bis nichts mehr lädt und das Bild ruht: Käme ein Paket der Orte, wäre es bis dahin angefragt
  await page.waitForLoadState('networkidle');
  await atRest(page);
  await expect(page.locator('[data-poi], [data-poi-cluster]')).toHaveCount(0);
  await expect(page.locator('canvas')).not.toHaveAttribute('data-poi-signs');
  expect(requests.filter((url) => /pois-osm|PoiSigns|PlacesFeature|status-|search-/.test(url))).toEqual([]);
  await page.screenshot({ path: testInfo.outputPath('start-ohne-filter.png') });
});

test('zeigt abends nur offene Orte zum Essen und Trinken, gleich viele Zeichenaufrufe', PHONE, async ({ page, isMobile }, testInfo) => {
  test.setTimeout(120_000);
  await cityReady(page);
  await overTown(page, isMobile);
  const canvas = page.locator('canvas');
  const card = await openPlaces(page);
  const food = card.getByRole('button', { name: 'Essen und Trinken' });
  await expect(card.getByRole('button', { name: 'Nur offene' })).toHaveAttribute('aria-pressed', 'true');
  await food.click();
  await expect(food).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => Number((await canvas.getAttribute('data-poi-signs')) ?? 0), { timeout: 15_000 }).toBeGreaterThan(0);
  expect(Number(await canvas.getAttribute('data-poi-signs'))).toBeLessThanOrEqual(40);
  // Nur offene: Kein Schild ist zu oder unbekannt
  const tones = await page.locator('[data-poi]').evaluateAll((elements) => elements.map((element) => (element as HTMLElement).dataset['tone']));
  expect(tones.every((tone) => tone === 'open' || tone === 'closing')).toBe(true);
  // Jede Zeile der Liste ist offen
  const rows = card.getByRole('list', { name: 'Liste der Orte' }).getByRole('listitem');
  await expect(rows.first()).toBeVisible();
  for (const text of await rows.allInnerTexts()) {
    expect(text).toMatch(/offen|schließt bald/);
  }
  await atRest(page);
  await page.screenshot({ path: testInfo.outputPath('essen-abends-nur-offene.png') });
  expect(await axe(page)).toEqual([]);

  // Schilder sind HTML: kein neuer Zeichenaufruf. Gemessen, sobald alle Kacheln da sind und das Bild ruht
  const steady = async () => {
    let last = '';
    await expect
      .poll(
        async () => {
          const now = `${await canvas.getAttribute('data-tiles')}|${await canvas.getAttribute('data-calls')}`;
          const same = now === last;
          last = now;
          return same;
        },
        { timeout: 30_000, intervals: [2000] },
      )
      .toBe(true);
    return canvas.getAttribute('data-calls');
  };
  const withSigns = await steady();
  await food.click();
  await expect(page.locator('[data-poi], [data-poi-cluster]')).toHaveCount(0);
  expect(await steady()).toBe(withSigns);
  await food.click();

  // Auch geschlossene: gedämpft und mit „zu“
  await card.getByRole('button', { name: 'Nur offene' }).click();
  await expect(card.getByRole('button', { name: 'Nur offene' })).toHaveAttribute('aria-pressed', 'false');
  await expect(card.getByRole('list', { name: 'Liste der Orte' })).toContainText('zu, öffnet');

  // Schließen nimmt alle Schilder weg
  await card.getByRole('button', { name: 'Orte schließen' }).click();
  await expect(page.locator('[data-poi], [data-poi-cluster]')).toHaveCount(0);
});

test('Liste und Karte eines Orts, mit Woche, Links und „Hierher laufen“', PHONE, async ({ page, isMobile }, testInfo) => {
  test.setTimeout(90_000);
  await cityReady(page);
  const card = await openPlaces(page);
  await card.getByRole('button', { name: 'Essen und Trinken' }).click();
  const first = card.locator('[data-poi-row]').first();
  await expect(first).toBeVisible();
  if (isMobile) {
    // Tippflächen mindestens 44 px
    for (const button of await card.getByRole('group', { name: 'Gruppe' }).getByRole('button').all()) {
      expect(Math.round((await button.boundingBox())?.height ?? 0)).toBeGreaterThanOrEqual(44);
    }
  }
  await atRest(page);
  await page.screenshot({ path: testInfo.outputPath('liste.png') });

  // Bäckerei Müller: Zeiten, Telefon und Website
  await card.getByRole('button', { name: 'Nur offene' }).click();
  await card.locator('[data-poi-row="n691519171"]').click();
  const place = page.getByRole('region', { name: 'Gewählter Ort' });
  await expect(place.getByRole('heading', { level: 2 })).toHaveText('Bäckerei Müller');
  await expect(place).toContainText('Bäckerei · Mindelheimer Straße 15');
  await expect(place.getByTestId('zustand')).toHaveText('zu, öffnet morgen um 5:30');
  const today = place.locator('tr[aria-current="date"]');
  await expect(today).toContainText('Dienstag');
  await expect(today).toContainText('05:30–18:00');
  await expect(place.getByRole('link', { name: 'mueller-aus-tradition.de' })).toHaveAttribute('rel', 'noopener');
  await expect(place.getByRole('link', { name: 'mueller-aus-tradition.de' })).toHaveAttribute('target', '_blank');
  await expect(place.getByRole('link', { name: '+49 8232 72024' })).toHaveAttribute('href', 'tel:+49823272024');
  await expect(place).toContainText('Zeiten laut OpenStreetMap, ohne Gewähr, geprüft im Juli 2022.');
  await expect(place.getByRole('link', { name: 'Stimmt nicht? In OpenStreetMap melden' })).toHaveAttribute('href', /^https:\/\/www\.openstreetmap\.org\/note\/new#map=19\/48\.17\d+\/10\.75\d+$/);
  await expect(place).not.toContainText('Rollstuhlgerecht');
  await atRest(page);
  await page.screenshot({ path: testInfo.outputPath('karte-eines-orts.png') });
  expect(await axe(page)).toEqual([]);

  // Escape: zurück zur Liste; dann „Hierher laufen“
  await page.keyboard.press('Escape');
  await expect(page.getByRole('region', { name: 'Orte' })).toBeVisible();
  await page.getByRole('region', { name: 'Orte' }).locator('[data-poi-row="n691519171"]').click();
  await place.getByRole('button', { name: 'Hierher laufen' }).click();
  await expect(page.getByRole('region', { name: 'Weg' }).getByRole('combobox').last()).toHaveValue('Bäckerei Müller');
});

test('ein Supermarkt trägt mit Filter nur ein Schild', PHONE, async ({ page }) => {
  test.setTimeout(90_000);
  await cityReady(page);
  const card = await openPlaces(page);
  await card.getByRole('button', { name: 'Einkaufen' }).click();
  // REWE wählen: Die Stadt fliegt hin, der Filter bleibt
  await card.locator('[data-poi-row="w270181451"]').click();
  await expect(page.getByRole('region', { name: 'Gewählter Ort' }).getByRole('heading', { level: 2 })).toHaveText('REWE');
  const sign = page.locator('[data-poi="w270181451"]');
  await expect(sign).toBeVisible({ timeout: 15_000 });
  const landmark = page.locator('[data-landmark="REWE"]');
  await expect(landmark).toBeHidden();
  // Ohne Filter steht das Ortsschild wieder
  await page.getByRole('button', { name: 'Ort schließen' }).click();
  await expect(sign).toHaveCount(0);
  await expect(landmark).toBeVisible({ timeout: 5000 });
});

test('Tipp auf eine Gruppe zoomt hinein', PHONE, async ({ page, isMobile }) => {
  test.setTimeout(90_000);
  await cityReady(page);
  const canvas = page.locator('canvas');
  await overTown(page, isMobile);
  const card = await openPlaces(page);
  await card.getByRole('button', { name: 'Nur offene' }).click();
  await card.getByRole('button', { name: 'Einkaufen' }).click();
  // Eine Gruppe, die steht: Wofür kein Platz ist oder was unter einer Tafel läge, ist ausgeblendet. Am Telefon liegt
  // die Bildmitte unter dem Blatt „Orte“, die Gruppen dort sind ausgeblendet: Der Tipp geht dann an eine von ihnen.
  const cluster = page.locator(isMobile ? '[data-poi-cluster]' : '[data-poi-cluster][data-sign="shown"]').first();
  if (isMobile) {
    await expect(cluster).toBeAttached({ timeout: 15_000 });
  } else {
    await expect(cluster).toBeVisible({ timeout: 15_000 });
  }
  await expect(cluster).toHaveAttribute('aria-label', /^\d+ (offen|Orte(, \d+ offen)?): hineinzoomen$/);
  await atRest(page);
  const distance = Number(await canvas.getAttribute('data-distance'));
  await cluster.dispatchEvent('click');
  await expect.poll(async () => Number(await canvas.getAttribute('data-distance')), { timeout: 15_000 }).toBeLessThan(distance * 0.85);
});

test('Notfall: 112 zuerst, kein Defibrillator, Hinweis zum Notdienst', PHONE, async ({ page }) => {
  test.setTimeout(90_000);
  await cityReady(page);
  const card = await openPlaces(page);
  await card.getByRole('button', { name: 'Notfall' }).click();
  await expect(card.getByTestId('notfall').getByRole('link', { name: '112 anrufen' })).toHaveAttribute('href', 'tel:112');
  await expect(card.getByTestId('notfall')).toContainText('Welche Apotheke Notdienst hat, steht hier nicht.');
  await card.getByRole('button', { name: 'Nur offene' }).click();
  await expect(card.getByRole('list', { name: 'Liste der Orte' })).toContainText('Wertachklinik Schwabmünchen');
  await expect(card.getByRole('list', { name: 'Liste der Orte' })).not.toContainText('Defibrillator');
  await expect(page.locator('[data-poi^="n136"], [data-poi="n12652733601"]')).toHaveCount(0);
  expect(await axe(page)).toEqual([]);
  await card.getByRole('button', { name: 'Orte schließen' }).click();
  const field = await searchField(page);
  await field.fill('Defibrillator');
  await expect(page.getByRole('listbox', { name: 'Treffer' })).toHaveCount(0);
});

test('Suche versteht Art, Name und „offen“', PHONE, async ({ page }) => {
  test.setTimeout(60_000);
  // Vormittags: alle vier Apotheken offen
  await page.clock.setFixedTime(new Date('2026-12-21T10:00:00+01:00'));
  await page.goto('/');
  const field = await searchField(page);
  const hits = page.getByRole('listbox', { name: 'Treffer' });
  await field.fill('Apotheke offen');
  // Die Suche lädt Adressen und Orte erst mit dem ersten Tippen; unter Last dauert das länger als 5 s
  await expect(hits.getByRole('option')).toHaveCount(4, { timeout: 30_000 });
  await expect(hits.getByRole('option').first()).toContainText('(Apotheke · offen bis');
  await field.fill('Bäcker');
  await expect(hits).toContainText('Bäckerei Müller');
  await field.fill('Toilette');
  await expect(hits.getByRole('option')).toHaveCount(2);
  await field.fill('Bäckerei Müller');
  await hits.getByRole('option').filter({ hasText: 'Bäckerei Müller' }).first().click();
  await expect(page.getByRole('region', { name: 'Gewählter Ort' }).getByRole('heading', { level: 2 })).toHaveText('Bäckerei Müller');
});

test('abends ist keine Apotheke offen', async ({ page }) => {
  // Um 18:17 Uhr, der Uhr der Fixtures, haben Apotheken noch offen: eine Stunde später
  await page.clock.setFixedTime(new Date('2026-12-22T19:15:00+01:00'));
  await page.goto('/');
  const field = await searchField(page);
  await field.fill('Apotheke offen');
  // Die Suche lädt Adressen und Orte erst mit dem ersten Tippen. Erst wenn sie geantwortet hat (Treffer oder keiner),
  // gilt die Aussage; unter Last dauert das Laden länger als die 5 s einer einzelnen Erwartung (27.12.2026)
  await expect(page.getByRole('listbox', { name: 'Treffer' }).or(page.getByText('Keine Adresse gefunden.'))).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Keine Adresse gefunden.')).toBeVisible();
});

for (const size of [
  { width: 360, height: 640 },
  { width: 390, height: 844 },
]) {
  test.describe(`${size.width}x${size.height}`, () => {
    test.use({ viewport: size, hasTouch: true, isMobile: true });
    test(`„Orte“ passt ohne Zeilenumbruch in die Kopfleiste (${size.width}x${size.height})`, PHONE_ONLY, async ({ page }, testInfo) => {
      await page.goto('/');
      const button = page.getByRole('button', { name: 'Orte', exact: true });
      const box = await button.boundingBox();
      expect(Math.round(box?.height ?? 0)).toBe(44);
      const head = await page.getByRole('heading', { level: 1 }).boundingBox();
      // Neben der Überschrift, innerhalb des Bilds
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(size.width);
      expect(Math.abs((box?.y ?? 0) + (box?.height ?? 0) / 2 - ((head?.y ?? 0) + (head?.height ?? 0) / 2))).toBeLessThan(12);
      await page.screenshot({ path: testInfo.outputPath(`kopf-${size.width}.png`) });
    });
  });
}
