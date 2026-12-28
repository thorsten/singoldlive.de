import AxeBuilder from '@axe-core/playwright';
import { atRest, expect, freeCentre, PHONE, searchField, test, type Page } from './support';

/**
 * „Wann habe ich Sonne?“ (Auftrag data/raw/sonne/AUFTRAG.md): Einstieg aus Hauskarte und Ortskarte, Stelle antippen
 * oder mit der Tastatur wählen, Satz, Balken, Tage, Regler mit Vorschau des Lichts, axe und Bildschirmfotos an Desktop
 * und Telefon. Die Stelle verlässt den Browser nicht. Ob Rechnung und Bild übereinstimmen, prüft sun-picture.spec.ts.
 */
const AXE = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

async function ready(page: Page) {
  await page.goto('/');
  await expect.poll(async () => Number((await page.locator('canvas').getAttribute('data-tiles')) ?? 0), { timeout: 60_000 }).toBeGreaterThan(3);
}

async function openHouse(page: Page, query: string) {
  await (await searchField(page)).fill(query);
  await page.getByRole('listbox', { name: 'Treffer' }).getByRole('option').first().click();
  const card = page.getByRole('region', { name: 'Gewähltes Haus' });
  await expect(card).toBeVisible();
  await atRest(page);
  return card;
}

async function axe(page: Page) {
  const found = await new AxeBuilder({ page }).withTags(AXE).analyze();
  expect(found.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`)).toEqual([]);
}

test('Sonne: vom Haus zur Stelle, Satz, Balken, Tage, Regler und Vorschau', PHONE, async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  await ready(page);
  const house = await openHouse(page, 'augsburger strase 1');
  const canvas = page.locator('canvas');
  await house.getByRole('button', { name: 'Wann habe ich Sonne?' }).click();
  const card = page.getByRole('region', { name: 'Wann habe ich Sonne?' });
  await expect(card.getByText('Tippen Sie auf die Stelle.')).toBeVisible();
  await card.evaluate((element) => Promise.all(element.getAnimations().map((animation) => animation.finished)));
  await atRest(page);
  await page.screenshot({ path: testInfo.outputPath('sun-pick.png') });
  await axe(page);

  // Tippen wählt die Stelle: ein Zeichen in der Stadt, ein Satz zuerst, darunter der Balken
  const before = requests.length;
  const centre = await freeCentre(page);
  await page.mouse.click(centre.x, centre.y + 30);
  await expect(canvas).toHaveAttribute('data-spot', /^-?[\d.]+ -?[\d.]+ -?[\d.]+$/);
  const sentence = card.getByTestId('sonnensatz');
  await expect(sentence).toHaveText(/^Heute (Sonne|keine)/, { timeout: 30_000 });
  await expect(card.getByTestId('sonnenbalken')).toBeVisible();
  await expect(card.getByRole('group', { name: 'Welcher Tag' }).getByRole('button')).toHaveText(['Heute', '21. Juni', '21. Dezember', 'Tag wählen']);
  await expect(card.getByText('Bei freiem Himmel. Berechnet aus Gebäuden, Gelände und Bäumen, auf einige Minuten genau.')).toBeVisible();
  // Heute und ohne Regler: Die Stadt bleibt bei jetzt
  await expect(page.getByTestId('vorschau')).toHaveCount(0);
  await expect(canvas).not.toHaveAttribute('data-light', /T/);

  // Die Stelle bleibt im Browser: Geholt werden nur ganze Dateien der Stadt und das Paket der Karte
  const spot = ((await canvas.getAttribute('data-spot')) ?? '').split(' ');
  const after = requests.slice(before).map((url) => new URL(url));
  expect(after.length).toBeGreaterThan(0);
  for (const url of after) {
    expect(url.pathname).toMatch(/^\/(city\/[\w./-]+\.(bin|json|dat)|build\/assets\/[\w.-]+\.js)$/);
    expect(url.search).toBe('');
    for (const value of spot) {
      expect(value.length < 4 || !url.href.includes(value)).toBe(true);
    }
  }

  // Ein anderer Tag: der Satz nennt ihn, oben steht gut sichtbar die Vorschau, das Licht der Stadt wechselt
  await card.getByRole('button', { name: '21. Juni' }).click();
  await expect(sentence).toHaveText(/^Am 21\. Juni (Sonne|keine)/);
  const banner = page.getByTestId('vorschau');
  await expect(banner).toHaveText(/^Vorschau: 21\. Juni, \d{1,2}:\d{2} Uhr\s*Zurück zu jetzt$/);
  await expect(canvas).toHaveAttribute('data-light', /^\d{4}-06-21T/);

  // Der Regler stellt die Uhrzeit: 12:00 Uhr Sommerzeit sind 10:00 UTC
  const slider = card.getByRole('slider', { name: 'Licht und Schatten um' });
  await slider.fill('720');
  await expect(banner).toContainText('Vorschau: 21. Juni, 12:00 Uhr');
  await expect(canvas).toHaveAttribute('data-light', /^\d{4}-06-21T10:00:00/);
  await expect(card.getByTestId('sonnenzeit')).toHaveText(/^12:00 Uhr: (Sonne|hinter Bäumen|Schatten)$/);
  await slider.focus();
  await page.keyboard.press('ArrowRight');
  await expect(banner).toContainText('12:05 Uhr');
  await expect(slider).toHaveAttribute('aria-valuetext', /^12:05 Uhr, /);
  // Die Vorschau verdeckt weder Kopf noch Karte noch Knöpfe
  const rect = await banner.boundingBox();
  const others = await page.locator('[data-block]:not([data-testid="vorschau"])').evaluateAll((elements) => elements.map((element) => element.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0).map((r) => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom })));
  for (const other of others) {
    const apart = rect === null || rect.x >= other.right || rect.x + rect.width <= other.left || rect.y >= other.bottom || rect.y + rect.height <= other.top;
    expect(apart, `Vorschau über ${JSON.stringify(other)}`).toBe(true);
  }
  await atRest(page);
  await page.screenshot({ path: testInfo.outputPath('sun-result.png') });
  await axe(page);

  // Zeiten einzeln: jeder Zustand als Wort, nicht nur als Farbe
  await card.getByText('Zeiten einzeln').click();
  const rows = await card.getByTestId('sonnenzeiten').getByRole('listitem').allTextContents();
  expect(rows.length).toBeGreaterThan(0);
  for (const row of rows) {
    expect(row).toMatch(/^\d{1,2}:\d{2} bis \d{1,2}:\d{2} Uhr: (Sonne|hinter Bäumen|Schatten)$/);
  }

  // „Zurück zu jetzt“: wieder heute, die Vorschau geht
  await banner.getByRole('button', { name: 'Zurück zu jetzt' }).click();
  await expect(banner).toHaveCount(0);
  await expect(canvas).toHaveAttribute('data-light', 'now');
  await expect(sentence).toHaveText(/^Heute /);

  // 21. Dezember und ein gewählter Tag
  await card.getByRole('button', { name: '21. Dezember' }).click();
  await expect(sentence).toHaveText(/^Am 21\. Dezember /);
  await card.getByRole('button', { name: 'Tag wählen' }).click();
  await card.getByLabel('Datum').fill('2027-03-28');
  await expect(sentence).toHaveText(/^Am 28\. März /);
  await expect(page.getByTestId('vorschau')).toContainText('Vorschau: 28. März');

  // Zurück führt zum Haus; Stelle, Zeichen und Vorschau sind weg
  await page.keyboard.press('Escape');
  await expect(page.getByRole('region', { name: 'Gewähltes Haus' })).toBeVisible();
  await expect(canvas).toHaveAttribute('data-spot', '');
  await expect(canvas).toHaveAttribute('data-light', 'now');
  await expect(page.getByTestId('vorschau')).toHaveCount(0);
});

test('Sonne: mit der Tastatur gilt die Bildmitte, auch über den Knopf in der Karte', async ({ page }) => {
  test.setTimeout(120_000);
  await ready(page);
  const house = await openHouse(page, 'augsburger strase 1');
  await house.getByRole('button', { name: 'Wann habe ich Sonne?' }).click();
  const card = page.getByRole('region', { name: 'Wann habe ich Sonne?' });
  const canvas = page.locator('canvas');
  await expect(card.getByRole('heading', { name: 'Wann habe ich Sonne?' })).toBeFocused();
  // Eingabetaste in der Stadt wählt die Stelle in der Bildmitte statt eines Hauses
  await canvas.focus();
  await page.keyboard.press('Enter');
  await expect(canvas).toHaveAttribute('data-spot', /\d/);
  await expect(card.getByTestId('sonnensatz')).toHaveText(/^Heute (Sonne|keine)/, { timeout: 30_000 });
  await expect(page.getByRole('region', { name: 'Gewähltes Haus' })).toHaveCount(0);
  const first = await canvas.getAttribute('data-spot');
  // Stadt verschieben, dann der Knopf: eine andere Stelle
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await atRest(page);
  await card.getByRole('button', { name: 'Stelle in der Bildmitte wählen' }).click();
  await expect.poll(() => canvas.getAttribute('data-spot')).not.toBe(first);
  await expect(card.getByTestId('sonnensatz')).toHaveText(/^Heute (Sonne|keine)/, { timeout: 30_000 });
  // × schließt alles
  await card.getByRole('button', { name: 'Sonne schließen' }).click();
  await expect(card).toHaveCount(0);
  await expect(canvas).toHaveAttribute('data-spot', '');
});

test('Sonne: aus der Karte eines Orts und zurück', PHONE, async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  await ready(page);
  await (await searchField(page)).fill('Bäckerei Müller');
  await page.getByRole('listbox', { name: 'Treffer' }).getByRole('option').filter({ hasText: 'Bäckerei Müller' }).first().click();
  const place = page.getByRole('region', { name: 'Gewählter Ort' });
  await expect(place).toBeVisible();
  const name = await place.getByRole('heading').textContent();
  await atRest(page);
  await place.getByRole('button', { name: 'Wann habe ich Sonne?' }).click();
  const card = page.getByRole('region', { name: 'Wann habe ich Sonne?' });
  await expect(card.getByText('Tippen Sie auf die Stelle.')).toBeVisible();
  await card.evaluate((element) => Promise.all(element.getAnimations().map((animation) => animation.finished)));
  await atRest(page);
  const centre = await freeCentre(page);
  await page.mouse.click(centre.x, centre.y);
  await expect(card.getByTestId('sonnensatz')).toHaveText(/^Heute (Sonne|keine)/, { timeout: 30_000 });
  await page.screenshot({ path: testInfo.outputPath('sun-place.png') });
  await page.keyboard.press('Escape');
  await expect(page.getByRole('region', { name: 'Gewählter Ort' }).getByRole('heading')).toHaveText(name ?? '');
});

test('Sonne: die Vorschau liegt in jeder Breite frei', async ({ page }) => {
  test.setTimeout(180_000);
  for (const width of [800, 1024, 1100, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await ready(page);
    const house = await openHouse(page, 'augsburger strase 1');
    await house.getByRole('button', { name: 'Wann habe ich Sonne?' }).click();
    const card = page.getByRole('region', { name: 'Wann habe ich Sonne?' });
    await card.evaluate((element) => Promise.all(element.getAnimations().map((animation) => animation.finished)));
    await atRest(page);
    await page.locator('canvas').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('canvas')).toHaveAttribute('data-spot', /\d/);
    await card.getByRole('button', { name: '21. Juni' }).click();
    const banner = page.getByTestId('vorschau');
    await expect(banner).toContainText('Vorschau: 21. Juni');
    const rect = await banner.boundingBox();
    const others = await page.locator('[data-block]:not([data-testid="vorschau"])').evaluateAll((elements) => elements.map((element) => element.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0).map((r) => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom })));
    expect(rect).not.toBeNull();
    if (rect === null) {
      return;
    }
    expect(rect.x, `Breite ${width}`).toBeGreaterThanOrEqual(0);
    expect(rect.x + rect.width, `Breite ${width}`).toBeLessThanOrEqual(width);
    for (const other of others) {
      const apart = rect.x + rect.width <= other.left || other.right <= rect.x || rect.y + rect.height <= other.top || other.bottom <= rect.y;
      expect(apart, `Breite ${width}: Vorschau ${JSON.stringify(rect)} über ${JSON.stringify(other)}`).toBe(true);
    }
  }
});
