import { expect, PHONE, settle, test, type Page } from './support';

/**
 * Bushaltestellen in der Stadt (data/raw/avv/AUFTRAG.md): Masten mit Bus-Zeichen, Namen aus der Nähe, Karte mit Linien
 * und Rufbus. Bildschirmfotos der ganzen Seite in e2e/.results: Übersicht bei Nacht (Uhr der Fixtures, 18:17 Uhr),
 * Krankenhaus gewählt (Desktop und Telefon), Bahnhof mit Zug und Bus.
 */
async function cityReady(page: Page) {
  await page.goto('/');
  const canvas = page.locator('canvas');
  await expect.poll(async () => Number((await canvas.getAttribute('data-tiles')) ?? 0), { timeout: 60_000 }).toBeGreaterThan(3);
  await expect(canvas).toHaveAttribute('data-bus-stops', '21', { timeout: 15_000 });
}

/**
 * Übersicht: ganze Stadt, dann mit der Taste „-“ hinauszoomen, bis das Zeichen des Krankenhauses (am Westrand des
 * Startblicks) im Bild steht. Der CSS2DRenderer hängt ein Schild erst ins Dokument, wenn es einmal im Bild war.
 */
async function overview(page: Page) {
  await page.getByRole('button', { name: 'SingoldLive: ganze Stadt zeigen' }).click();
  await settle(page, 2500);
  const canvas = page.locator('canvas');
  const icon = page.locator('[data-bus-stop-icon="de:09772:7203"]');
  const size = page.viewportSize() ?? { width: 0, height: 0 };
  // Rechteck in einem Zug lesen: Zwischen „gibt es das Zeichen?“ und boundingBox nahm die Schicht es unter Last wieder
  // aus dem Dokument, und boundingBox wartete dann bis zum Ende des Tests (27.12.2026, Projekt mobile)
  const boxOf = () =>
    icon.evaluateAll((elements) => {
      const rect = elements[0]?.getBoundingClientRect();
      return rect === undefined ? null : { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    });
  for (let step = 0; step < 40; step += 1) {
    const box = await boxOf();
    const inside = box !== null && box.x > 0 && box.y > 80 && box.x + box.width < size.width && box.y + box.height < size.height - 140;
    // Im Bild und weit genug weg, dass das Zeichen (nicht der Name) steht: auch nach einem Takt der Engine noch so
    if (inside && (await icon.isVisible())) {
      // Eine Stufe weiter weg als nötig, damit das Zeichen auch nach kleinen Bewegungen der Kamera stehen bleibt
      await canvas.focus();
      await page.keyboard.press('-');
      await settle(page, 900);
      const again = await boxOf();
      if ((await icon.isVisible()) && again !== null && again.x > 0 && again.y > 80 && again.x + again.width < size.width && again.y + again.height < size.height - 140) {
        return;
      }
    }
    await canvas.focus();
    // Nicht gefunden oder weit draußen (am Telefon steht das Krankenhaus nach „ganze Stadt“ gut 2500 px links): erst
    // hinauszoomen, sonst in Schritten von einem Achtel des Abstands dorthin schieben
    const far = box !== null && (box.x < -size.width || box.x > 2 * size.width || box.y < -size.height || box.y > 2 * size.height);
    const toward = box === null ? 'ArrowLeft' : box.x <= 0 ? 'ArrowLeft' : box.x + box.width >= size.width ? 'ArrowRight' : box.y <= 80 ? 'ArrowUp' : 'ArrowDown';
    const key = box === null || inside || far ? (step % 2 === 0 || inside ? '-' : toward) : toward;
    const before = await canvas.getAttribute('data-target');
    await page.keyboard.press(key);
    // Unter Last (CI) kommt eine Verschiebung nicht immer an: Wirkung abwarten, sonst zählt die Stufe nicht
    if (key !== '-') {
      await expect
        .poll(() => canvas.getAttribute('data-target'), { timeout: 3000 })
        .not.toBe(before)
        .catch(() => undefined);
    }
    await settle(page, 400);
  }
  throw new Error('Krankenhaus nicht im Bild');
}

/** Fokus weg vom Canvas, sonst steht der Tastaturhinweis im Bildschirmfoto */
async function blur(page: Page) {
  await page.locator('canvas').evaluate((element) => element.blur());
  await settle(page, 500);
}

/**
 * Selbst geändert: der echte Fahrplan aus public/city/stops-avv.json mit einer Gültigkeit bis Ende 2027, damit die Karte
 * Linien zeigt (der echte gilt nur bis 31.12.2025, dazu der Test „abgelaufen“ unten).
 */
async function validTimetable(page: Page) {
  await page.route('**/city/stops-avv.json', async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace('"validTo": "2025-12-31"', '"validTo": "2027-12-31"');
    await route.fulfill({ response, body });
  });
}

function overlap(a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

test('zeigt jede Haltestelle mit Schild in zwei Zeichenaufrufen, aus der Ferne als Zeichen', PHONE, async ({ page, isMobile }, testInfo) => {
  test.setTimeout(90_000);
  await cityReady(page);
  const canvas = page.locator('canvas');
  await expect(canvas).toHaveAttribute('data-bus-stop-calls', '2');
  await overview(page);
  await settle(page, 1500);
  // Lerchenstraße und Fellhornstraße fahren laut Fahrplan keine Linie: kein Schild
  await expect(page.locator('[data-bus-stop-icon="de:09772:7219"]')).toHaveCount(0);
  await expect(page.locator('[data-bus-stop-icon="de:09772:7269"]')).toHaveCount(0);
  const icon = page.locator('[data-bus-stop-icon="de:09772:7203"]');
  await expect(icon).toBeVisible();
  const box = await icon.boundingBox();
  // Trefferfläche am Telefon mindestens 44 px
  // Ganze Pixel: Die Verschiebung des CSS2DRenderers ergibt Bruchteile (44,0000019 px)
  expect(Math.round(box?.width ?? 0)).toBe(isMobile ? 44 : 32);
  expect(Math.round(box?.height ?? 0)).toBe(isMobile ? 44 : 32);
  await blur(page);
  await page.screenshot({ path: testInfo.outputPath('haltestellen-uebersicht-nacht.png') });
});

test('zeigt die Haltestellen am Tag', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  await page.clock.setFixedTime(new Date('2026-12-21T12:30:00+01:00'));
  await cityReady(page);
  await overview(page);
  await blur(page);
  await expect(page.locator('[data-bus-stop-icon="de:09772:7203"]')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('haltestellen-uebersicht-tag.png') });
});

test('öffnet das Krankenhaus mit Linien, Rufbus und „Hierher laufen“', PHONE, async ({ page, isMobile }, testInfo) => {
  test.setTimeout(90_000);
  await validTimetable(page);
  await cityReady(page);
  await overview(page);
  // Klick auf das Zeichen der Übersicht (fliegt hin). Am Element ausgelöst: Nahe der 1600 m wechselt die Engine im Takt
  // zwischen Zeichen und Name, ein Mausklick träfe dann ins Leere. Sichtbarkeit und Größe prüft der Test der Übersicht.
  await page.locator('[data-bus-stop-icon="de:09772:7203"]').dispatchEvent('click');
  const card = page.getByRole('region', { name: 'Gewählte Bushaltestelle' });
  await expect(card.getByRole('heading', { level: 2 })).toHaveText('Krankenhaus');
  await expect(card).toContainText('Bushaltestelle · mit Wartehäuschen und Bank');
  await expect(card.getByRole('list', { name: 'Linien' }).getByRole('listitem')).toHaveCount(3);
  await expect(card).toContainText('704nach Gessertshausen Bahnhof oder Schwabmünchen Bahnhof');
  await expect(card.getByTestId('rufbus')).toContainText('Hält hier auf Bestellung. Heute 6 bis 24 Uhr');
  await expect(card.getByRole('link', { name: 'Beim AVV buchen' })).toHaveAttribute('rel', 'noopener');
  await expect(card).toContainText('Laut Fahrplan, ohne Verspätungen und Ausfälle.');
  // Die Stadt fliegt hin, dann steht der Name am Mast; auch er ist ein Knopf mit 44 px am Telefon
  const label = page.locator('[data-bus-stop="de:09772:7203"]');
  await expect(label).toBeVisible({ timeout: 15_000 });
  const box = await label.boundingBox();
  if (isMobile) {
    // Ganze Pixel: Die Verschiebung des CSS2DRenderers ergibt Bruchteile (43,99998 px bei min-h-11)
    expect(Math.round(box?.height ?? 0)).toBeGreaterThanOrEqual(44);
  }
  await settle(page, 2500);
  await blur(page);
  await page.screenshot({ path: testInfo.outputPath('krankenhaus-gewaehlt.png') });

  await card.getByRole('button', { name: 'Hierher laufen' }).click();
  await expect(page.getByRole('region', { name: 'Weg' }).getByRole('combobox').last()).toHaveValue('Bushaltestelle Krankenhaus');
});

test('sagt beim echten, abgelaufenen Fahrplan „Fahrplan abgelaufen“', async ({ page }) => {
  test.setTimeout(90_000);
  await cityReady(page);
  await overview(page);
  // Klick auf das Zeichen der Übersicht (fliegt hin). Am Element ausgelöst: Nahe der 1600 m wechselt die Engine im Takt
  // zwischen Zeichen und Name, ein Mausklick träfe dann ins Leere. Sichtbarkeit und Größe prüft der Test der Übersicht.
  await page.locator('[data-bus-stop-icon="de:09772:7203"]').dispatchEvent('click');
  const card = page.getByRole('region', { name: 'Gewählte Bushaltestelle' });
  await expect(card).toContainText('Fahrplan abgelaufen.');
  await expect(card).toContainText('Gültig vom 15.12.2024 bis 31.12.2025.');
});

test('zeigt am Bahnhof Zug und Bus, ohne dass das Schild der Haltestelle das Zugschild verdeckt', PHONE, async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  // 20 Sekunden vor der Abfahrt des RE nach Augsburg (wie in city.spec.ts)
  await page.clock.setFixedTime(new Date('2026-12-22T17:29:40Z'));
  await cityReady(page);
  await page.getByRole('button', { name: 'Bahnhof zeigen' }).click();
  const labels = page.locator('[data-labels]');
  await expect(labels).toContainText('RE Augsburg Hbf · +1 min');
  const bus = page.locator('[data-bus-stop="de:09772:7200"]');
  // Im festen Blick liegt der Mast am Rand der Karte „Bahnhof“ (Desktop) oder am Rand des Bilds (Telefon): Dort ist
  // sein Schild ausgeblendet, bis es Platz hat
  await expect(bus).toBeAttached({ timeout: 15_000 });
  await settle(page, 3000);
  const train = labels.getByText('RE Augsburg Hbf · +1 min');
  // Beide Schilder im Bild: am schmalen Telefon den Blick zurückziehen, bis Bus und Zug darin stehen
  const size = page.viewportSize() ?? { width: 0, height: 0 };
  const inView = (box: { x: number; y: number; width: number; height: number } | null) =>
    box !== null && box.x >= 0 && box.y >= 0 && box.x + box.width <= size.width && box.y + box.height <= size.height;
  // Neben dem festen Schild „Bahnhof“ ist für das Schild am Mast selten Platz: Dann steht sein kleines Zeichen
  // (data/raw/schilder/AUFTRAG.md). Geprüft wird, was steht.
  const icon = page.locator('[data-bus-stop-icon="de:09772:7200"]');
  const standing = async () => ((await bus.isVisible()) ? bus : (await icon.isVisible()) ? icon : null);
  const ready = async () => {
    const sign = await standing();
    return sign !== null && inView(await sign.boundingBox()) && (await train.isVisible()) && inView(await train.boundingBox());
  };
  // Erst messen, wenn Kamera und Schilder stehen: Unter Last kommt das Bild Sekunden nach dem Tastendruck
  const canvas = page.locator('canvas');
  const still = async () => {
    let last = '';
    await expect
      .poll(
        async () => {
          await settle(page, 600);
          const now = `${await canvas.getAttribute('data-distance')} ${await canvas.getAttribute('data-sign-runs')}`;
          const same = now === last;
          last = now;
          return same;
        },
        { timeout: 30_000 },
      )
      .toBe(true);
  };
  await still();
  for (let step = 0; step < 14 && !(await ready()); step += 1) {
    await page.locator('canvas').focus();
    await page.keyboard.press('-');
    await still();
  }
  await page.locator('canvas').evaluate((element) => element.blur());
  await still();
  expect(await ready()).toBe(true);
  // Der Mast trägt nur das Bus-Zeichen, nicht noch einmal den Namen
  await expect(bus).toHaveAttribute('aria-label', 'Bushaltestelle Bahnhof');
  await expect(bus).not.toContainText('Bahnhof');
  const sign = await standing();
  const busBox = (await sign?.boundingBox()) ?? null;
  const trainBox = await train.boundingBox();
  expect(busBox).not.toBeNull();
  expect(trainBox).not.toBeNull();
  if (busBox !== null && trainBox !== null) {
    expect(overlap(busBox, trainBox)).toBe(false);
  }
  await page.screenshot({ path: testInfo.outputPath('bahnhof-zug-und-bus.png') });
});
