import { expect, freeCentre, searchField, settle, test, type Page } from './support';

/** Ohne WebGL zeigt die Seite keine Stadt; dann soll der Test das klar sagen statt nur das Canvas zu vermissen */
async function expectWebGl(page: Page) {
  const webgl = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    return (canvas.getContext('webgl2') ?? canvas.getContext('webgl')) !== null;
  });
  expect(webgl, 'Kein WebGL im Testbrowser: Chromium mit SwiftShader starten (playwright.config.ts)').toBe(true);
}

/**
 * Bildschirmfoto des Canvas als Ausschnitt der Seite: locator.screenshot wartet, bis das Element zwei Frames lang still
 * steht, und mit Software-Rendering (Docker, CI) zeichnet die Engine beim Nachladen langsam weiter.
 */
async function shot(page: Page, path: string) {
  const box = await page.locator('canvas').boundingBox();
  if (box === null) {
    throw new Error('canvas without box');
  }
  await page.screenshot({ path, clip: box });
}

/**
 * Die 3D-Stadt im echten Browser (docs/PLAN.md Phase 3): lädt Kacheln, fliegt zu Orten, ohne Fehler in der Konsole.
 * Bildschirmfotos landen in e2e/.results: Start und Bahnhof bei Nacht (Uhr der Fixtures, 19:15 Uhr), Mittag, und alles
 * auch im Projekt „mobile“ (Telefon). Verglichen wird noch nicht pixelgenau.
 */
test('zeichnet die Stadt und fliegt zum Bahnhof', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  await page.goto('/');
  await expectWebGl(page);
  await expect(page.locator('canvas')).toBeVisible();
  await expect.poll(async () => Number((await page.locator('canvas').getAttribute('data-tiles')) ?? 0), { timeout: 60_000 }).toBeGreaterThan(3);
  await page.waitForTimeout(1500);
  await shot(page, testInfo.outputPath('start.png'));
  // Läuft die Stadt, steht die Textfassung nur noch für Screenreader da: Nach der Karte kommt nichts Sichtbares mehr
  const text = await page.getByTestId('textfassung').boundingBox();
  expect(text?.height ?? 0).toBeLessThanOrEqual(1);
  await expect(page.getByRole('region', { name: 'Nächste Züge' }).getByRole('row')).toHaveCount(5);

  await page.getByRole('button', { name: 'Bahnhof zeigen' }).click();
  await page.waitForTimeout(3000);
  await shot(page, testInfo.outputPath('bahnhof.png'));
});

test('stellt die Sonne nach der Uhrzeit', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  await page.clock.setFixedTime(new Date('2026-12-21T12:30:00+01:00'));
  await page.goto('/');
  await expectWebGl(page);
  await expect.poll(async () => Number((await page.locator('canvas').getAttribute('data-tiles')) ?? 0), { timeout: 60_000 }).toBeGreaterThan(3);
  await page.waitForTimeout(1500);
  await shot(page, testInfo.outputPath('mittag.png'));
});

test('zeigt Adresse und Höhe eines angeklickten Hauses', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/');
  await expectWebGl(page);
  const canvas = page.locator('canvas');
  await expect.poll(async () => Number((await canvas.getAttribute('data-tiles')) ?? 0), { timeout: 60_000 }).toBeGreaterThan(3);
  // Die Suche fliegt zum Haus; danach steht es in der Mitte des freien Teils neben Karte oder Blatt
  await (await searchField(page)).fill('augsburger strase 1');
  await page.getByRole('listbox', { name: 'Treffer' }).getByRole('option').first().click();
  await page.waitForTimeout(5000);
  await canvas.scrollIntoViewIfNeeded();
  const centre = await freeCentre(page);
  await page.mouse.click(centre.x, centre.y);
  const selection = page.getByRole('region', { name: 'Gewähltes Haus' });
  await expect(selection).toContainText('Augsburger Straße 1');
  await expect(selection).toContainText(/\d+,\d m hoch/);
  // Klick und Suche öffnen dieselbe Karte: nie zwei
  await expect(page.locator('[data-card]')).toHaveCount(1);
  await selection.getByRole('button', { name: 'Haus schließen' }).click();
  await expect(selection).toHaveCount(0);
});

test('zeigt ohne WebGL das Standbild', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return type.startsWith('webgl') ? null : (original as (...args: unknown[]) => RenderingContext | null).call(this, type, ...rest);
    } as typeof original;
  });
  await page.goto('/');
  const still = page.getByRole('img', { name: /Standbild von Schwabmünchen/ });
  await still.scrollIntoViewIfNeeded();
  await expect.poll(() => still.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(1600);
  await expect(page.locator('canvas')).toHaveCount(0);
  // Ohne 3D-Stadt bleiben Züge und Ladesäulen als Text sichtbar
  const text = await page.getByTestId('textfassung').boundingBox();
  expect(text?.height ?? 0).toBeGreaterThan(100);
});

test('lässt den Zug am Bahnsteig stehen, mit Zugart, Ziel und Verspätung', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  // 20 Sekunden vor der Abfahrt des RE nach Augsburg (Fixture: erwartet 18:30 UTC, eine Minute später)
  await page.clock.setFixedTime(new Date('2026-12-21T18:29:40Z'));
  await page.goto('/');
  await expectWebGl(page);
  const canvas = page.locator('canvas');
  await expect.poll(async () => Number((await canvas.getAttribute('data-tiles')) ?? 0), { timeout: 60_000 }).toBeGreaterThan(3);
  await page.getByRole('button', { name: 'Bahnhof zeigen' }).click();
  const labels = page.locator('[data-labels]');
  await expect(labels).toContainText('RE Augsburg Hbf · +1 min');
  // Der Zug nach Kempten fährt erst um 18:33 ab und ist noch nicht im Bild
  await expect(labels).not.toContainText('Kempten');
  await page.waitForTimeout(3000);
  await shot(page, testInfo.outputPath('zug.png'));
});

test('zeigt Ladesäulen in der Übersicht als kleines Zeichen und nennt nach dem Klick die Ladepunkte', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  // Selbst gebaut: Die Fixture live.json nennt noch keine Ladepunkte, Leistung und Stecker je Standort
  // (e2e/fixtures/README.md)
  // Die Zahlen stehen in /api/live und im ersten HTML (live-data)
  for (const url of ['**/api/live', '/']) {
    await page.route(url, async (route) => {
      const response = await route.fetch();
      const body = (await response.text()).replace(/"id":\s*"900001"/, '$&,"available":1,"occupied":1,"withoutStatus":0,"powerKw":150,"connectors":["DC Fahrzeugkupplung Typ Combo 2 (CCS)"]');
      await route.fulfill({ response, body });
    });
  }
  await page.goto('/');
  await expectWebGl(page);
  const canvas = page.locator('canvas');
  await expect.poll(async () => Number((await canvas.getAttribute('data-tiles')) ?? 0), { timeout: 60_000 }).toBeGreaterThan(3);
  await page.getByRole('button', { name: 'SingoldLive: ganze Stadt zeigen' }).click();
  await page.waitForTimeout(3000);
  // Musterstraße 1 liegt am rechten Rand der ganzen Stadt; ein Zeichen steht erst, wenn es ganz im Bild ist
  const charger = page.getByRole('button', { name: 'Ladesäule Musterstraße 1: frei' });
  if (!(await charger.isVisible())) {
    await canvas.focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await canvas.evaluate((element) => element.blur());
    await page.waitForTimeout(2500);
  }

  // Musterstraße 1 (frei) liegt neben dem Bahnhof. Das Zeichen ist ein Knopf fester Größe, keine Stecknadel im Bild
  const dot = page.getByRole('button', { name: 'Ladesäule Musterstraße 1: frei' });
  await expect(dot).toBeVisible({ timeout: 15_000 });
  const box = await dot.boundingBox();
  expect(box?.width).toBe(28);
  expect(box?.height).toBe(28);
  await shot(page, testInfo.outputPath('ladesaeulen-uebersicht.png'));

  await dot.click();
  const card = page.getByRole('region', { name: 'Gewählte Ladesäule' });
  await expect(card).toContainText('Musterstraße 1');
  await expect(card).toContainText('Ladesäule: frei. 1 von 2 Ladepunkten frei.');
  await expect(card).toContainText('Laut Ladesäulenregister: 150 kW, DC Fahrzeugkupplung Typ Combo 2 (CCS).');
  await expect(card).toContainText('Quelle: Singoldstrom (Ladesäulenregister)');
  // Die Stadt fliegt hin: In der Nähe steht das Schild mit dem Wort, auch das lässt sich anklicken
  const label = page.locator('[data-charging="free"]');
  await expect(label).toBeVisible({ timeout: 15_000 });
  await expect(dot).toBeHidden();
  await card.getByRole('button', { name: 'Auswahl schließen' }).click();
  await expect(card).toHaveCount(0);
  await page.waitForTimeout(2500);
  await label.click();
  await expect(card).toContainText('Musterstraße 1');
  await shot(page, testInfo.outputPath('ladesaeule-gewaehlt.png'));
});

test('zeigt Ladesäulen mit Farbe und Wort', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  await page.goto('/');
  await expectWebGl(page);
  const canvas = page.locator('canvas');
  await expect.poll(async () => Number((await canvas.getAttribute('data-tiles')) ?? 0), { timeout: 60_000 }).toBeGreaterThan(3);
  // Fixture: Musterstraße 1 (frei) liegt wenige Meter neben dem Bahnhof
  await page.getByRole('button', { name: 'Bahnhof zeigen' }).click();
  await page.waitForTimeout(3000);
  const free = page.locator('[data-charging="free"]');
  await expect(free).toHaveText('Ladesäule: frei');
  // Das Wort steht erst, wenn der Flug nah genug ist; unter Last dauert das länger als die drei Sekunden
  await expect(free).toBeVisible({ timeout: 30_000 });
  const label = await free.boundingBox();
  const frame = await canvas.boundingBox();
  expect(label).not.toBeNull();
  expect(frame).not.toBeNull();
  if (label !== null && frame !== null) {
    expect(label.x).toBeGreaterThan(frame.x);
    expect(label.x + label.width).toBeLessThan(frame.x + frame.width);
    expect(label.y).toBeGreaterThan(frame.y);
    expect(label.y + label.height).toBeLessThan(frame.y + frame.height);
  }
  await shot(page, testInfo.outputPath('ladesaeule.png'));
});

test('legt Solarmodule der Dachanlagen auf die Dächer', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  // Mittags, damit die Module im Bild zu erkennen sind
  await page.clock.setFixedTime(new Date('2026-12-21T12:30:00+01:00'));
  await page.goto('/');
  await expectWebGl(page);
  const canvas = page.locator('canvas');
  await page.getByRole('button', { name: 'Bahnhof zeigen' }).click();
  // Fixture plants.json: 9,6 kW auf einem Haus westlich des Bahnhofs, 24 Module; die anderen Anlagen liegen fern
  // jedes Gebäudes oder sind keine Dachanlagen
  await expect.poll(async () => Number((await canvas.getAttribute('data-modules')) ?? 0), { timeout: 60_000 }).toBeGreaterThan(0);
  await page.waitForTimeout(3000);
  await shot(page, testInfo.outputPath('solar.png'));
});

test('zoomt mit dem Mausrad bis nah an die Häuser unter dem Zeiger', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Mausrad nur am Desktop');
  test.setTimeout(90_000);
  await page.goto('/');
  await expectWebGl(page);
  const canvas = page.locator('canvas');
  await expect.poll(async () => Number((await canvas.getAttribute('data-tiles')) ?? 0), { timeout: 60_000 }).toBeGreaterThan(3);
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  if (box === null) {
    throw new Error('canvas without box');
  }
  // Ein Haus im vorderen Teil des Bildes, weit vor dem Blickpunkt in der Mitte
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.8);
  for (let k = 0; k < 40; k++) {
    await page.mouse.wheel(0, -300);
    await page.waitForTimeout(80);
  }
  // Bis zur Grenze von 20 m an die Fläche heran, nicht in der Luft stehen geblieben
  await expect.poll(async () => Number(await canvas.getAttribute('data-distance')), { timeout: 10_000 }).toBeLessThan(21);
  expect(Number(await canvas.getAttribute('data-height'))).toBeLessThan(40);
});

test('zieht die Stadt mit der linken Maustaste, ohne sie zu drehen; die rechte dreht', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Maustasten nur am Desktop');
  test.setTimeout(90_000);
  await page.goto('/');
  await expectWebGl(page);
  const canvas = page.locator('canvas');
  await expect.poll(async () => Number((await canvas.getAttribute('data-tiles')) ?? 0), { timeout: 60_000 }).toBeGreaterThan(3);
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  if (box === null) {
    throw new Error('canvas without box');
  }
  const azimuth = async () => Number(await canvas.getAttribute('data-azimuth'));
  const target = async () => (await canvas.getAttribute('data-target')) ?? '';
  const drag = async (button: 'left' | 'right') => {
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.4);
    await page.mouse.down({ button });
    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.6, { steps: 8 });
    await page.mouse.up({ button });
    // Nachlauf der Dämpfung abwarten: Sie läuft je Bild, unter Last also länger als die Zeit allein sagt
    await settle(page, 1500);
  };
  await expect.poll(azimuth, { timeout: 10_000 }).not.toBeNaN();
  const startAzimuth = await azimuth();
  const startTarget = await target();

  await drag('left');
  expect(await azimuth()).toBeCloseTo(startAzimuth, 1);
  expect(await target()).not.toBe(startTarget);

  await drag('right');
  expect(Math.abs((await azimuth()) - startAzimuth)).toBeGreaterThan(5);
});

test('setzt eigene Module auf „Mein Haus“ und dreht ein geschätztes Dach', async ({ page, isMobile }, testInfo) => {
  test.setTimeout(120_000);
  // Mittags, damit die Module im Bild zu erkennen sind
  await page.clock.setFixedTime(new Date('2026-12-21T12:30:00+01:00'));
  await page.goto('/');
  await expectWebGl(page);
  const canvas = page.locator('canvas');
  await expect.poll(async () => Number((await canvas.getAttribute('data-tiles')) ?? 0), { timeout: 60_000 }).toBeGreaterThan(3);
  // Altmühlstraße 6 steht nur in OpenStreetMap: Satteldach geschätzt, Kachel −3/2
  await (await searchField(page)).fill('altmühlstr. 6');
  await page.getByRole('listbox', { name: 'Treffer' }).getByRole('option').first().click();
  await page.getByRole('button', { name: 'Als mein Haus merken' }).click();

  // Sobald die Kachel des Hauses geladen ist, bietet die Karte die Einstellungen an
  const solar = page.getByRole('button', { name: 'Solarmodule' });
  await expect(solar).toBeVisible({ timeout: 60_000 });
  if (isMobile) {
    await shot(page, testInfo.outputPath('mein-haus-telefon.png'));
  }
  await solar.click();
  const sides = page.getByRole('group', { name: 'Seite des Dachs' });
  await sides.getByRole('button', { name: 'Sonnenseite' }).click();
  await expect.poll(async () => Number((await canvas.getAttribute('data-home-modules')) ?? 0), { timeout: 20_000 }).toBeGreaterThan(0);
  await page.waitForTimeout(3000);
  await shot(page, testInfo.outputPath('mein-haus-module.png'));

  await page.getByRole('button', { name: 'Dach drehen' }).click();
  await expect.poll(() => canvas.getAttribute('data-turned'), { timeout: 20_000 }).toBe('-3,2');
  await expect.poll(async () => Number((await canvas.getAttribute('data-home-modules')) ?? 0), { timeout: 20_000 }).toBeGreaterThan(0);
  await page.waitForTimeout(3000);
  await shot(page, testInfo.outputPath('mein-haus-gedreht.png'));

  // Nur im localStorage, unter dem einen Schlüssel; nach dem Neuladen steht alles wieder da
  expect(await page.evaluate(() => Object.keys(window.localStorage))).toEqual(['singoldlive-home']);
  await page.reload();
  await (await searchField(page)).fill('altmühlstr. 6');
  await page.getByRole('listbox', { name: 'Treffer' }).getByRole('option').first().click();
  await expect(page.getByRole('button', { name: 'Als mein Haus merken' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Solarmodule' }).click({ timeout: 60_000 });
  await expect(page.getByRole('group', { name: 'Seite des Dachs' }).getByRole('button', { name: 'Sonnenseite' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Dach gedreht' })).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => canvas.getAttribute('data-turned'), { timeout: 30_000 }).toBe('-3,2');

  await page.getByRole('button', { name: 'Dach gedreht' }).click();
  await expect.poll(() => canvas.getAttribute('data-turned'), { timeout: 20_000 }).toBe('');
});

test.describe('im großen Fenster', () => {
  // Fenster des Mac mini aus Phase 1 (docs/DECISIONS.md): Dort sahen alle Stufen gleich aus, weil eine Obergrenze für alle galt
  test.use({ viewport: { width: 2560, height: 1222 }, deviceScaleFactor: 2, isMobile: false });

  test('ändert die Bildqualität die Pixelmenge', async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto('/');
    await expectWebGl(page);
    const canvas = page.locator('canvas');
    const megapixels = async () => {
      const size = await canvas.evaluate((element: HTMLCanvasElement) => element.width * element.height);
      return Math.round(size / 100_000) / 10;
    };
    const select = page.getByLabel('Bildqualität');
    const seen: number[] = [];
    for (const [value, level] of [['low', 'low'], ['medium', 'medium'], ['high', 'high']] as const) {
      await select.selectOption(value);
      await expect(canvas).toHaveAttribute('data-quality', level);
      seen.push(await megapixels());
    }
    expect(seen).toEqual([1.5, 3, 6]);
  });
});

/**
 * Gelände (docs/PLAN.md 5.7) im Produktions-Build, ohne URL-Parameter: Das Höhenraster aus dem Manifest lädt, und die
 * Engine meldet es am Canvas (data-terrain="on"). Der Blickpunkt liegt dabei auf dem Boden, nicht auf 0.
 */
test('lädt das Gelände in der ausgelieferten Seite ohne Parameter', async ({ page }) => {
  test.setTimeout(90_000);
  const raster = page.waitForResponse((response) => response.url().endsWith('/city/terrain/lod2-terrain.dat') && response.ok());
  await page.goto('/');
  await expectWebGl(page);
  expect(new URL(page.url()).search).toBe('');
  await raster;
  const canvas = page.locator('canvas');
  await expect(canvas).toHaveAttribute('data-terrain', 'on', { timeout: 60_000 });
  await expect.poll(async () => Number((await canvas.getAttribute('data-tiles')) ?? 0), { timeout: 60_000 }).toBeGreaterThan(3);
});
