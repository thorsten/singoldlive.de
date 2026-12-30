import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import type { LiveResponse, WarningsBlock } from '../src/api/types';
import { frostItem, severeItem, staleBlock, warningItem, warningsBlock } from '../src/test/warnings';
import { atRest, expect, NOW, PHONE, settle, test, type Page } from './support';

/**
 * Amtliche Wetterwarnungen (data/raw/warnungen/AUFTRAG.md): Band, Karte, Tastatur, axe, keine Überdeckung mit Schildern
 * und Tafeln, Kiosk. Der Block „warnings“ ist selbst gebaut (src/test/warnings.ts) in der Form, die
 * App\Live\View\WarningsView liefert und tests/Functional/Live/WarningsTest.php am Backend prüft; e2e/fixtures/live.json
 * hat nur den echten ohne Warnung. Die Uhr steht wie überall auf Dienstag, 22.12.2026, 18:17 Uhr.
 */
const live = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'live.json'), 'utf8')) as LiveResponse;

async function serve(page: Page, warnings: WarningsBlock | undefined) {
  // Der echte Block ohne Warnung aus der Fixture weicht dem selbst gebauten; undefined: ganz ohne den Block
  const { warnings: _real, ...rest } = live;
  const data: LiveResponse = { ...rest, generatedAt: NOW.toISOString(), ...(warnings === undefined ? {} : { warnings }) };
  const body = JSON.stringify(data);
  await page.route('**/api/live', (route) => route.fulfill({ contentType: 'application/json', body }));
  // Das erste HTML trägt dieselben Daten, wie beim Server (templates/app.html.twig)
  await page.route('/', async (route) => {
    const response = await route.fetch();
    const html = (await response.text()).replace(
      /(<script type="application\/json" id="live-data">).*?(<\/script>)/s,
      (_, open: string, close: string) => `${open}${body.replace(/</g, '\\u003C')}${close}`,
    );
    await route.fulfill({ response, body: html });
  });
}

const band = (page: Page) => page.getByRole('button', { name: /^Amtliche Wetterwarnung ansehen/ });
const card = (page: Page) => page.getByRole('region', { name: 'Amtliche Wetterwarnung', exact: true });
const NO_WARNING = /keine (amtliche )?(wetter)?warnung/i;

interface Box {
  name: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Sichtbare Tafeln (data-block) und sichtbare Schilder der Stadt, in Bildschirmpunkten */
async function boxes(page: Page): Promise<{ panels: Box[]; signs: Box[] }> {
  return page.evaluate(() => {
    const shown = (element: Element) => {
      const style = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return style.display !== 'none' && style.visibility === 'visible' && rect.width > 0 && rect.height > 0;
    };
    const box = (element: Element) => {
      const rect = element.getBoundingClientRect();
      const name = (element as HTMLElement).dataset['block'] === 'warning' ? 'Warnband' : (element.getAttribute('aria-label') ?? element.getAttribute('aria-labelledby') ?? element.textContent ?? element.tagName).slice(0, 50);
      return { name, left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
    };
    return {
      panels: [...document.querySelectorAll('[data-block]')].filter(shown).map(box),
      signs: [...document.querySelectorAll('[data-labels] > *')]
        .filter(shown)
        .map(box)
        .filter((sign) => sign.right > 0 && sign.left < window.innerWidth && sign.bottom > 0 && sign.top < window.innerHeight),
    };
  });
}

const covers = (a: Box, b: Box): boolean => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;

/** Was das Band überdeckt oder was es überdeckt: andere Tafeln und Schilder */
function onBand({ panels, signs }: { panels: Box[]; signs: Box[] }): string[] {
  const warning = panels.find((panel) => panel.name === 'Warnband');
  if (warning === undefined) {
    return ['kein Warnband'];
  }
  return [...panels.filter((panel) => panel !== warning), ...signs].filter((other) => covers(warning, other)).map((other) => `„${other.name}“`);
}

/** Wartet, bis die Stadt gezeichnet ist, die Kamera steht und die Schilder an ihrer Stelle sind */
async function signsSet(page: Page) {
  await expect(page.locator('canvas')).toHaveAttribute('data-signs', /\d+/, { timeout: 60_000 });
  await atRest(page);
}

test('eine Warnung steht als Band unter dem Kopf und öffnet ihre Karte, auch mit der Tastatur', PHONE, async ({ page }, info) => {
  test.setTimeout(90_000);
  await serve(page, warningsBlock([warningItem()]));
  await page.goto('/');

  const button = band(page);
  await expect(button).toBeVisible();
  await expect(button).toContainText('Amtliche WARNUNG vor WINDBÖEN');
  await expect(button).toContainText('Stufe 1 von 4 · bis Mittwoch 04:00 Uhr');
  // Stufe als Wort und als Ziffer im Zeichen, nicht nur als Farbe
  await expect(button.locator('svg text')).toHaveText('1');
  await expect(page.getByTestId('warnmeldung')).toHaveAttribute('role', 'status');

  // Unter dem Kopf, im Bild, auf keiner anderen Tafel
  const head = await page.locator('section[aria-labelledby="schlagzeile"]').boundingBox();
  const box = await button.boundingBox();
  const size = page.viewportSize();
  expect(head).not.toBeNull();
  expect(box).not.toBeNull();
  expect(box?.y ?? 0).toBeGreaterThanOrEqual((head?.y ?? 0) + (head?.height ?? 0));
  expect(box?.y ?? 0).toBeLessThanOrEqual((head?.y ?? 0) + (head?.height ?? 0) + 12);
  expect(box?.x ?? -1).toBeGreaterThanOrEqual(0);
  expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(size?.width ?? 0);
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  await signsSet(page);
  expect(onBand(await boxes(page))).toEqual([]);
  await page.screenshot({ path: info.outputPath('band.png') });

  // Das Band steht still: keine Animation, kein Übergang, dieselbe Stelle nach einer Sekunde
  expect(await button.evaluate((element) => [getComputedStyle(element).animationName, getComputedStyle(element).transitionDuration])).toEqual(['none', '0s']);
  await settle(page, 1000);
  expect(await button.boundingBox()).toEqual(box);

  // Tastatur: Eingabe öffnet die Karte, der Fokus liegt auf ihrer Überschrift, Escape schließt und gibt ihn zurück
  await button.focus();
  await page.keyboard.press('Enter');
  await expect(card(page)).toBeVisible();
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  await expect(card(page).getByRole('heading', { level: 2, name: 'Amtliche WARNUNG vor WINDBÖEN' })).toBeFocused();
  await expect(card(page)).toContainText('Gültig von Dienstag, 22.12.2026, 18:00 Uhr bis Mittwoch, 23.12.2026, 04:00 Uhr.');
  await expect(card(page).getByTestId('warntext')).toHaveText('Es treten Windböen mit Geschwindigkeiten um 55 km/h (15 m/s, 30 kn, Bft 7) aus westlicher Richtung auf.');
  await expect(card(page)).toContainText('Herausgeber: DWD / Nationales Warnzentrum Offenbach');
  await expect(card(page)).toContainText('Stand 18:15 Uhr. Wetterwarnungen: Deutscher Wetterdienst, CC BY 4.0.');
  await expect(card(page).getByRole('link', { name: 'Alle Warnungen beim DWD' })).toHaveAttribute('href', 'https://www.wettergefahren.de');
  await expect(card(page)).toContainText('SingoldLive ist kein Warndienst und meldet sich nicht von selbst.');
  await expect(card(page).locator('img')).toHaveCount(0);
  // Karte und Band liegen nicht übereinander
  await settle(page, 400);
  const open = await card(page).boundingBox();
  const still = await button.boundingBox();
  expect((still?.y ?? 0) + (still?.height ?? 0)).toBeLessThanOrEqual((open?.y ?? 0) + 0.5);
  expect((open?.y ?? 0) + (open?.height ?? 0)).toBeLessThanOrEqual((size?.height ?? 0) + 0.5);
  await page.screenshot({ path: info.outputPath('karte.png') });

  await page.keyboard.press('Escape');
  await expect(card(page)).toHaveCount(0);
  await expect(button).toBeFocused();
  await expect(button).toHaveAttribute('aria-expanded', 'false');
});

test('axe findet nichts am Band und an der offenen Karte', PHONE, async ({ page }) => {
  test.setTimeout(90_000);
  await serve(page, warningsBlock([severeItem(), warningItem(), frostItem()]));
  await page.goto('/');
  await expect(band(page)).toBeVisible();
  const check = async () => {
    const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    return result.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`);
  };
  expect(await check()).toEqual([]);

  await band(page).click();
  await expect(card(page).getByRole('heading', { level: 2, name: '3 amtliche Wetterwarnungen' })).toBeVisible();
  await expect(card(page).getByRole('heading', { level: 3 })).toHaveText(['Amtliche UNWETTERWARNUNG vor ORKANARTIGEN BÖEN', 'Amtliche WARNUNG vor WINDBÖEN', 'Amtliche WARNUNG vor FROST']);
  // Bis das Blatt hereingeglitten ist: Vorher misst axe den Kontrast gegen eine halb durchsichtige Tafel
  await settle(page, 400);
  expect(await check()).toEqual([]);
});

test('mehrere Warnungen: die höchste Stufe im Band, sie bleibt bei „Nur Stadt“ und überdeckt kein Schild', PHONE, async ({ page }, info) => {
  test.setTimeout(120_000);
  await serve(page, warningsBlock([severeItem(), warningItem(), frostItem()]));
  await page.goto('/');

  const button = band(page);
  await expect(button).toContainText('Amtliche UNWETTERWARNUNG vor ORKANARTIGEN BÖEN');
  await expect(button).toContainText('Stufe 3 von 4 · bis Mittwoch 04:00 Uhr · und 2 weitere');
  await expect(button.locator('svg text')).toHaveText('3');
  await expect(page.getByRole('alert')).toHaveText('Amtliche UNWETTERWARNUNG vor ORKANARTIGEN BÖEN und 2 weitere');

  await signsSet(page);
  // Im ersten Blick des Telefons steht kein Schild ganz im Bild, seit die Ladesäulen die echten sind und keine mehr am
  // Bahnhof liegt: Der Blick rückt nach Westen, bis eines steht (das Schild „Bahnhof“ am linken Rand)
  for (let step = 0; step < 6 && (await boxes(page)).signs.length === 0; step += 1) {
    await page.locator('canvas').focus();
    for (let press = 0; press < 8; press += 1) {
      await page.keyboard.press('ArrowLeft');
    }
    await page.locator('canvas').evaluate((element) => element.blur());
    await signsSet(page);
  }
  const normal = await boxes(page);
  expect(normal.signs.length, 'Die Stadt zeigt Schilder, sonst prüft der Test nichts').toBeGreaterThan(0);
  expect(onBand(normal)).toEqual([]);
  await page.screenshot({ path: info.outputPath('unwetter.png') });

  // „Nur Stadt“ blendet den Kopf aus, das Band ab Stufe 3 von 4 nicht; darunter steht weiter kein Schild
  await page.getByRole('button', { name: 'Nur Stadt' }).click();
  await expect(page.locator('section[aria-labelledby="schlagzeile"]')).toBeHidden();
  await expect(button).toBeVisible();
  await signsSet(page);
  const pure = await boxes(page);
  expect(onBand(pure)).toEqual([]);
  const size = page.viewportSize();
  const box = await button.boundingBox();
  expect(box?.y ?? -1).toBeGreaterThanOrEqual(0);
  expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(size?.width ?? 0);
  await page.screenshot({ path: info.outputPath('nur-stadt.png') });
  // Die Karte geht auch von hier auf
  await page.getByRole('button', { name: 'Nur Stadt' }).click();
  await expect(page.locator('section[aria-labelledby="schlagzeile"]')).toBeVisible();
});

test('eine Warnung niedriger Stufe verschwindet bei „Nur Stadt“', async ({ page }) => {
  await serve(page, warningsBlock([warningItem()]));
  await page.goto('/');
  await expect(band(page)).toBeVisible();
  await page.getByRole('button', { name: 'Nur Stadt' }).click();
  await expect(band(page)).toBeHidden();
});

test('ohne Warnung steht nichts Neues im Bild, und „Himmel“ nennt den Stand', PHONE, async ({ page }) => {
  await serve(page, warningsBlock());
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(band(page)).toHaveCount(0);
  await expect(page.getByTestId('warnmeldung')).toHaveCount(0);

  await page.getByRole('button', { name: 'Himmel zeigen' }).click();
  await expect(page.getByTestId('warnzeile')).toHaveText('Keine amtliche Wetterwarnung für Schwabmünchen. Stand 18:15 Uhr.');
});

for (const [name, block] of [
  ['veraltet', staleBlock()],
  ['fehlt in der Antwort', undefined],
] as const) {
  test(`Quelle ${name}: „gerade nicht abrufbar“ mit Link zum DWD, nirgends „keine Warnung“`, PHONE, async ({ page }) => {
    await serve(page, block);
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(band(page)).toHaveCount(0);

    await page.getByRole('button', { name: 'Himmel zeigen' }).click();
    const line = page.getByTestId('warnzeile');
    await expect(line).toContainText('Wetterwarnungen gerade nicht abrufbar.');
    await expect(line.getByRole('link', { name: 'Warnungen beim DWD' })).toHaveAttribute('href', 'https://www.dwd.de/warnungen');
    // Sichtbar oder nur für Screenreader: Die ganze Seite sagt es nirgends
    expect(await page.evaluate(() => document.body.textContent ?? '')).not.toMatch(NO_WARNING);
  });
}

test('eine Warnung aus einem alten Abruf bleibt stehen, solange sie nach eigener Zeit gilt, mit dem Hinweis', async ({ page }) => {
  await serve(page, staleBlock([severeItem()]));
  await page.goto('/');
  await expect(band(page)).toContainText('Stufe 3 von 4 · bis Mittwoch 04:00 Uhr · Gerade nicht abrufbar, letzter Stand 18:15 Uhr.');
  expect(await page.evaluate(() => document.body.textContent ?? '')).not.toMatch(NO_WARNING);

  // 04:00 Uhr am Mittwoch: abgelaufen, das Band ist weg, obwohl die Antwort die Warnung noch nennt
  await page.clock.setFixedTime(new Date('2026-12-23T04:00:30+01:00'));
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(band(page)).toHaveCount(0);
  expect(await page.evaluate(() => document.body.textContent ?? '')).not.toMatch(NO_WARNING);
});

test('Text mit <script> und Sonderzeichen steht als Text in der Karte', PHONE, async ({ page }) => {
  const description = 'Böen <script>window.hacked = 1</script> & "Sturm" <img src=x onerror="window.hacked = 2">\n  zweite Zeile > 100 km/h';
  await serve(
    page,
    warningsBlock([
      warningItem({
        headline: 'Amtliche WARNUNG vor <b>WINDBÖEN</b>',
        description,
        instruction: '</script><script>window.hacked = 3</script>',
      }),
    ]),
  );
  let dialogs = 0;
  page.on('dialog', (dialog) => {
    dialogs += 1;
    void dialog.dismiss();
  });
  await page.goto('/');
  await expect(band(page)).toContainText('Amtliche WARNUNG vor <b>WINDBÖEN</b>');
  await band(page).click();

  expect(await card(page).getByTestId('warntext').evaluate((element) => element.textContent)).toBe(description);
  expect(await card(page).getByTestId('warnhinweis').evaluate((element) => element.textContent)).toBe('</script><script>window.hacked = 3</script>');
  // Der Zeilenumbruch bleibt sichtbar: zwei Zeilen
  await expect(card(page).getByTestId('warntext')).toHaveCSS('white-space-collapse', 'preserve-breaks');
  await expect(card(page).locator('script, img, b')).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { hacked?: number }).hacked)).toBeUndefined();
  expect(dialogs).toBe(0);
});

test('der Kiosk zeigt das Band ohne Bedienung', PHONE, async ({ page }, info) => {
  test.setTimeout(60_000);
  await serve(page, warningsBlock([severeItem(), warningItem()]));
  await page.goto('/kiosk');

  const shown = page.getByTestId('warnband');
  await expect(shown).toContainText('Amtliche UNWETTERWARNUNG vor ORKANARTIGEN BÖEN');
  await expect(shown).toContainText('Stufe 3 von 4 · bis Mittwoch 04:00 Uhr · und 1 weitere');
  // Nichts zu bedienen, wie in kiosk.spec.ts: Die Schilder der Stadt liegen in einem Bereich mit inert
  expect(await page.locator('a, button, input, select, textarea, [tabindex]').evaluateAll((elements) => elements.filter((element) => element.closest('[inert]') === null).length)).toBe(0);

  // Im Kopf, im Bild, über den Werten
  const panels = await page.locator('main [data-block]').evaluateAll((elements) => elements.map((element) => element.getBoundingClientRect().toJSON() as DOMRect));
  expect(panels).toHaveLength(3);
  const [head, values] = panels as [DOMRect, DOMRect, DOMRect];
  const box = await shown.boundingBox();
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(head.bottom);
  expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(head.right);
  expect(head.bottom).toBeLessThanOrEqual(values.top);
  await page.screenshot({ path: info.outputPath('kiosk.png') });
});
