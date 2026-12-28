import { atRest, expect, freeCentre, searchField, test, type Page } from './support';

/**
 * „Wann habe ich Sonne?“: Rechnung und Bild stimmen überein (Auftrag data/raw/sonne/AUFTRAG.md). An drei Stellen am
 * Boden sucht der Test am 21. Juni einen Wechsel zwischen Sonne und Schatten aus dem Balken der Karte, stellt den Regler
 * 40 Minuten davor und danach und misst im gezeichneten Bild die Helligkeit rund um das Zeichen: Wo die Karte Sonne
 * nennt, ist der Boden im Bild deutlich heller als dort, wo sie Schatten nennt. Die Rechnung läuft im Worker gegen
 * Dreiecke, das Bild über die Schattenkarte der Grafik: zwei getrennte Wege zum selben Ergebnis.
 */
const SPOTS = [{ address: 'augsburger strase 1' }, { address: 'singoldstr 1' }, { address: 'bahnhofstr 5' }] as const;

/** Versätze zur freien Bildmitte in Pixeln: Der Test nimmt den ersten, der am Boden liegt und einen Wechsel hat */
const OFFSETS = [
  [0, 70],
  [0, 110],
  [100, 60],
  [-100, 60],
  [150, 0],
  [-150, 0],
  [0, -110],
  [120, -90],
  [-120, -90],
] as const;

/** Minuten, die der Regler vom Wechsel wegrückt: weit genug, dass der Schattenrand das Zeichen sicher verlassen hat */
const AWAY = 40;

/** Mittlere Helligkeit (0 bis 255) auf einem Ring um einen Punkt des Bilds, außerhalb des Zeichens */
async function brightness(page: Page, x: number, y: number): Promise<number> {
  return page.evaluate(
    ([px, py]) =>
      new Promise<number>((resolve, reject) => {
        const canvas = document.querySelector('canvas');
        if (canvas === null) {
          reject(new Error('no canvas'));
          return;
        }
        canvas.addEventListener(
          'citycapture',
          (event) => {
            const picture = (event as CustomEvent<HTMLCanvasElement>).detail;
            const box = canvas.getBoundingClientRect();
            const scale = picture.width / box.width;
            const context = picture.getContext('2d');
            const values: number[] = [];
            for (let k = 0; k < 16; k++) {
              const angle = (k / 16) * Math.PI * 2;
              const data = context?.getImageData(Math.round((px - box.left + Math.cos(angle) * 15) * scale), Math.round((py - box.top + Math.sin(angle) * 15) * scale), 1, 1).data;
              values.push(0.2126 * (data?.[0] ?? 0) + 0.7152 * (data?.[1] ?? 0) + 0.0722 * (data?.[2] ?? 0));
            }
            // Median: Ein Stück Hauswand oder der Schattenrand auf dem Ring verfälscht ihn nicht
            values.sort((a, b) => a - b);
            resolve(((values[7] ?? 0) + (values[8] ?? 0)) / 2);
          },
          { once: true },
        );
        canvas.dispatchEvent(new CustomEvent('capturerequest'));
      }),
    [x, y] as const,
  );
}

const minutes = (text: string) => Number(text.split(':')[0]) * 60 + Number(text.split(':')[1]);

for (const spot of SPOTS) {
  test(`Sonne: Schatten im Bild wie im Balken, ${spot.address}`, async ({ page }, testInfo) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    const canvas = page.locator('canvas');
    await expect.poll(async () => Number((await canvas.getAttribute('data-tiles')) ?? 0), { timeout: 60_000 }).toBeGreaterThan(3);
    await (await searchField(page)).fill(spot.address);
    await page.getByRole('listbox', { name: 'Treffer' }).getByRole('option').first().click();
    await atRest(page);
    await page.getByRole('region', { name: 'Gewähltes Haus' }).getByRole('button', { name: 'Wann habe ich Sonne?' }).click();
    const card = page.getByRole('region', { name: 'Wann habe ich Sonne?' });
    await card.evaluate((element) => Promise.all(element.getAnimations().map((animation) => animation.finished)));
    await atRest(page);
    const centre = await freeCentre(page);
    let at = { x: 0, y: 0 };
    let change: { from: number; to: number; state: string } | undefined;
    for (const [dx, dy] of OFFSETS) {
      at = { x: centre.x + dx, y: centre.y + dy };
      const before = await canvas.getAttribute('data-spot');
      await page.mouse.click(at.x, at.y);
      // Erst wenn das Zeichen an der neuen Stelle sitzt, gilt der Text der Karte für sie
      const moved = await expect
        .poll(() => canvas.getAttribute('data-spot'), { timeout: 3000 })
        .not.toBe(before)
        .then(
          () => true,
          () => false,
        );
      if (!moved) {
        continue;
      }
      await expect(card).toContainText(/Stelle (am Boden|an einer Wand|auf einem Dach)/);
      if (!((await card.textContent()) ?? '').includes('Stelle am Boden')) {
        continue;
      }
      await card.getByRole('button', { name: '21. Juni' }).click();
      await expect(card.getByTestId('sonnensatz')).toHaveText(/^Am 21\. Juni /, { timeout: 30_000 });
      const rows = (await card.getByTestId('sonnenzeiten').locator('li').allTextContents()).map((row) => {
        const [, from = '', to = '', state = ''] = /^(\S+) bis (\S+) Uhr: (.+)$/.exec(row) ?? [];
        return { from: minutes(from), to: minutes(to), state };
      });
      // Ein Wechsel zwischen Sonne und Schatten, beide Seiten lang genug und im Bereich des Reglers
      change = rows.find((row, k) => {
        const next = rows[k + 1];
        return next !== undefined && new Set([row.state, next.state]).size === 2 && [row.state, next.state].every((state) => state === 'Sonne' || state === 'Schatten') && row.to - row.from >= AWAY + 20 && next.to - next.from >= AWAY + 20 && row.to - AWAY >= 300 && row.to + AWAY <= 1260;
      });
      if (change !== undefined) {
        break;
      }
    }
    expect(change, 'keine Stelle am Boden mit einem Wechsel zwischen Sonne und Schatten').toBeDefined();
    if (change === undefined) {
      return;
    }
    const slider = card.getByRole('slider', { name: 'Licht und Schatten um' });
    const measured: Record<string, number> = {};
    for (const minute of [change.to - AWAY, change.to + AWAY]) {
      await slider.fill(String(minute));
      const label = (await card.getByTestId('sonnenzeit').textContent()) ?? '';
      const state = label.split(': ')[1] ?? '';
      // Das Licht gleitet 0,3 s zum neuen Stand
      await page.waitForTimeout(500);
      await atRest(page);
      measured[state] = await brightness(page, at.x, at.y);
      await page.screenshot({ path: testInfo.outputPath(`sun-${spot.address.replaceAll(' ', '-')}-${state}.png`) });
    }
    console.log(`${spot.address}: Wechsel um ${Math.floor(change.to / 60)}:${String(change.to % 60).padStart(2, '0')} Uhr, Helligkeit ${JSON.stringify(measured)}`);
    testInfo.annotations.push({ type: 'Helligkeit', description: JSON.stringify({ change: change.to, ...measured }) });
    expect(Object.keys(measured).sort()).toEqual(['Schatten', 'Sonne']);
    expect(measured['Sonne'] ?? 0).toBeGreaterThan((measured['Schatten'] ?? 0) * 1.12);
  });
}
