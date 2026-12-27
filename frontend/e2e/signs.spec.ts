import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ChargingSite, LiveResponse } from '../src/api/types';
import { toLonLat } from '../src/engine/geo';
import { chargingSigns, roofSigns, splitSites } from '../src/engine/overview';
import { roofPlants, type PlantsCollection } from '../src/engine/solar';
import { expect, searchField, settle, test, type Page } from './support';

/**
 * Schilder (data/raw/schilder/AUFTRAG.md): Kein Schild überdeckt ein anderes, keins liegt unter einer Tafel; „Dächer“
 * und „Ladesäulen“ zeigen alle Orte im freien Teil des Bilds. Gemessen werden die echten Rechtecke im Browser.
 */
const here = dirname(fileURLToPath(import.meta.url));
const plants = (JSON.parse(readFileSync(join(here, 'fixtures', 'plants.json'), 'utf8')) as { plants: PlantsCollection }).plants;

/**
 * Selbst gebaut in der Form von /api/live, nach dem Bild der echten Antwort vom 26.12.2026 (40 Einträge): sechs am
 * selben Punkt, fünf mit nur drei Nachkommastellen, sieben außerhalb der gebauten Stadt, der Rest verteilt. Namen und
 * Zahlen sind erfunden, nur die Lage von „Gottlieb-Daimler-Straße“ stammt aus der echten Stichprobe
 * (tests/Fixtures/sources/real-singoldstrom-charging-stations.json).
 */
function builtSites(): ChargingSite[] {
  const sites: ChargingSite[] = [];
  const add = (name: string, lon: number, lat: number, available: number, occupied: number, withoutStatus: number) =>
    sites.push({ id: `built-${sites.length + 1}`, name, lon, lat, state: available > 0 ? 'free' : occupied > 0 ? 'occupied' : 'unknown', available, occupied, withoutStatus });
  for (let k = 0; k < 6; k += 1) {
    add('Gottlieb-Daimler-Straße 6', 10.7637, 48.19755, k < 2 ? 2 : 0, k === 2 ? 1 : 0, k > 2 ? 2 : 0);
  }
  for (const [lon, lat] of [
    [10.754, 48.194],
    [10.761, 48.181],
    [10.749, 48.172],
    [10.766, 48.186],
    [10.757, 48.177],
  ] as const) {
    add(`Ungefährweg ${sites.length}`, lon, lat, 0, 0, 2);
  }
  // Feste Zufallszahlen: jede Ausführung baut dieselben Orte
  let seed = 7;
  const random = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  for (let k = 0; k < 22; k += 1) {
    const at = toLonLat(-2300 + random() * 3100, -2200 + random() * 4000);
    add(`Beispielstraße ${k + 1}`, at.lon, at.lat, k % 3 === 0 ? 1 + (k % 4) : 0, k % 3 === 1 ? 2 : 0, k % 3 === 2 ? 2 : 0);
  }
  for (let k = 0; k < 7; k += 1) {
    const at = toLonLat(2500 + k * 700, k % 2 === 0 ? -4000 : 3500);
    add(`Außerhalbstraße ${k + 1}`, at.lon, at.lat, 1, 0, 0);
  }
  return sites;
}

/** Ersetzt die Ladesäulen in /api/live und im ersten HTML (live-data) */
async function withSites(page: Page, sites: ChargingSite[]): Promise<void> {
  const change = (answer: LiveResponse): LiveResponse => ({ ...answer, charging: { ...answer.charging, sites } });
  await page.route('**/api/live', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: change((await response.json()) as LiveResponse) });
  });
  await page.route('/', async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace(/(<script type="application\/json" id="live-data">)(.*?)(<\/script>)/s, (_all, open: string, json: string, close: string) => {
      return `${open}${JSON.stringify(change(JSON.parse(json) as LiveResponse)).replace(/</g, '\\u003C')}${close}`;
    });
    await route.fulfill({ response, body });
  });
}

interface Box {
  name: string;
  id: string | null;
  small?: boolean;
  members: string[];
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Rechtecke aller sichtbaren Schilder und Tafeln, dazu das Bild selbst (Bühne im Fenster) */
async function measure(page: Page): Promise<{ signs: Box[]; panels: Box[]; picture: { right: number; bottom: number } }> {
  return page.evaluate(() => {
    const box = (element: Element) => {
      const rect = element.getBoundingClientRect();
      const data = (element as HTMLElement).dataset;
      return {
        name: (element.getAttribute('aria-label') ?? element.getAttribute('title') ?? element.textContent ?? element.tagName).slice(0, 60),
        id: data['poi'] ?? null,
        small: data['busStopIcon'] !== undefined || data['chargingDot'] !== undefined,
        members: (data['members'] ?? '').split(' ').filter((id) => id !== ''),
        left: rect.left,
        top: rect.top,
        right: rect.right,
        bottom: rect.bottom,
      };
    };
    const stage = document.querySelector('canvas')?.parentElement?.getBoundingClientRect();
    const picture = { right: Math.min(window.innerWidth, stage?.right ?? 0), bottom: Math.min(window.innerHeight, stage?.bottom ?? 0) };
    const shown = (element: Element) => {
      const style = getComputedStyle(element);
      return style.display !== 'none' && style.visibility === 'visible';
    };
    const signs = [...document.querySelectorAll('[data-labels] > *')]
      .filter(shown)
      .map(box)
      .filter((sign) => sign.right > 0 && sign.left < picture.right && sign.bottom > 0 && sign.top < picture.bottom);
    const panels = [...document.querySelectorAll('[data-block]')]
      .filter(shown)
      .map(box)
      .filter((panel) => panel.right > panel.left && panel.bottom > panel.top);
    return { signs, panels, picture };
  });
}

const covers = (a: Box, b: Box): boolean => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;

/** Alle Paare, die sich überdecken: Schild auf Schild, Schild unter Tafel */
function overlaps({ signs, panels }: { signs: Box[]; panels: Box[] }): string[] {
  const found: string[] = [];
  signs.forEach((sign, index) => {
    for (const other of signs.slice(index + 1)) {
      if (covers(sign, other)) {
        found.push(`„${sign.name}“ auf „${other.name}“ (${[sign, other].map((box) => [box.left, box.top, box.right, box.bottom].map(Math.round).join(' ')).join(' | ')})`);
      }
    }
    for (const panel of panels) {
      if (covers(sign, panel)) {
        found.push(`„${sign.name}“ unter Tafel „${panel.name}“`);
      }
    }
  });
  return found;
}

/** Wartet, bis die Kamera steht und die Schilder danach neu gesetzt sind */
async function calm(page: Page): Promise<void> {
  const canvas = page.locator('canvas');
  let last = '';
  await expect
    .poll(
      async () => {
        await settle(page, 500);
        const now = `${await canvas.getAttribute('data-distance')} ${await canvas.getAttribute('data-target')} ${await canvas.getAttribute('data-azimuth')} ${await canvas.getAttribute('data-sign-runs')}`;
        const same = now === last;
        last = now;
        return same;
      },
      { timeout: 60_000 },
    )
    .toBe(true);
}

async function open(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.locator('canvas')).toHaveAttribute('data-visible-ready', /\d+/, { timeout: 90_000 });
  await expect(page.locator('canvas')).toHaveAttribute('data-signs', /\d+/, { timeout: 30_000 });
  await calm(page);
}

/** Jeder Ort steht einzeln oder in einer Gruppe im freien Teil: sichtbar, im Bild, unter keiner Tafel */
function expectAllShown(measured: Awaited<ReturnType<typeof measure>>, ids: string[]): void {
  const where = new Map<string, Box>();
  for (const sign of measured.signs) {
    for (const id of [...(sign.id === null ? [] : [sign.id]), ...sign.members]) {
      where.set(id, sign);
    }
  }
  expect(ids.filter((id) => !where.has(id))).toEqual([]);
  for (const id of ids) {
    const sign = where.get(id) as Box;
    expect(sign.left, `${sign.name} links im Bild`).toBeGreaterThanOrEqual(0);
    expect(sign.top, `${sign.name} oben im Bild`).toBeGreaterThanOrEqual(0);
    expect(sign.right, `${sign.name} rechts im Bild`).toBeLessThanOrEqual(measured.picture.right);
    expect(sign.bottom, `${sign.name} unten im Bild`).toBeLessThanOrEqual(measured.picture.bottom);
  }
}

/**
 * Misst, wenn das Bild ruht. Ein Schild, das gerade ausblendet (0,16 s) oder dessen Tafel eben erst aufging, zählt
 * noch als sichtbar: Nur was nach erneutem Warten bleibt, ist eine Überdeckung.
 */
async function quiet(page: Page): Promise<Awaited<ReturnType<typeof measure>>> {
  await calm(page);
  let measured = await measure(page);
  for (let again = 0; again < 4 && overlaps(measured).length > 0; again += 1) {
    // Länger als das Ausblenden (0,16 s), in gezeichneten Bildern gemessen; calm wartet danach, bis alles steht
    await settle(page, 300);
    await calm(page);
    measured = await measure(page);
  }
  return measured;
}

/** Nach dem Flug bildet die Schicht die Gruppen neu, einen Takt später stehen sie: warten, bis alle Orte da sind */
async function allShown(page: Page, ids: string[]): Promise<void> {
  const missing = async () => {
    const found = new Set((await measure(page)).signs.flatMap((sign) => [...(sign.id === null ? [] : [sign.id]), ...sign.members]));
    return ids.filter((id) => !found.has(id));
  };
  try {
    await expect.poll(missing, { timeout: 45_000 }).toEqual([]);
  } catch (error) {
    const gone = await missing();
    // Zustand der Engine dazu: Stand der Kamera, Zahl der Schilder und Rechenläufe
    console.log('CANVAS', JSON.stringify(await page.locator('canvas').evaluate((canvas) => ({ ...(canvas as HTMLCanvasElement).dataset }))));
    console.log('FEHLT', JSON.stringify(await page.evaluate((ids) => {
      const rect = (el: Element) => { const r = el.getBoundingClientRect(); return [(el.getAttribute('aria-label') ?? el.textContent ?? '').slice(0, 30), (el as HTMLElement).dataset['sign'] ?? '-', Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; };
      const all = [...document.querySelectorAll<HTMLElement>('[data-labels] > *')].filter((el) => getComputedStyle(el).display !== 'none');
      const hidden = all.filter((el) => ids.some((id) => el.dataset['poi'] === id || (el.dataset['members'] ?? '').split(' ').includes(id)));
      return { hidden: hidden.map(rect), all: all.map(rect), panels: [...document.querySelectorAll('[data-block]')].map(rect) };
    }, gone)));
    throw error;
  }
}

const SIZES = [
  { width: 1280, height: 800, phone: false, most: 12 },
  { width: 390, height: 844, phone: true, most: 6 },
  { width: 844, height: 390, phone: true, most: 6 },
];

for (const size of SIZES) {
  test.describe(`${size.width} × ${size.height}`, () => {
    test.use({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: 1, isMobile: size.phone, hasTouch: size.phone });

    test('kein Schild überdeckt ein anderes oder liegt unter einer Tafel', async ({ page }, testInfo) => {
      // Die Fenstergrößen stellt der Test selbst (eigenes Projekt „signs“ in playwright.config.ts)
      test.setTimeout(420_000);
      const sites = builtSites();
      await withSites(page, sites);
      await open(page);
      const check = async (state: string) => {
        const measured = await quiet(page);
        expect(overlaps(measured), state).toEqual([]);
        await page.screenshot({ path: testInfo.outputPath(`${state}.png`) });
        return measured;
      };

      // Startansicht: wenige Schilder, keins verdeckt
      const start = await check('start');
      // Am Telefon zeigt der Startblick nur den Bahnhof: Dort darf auch kein Schild ganz im Bild stehen
      if (!size.phone) {
        expect(start.signs.length, 'Schilder in der Startansicht').toBeGreaterThan(0);
      }
      // Gezählt werden Schilder mit Namen; die kleinen Zeichen von Haltestellen und Ladesäulen stehen daneben
      expect(start.signs.filter((sign) => !sign.small).length, 'Schilder in der Startansicht').toBeLessThanOrEqual(size.most);

      // Nach dem Zoomen kommen Schilder dazu
      await page.locator('canvas').focus();
      for (let k = 0; k < 3; k += 1) {
        await page.keyboard.press('+');
        await settle(page, 200);
      }
      await check('zoom');

      // Mit offener Hauskarte
      await (await searchField(page)).fill('Amselweg 1');
      await expect(page.getByRole('listbox', { name: 'Treffer' }).getByRole('option').first()).toBeVisible();
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');
      await expect(page.getByRole('region', { name: 'Gewähltes Haus' })).toBeVisible();
      await check('haus');
      await page.getByRole('button', { name: 'Haus schließen' }).click();
      // Zurück über die Stadt: Am Haus stünde kein Ort der Gruppe im Bild
      await page.getByRole('button', { name: 'SingoldLive: ganze Stadt zeigen' }).click();
      await calm(page);
      if (size.phone) {
        // Am Telefon zeigt der Startblick nur den Bahnhof: hinaus und über die Innenstadt (wie e2e/places.spec.ts)
        await page.locator('canvas').focus();
        for (const key of ['-', '-', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft']) {
          await page.keyboard.press(key);
          await settle(page, 300);
        }
        await page.locator('canvas').evaluate((element) => element.blur());
      }

      // Mit Filter „Orte“
      await page.getByRole('button', { name: 'Orte', exact: true }).click();
      await page.getByRole('button', { name: 'Essen und Trinken' }).click();
      await expect.poll(async () => Number((await page.locator('canvas').getAttribute('data-poi-signs')) ?? 0), { timeout: 30_000 }).toBeGreaterThan(0);
      await check('orte');
      await page.getByRole('button', { name: 'Orte', exact: true }).click();

      // „Ladesäulen“: alle Standorte in der Stadt im freien Teil, einzeln oder in einer Gruppe
      const spots = chargingSigns(splitSites(sites, false).inside).signs.map((sign) => sign.id);
      expect(spots.length).toBe(28);
      await page.getByRole('button', { name: 'Ladesäulen zeigen' }).click();
      await expect(page.getByRole('region', { name: 'Ansicht Ladesäulen' })).toBeVisible();
      await calm(page);
      await allShown(page, spots);
      expectAllShown(await check('ladesaeulen'), spots);
      await expect(page.getByText('Außerhalb der Karte (7)')).toBeVisible();
      const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      expect(axe.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`)).toEqual([]);
      await page.getByRole('button', { name: 'Ansicht schließen, ganze Stadt zeigen' }).click();
      await expect(page.locator('canvas')).toHaveAttribute('data-poi-signs', '0');

      // „Dächer“: alle Dachanlagen, kein Firmenname am Schild
      const roofs = roofSigns(roofPlants(plants)).signs.map((sign) => sign.id);
      await page.getByRole('button', { name: 'Dächer zeigen' }).click();
      await expect(page.getByTestId('dach-zahl')).toContainText(`${roofs.length} Dächer`);
      await calm(page);
      await allShown(page, roofs);
      const roofView = await check('daecher');
      expectAllShown(roofView, roofs);
      const names = (plants.features ?? []).flatMap((feature) => (typeof feature.properties?.name === 'string' ? [feature.properties.name] : []));
      const written = await page.locator('[data-labels] > [data-poi], [data-labels] > [data-poi-cluster]').evaluateAll((signs) => signs.map((sign) => `${sign.textContent} ${sign.getAttribute('aria-label')} ${sign.getAttribute('title')}`).join(' | '));
      expect(written).toMatch(/\d kW/);
      for (const name of names) {
        expect(written).not.toContain(name);
        await expect(page.getByRole('region', { name: 'Ansicht Dächer' })).not.toContainText(name);
      }
      const axeRoofs = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      expect(axeRoofs.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`)).toEqual([]);
      // Ein zweiter Klick auf denselben Wert schließt: die Schilder der Ansicht gehen, die ganze Stadt kommt zurück.
      // Am Telefon liegt das Blatt über den Werten: Dort schließt der Knopf im Blatt.
      await page.getByRole('button', { name: size.phone ? 'Ansicht schließen, ganze Stadt zeigen' : 'Dächer zeigen' }).click();
      await expect(page.getByRole('region', { name: 'Ansicht Dächer' })).toBeHidden();
      await expect(page.locator('canvas')).toHaveAttribute('data-poi-signs', '0');
      await check('zurueck');
    });
  });
}

// 1920 × 1080: dieselbe Anordnung wie 1280 × 800, nur mit mehr Platz. Die Regeln (Abstand, Tafeln, Rang, Obergrenze von
// zwölf Schildern auch für 1920 × 1080) beweist src/engine/signLayout.test.ts ohne Browser. Im Browser bleibt, was nur
// er zeigen kann: Mit den echten Schildern und Tafeln dieser Größe überdeckt sich nichts, und jede Ladesäule und jedes
// Dach steht im freien Teil. Zoom, Hauskarte, Filter „Orte“, axe und die Firmennamen misst der Test bei 1280 × 800.
test.describe('1920 × 1080', () => {
  test.use({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, isMobile: false, hasTouch: false });

  test('kein Schild überdeckt ein anderes oder liegt unter einer Tafel: Start, Ladesäulen, Dächer', async ({ page }, testInfo) => {
    test.setTimeout(240_000);
    const sites = builtSites();
    await withSites(page, sites);
    await open(page);
    const check = async (state: string) => {
      const measured = await quiet(page);
      expect(overlaps(measured), state).toEqual([]);
      await page.screenshot({ path: testInfo.outputPath(`${state}.png`) });
      return measured;
    };

    const start = await check('start');
    expect(start.signs.length, 'Schilder in der Startansicht').toBeGreaterThan(0);
    expect(start.signs.filter((sign) => !sign.small).length, 'Schilder in der Startansicht').toBeLessThanOrEqual(12);

    const spots = chargingSigns(splitSites(sites, false).inside).signs.map((sign) => sign.id);
    await page.getByRole('button', { name: 'Ladesäulen zeigen' }).click();
    await expect(page.getByRole('region', { name: 'Ansicht Ladesäulen' })).toBeVisible();
    await calm(page);
    await allShown(page, spots);
    expectAllShown(await check('ladesaeulen'), spots);
    await page.getByRole('button', { name: 'Ansicht schließen, ganze Stadt zeigen' }).click();
    await expect(page.locator('canvas')).toHaveAttribute('data-poi-signs', '0');

    const roofs = roofSigns(roofPlants(plants)).signs.map((sign) => sign.id);
    await page.getByRole('button', { name: 'Dächer zeigen' }).click();
    await expect(page.getByTestId('dach-zahl')).toContainText(`${roofs.length} Dächer`);
    await calm(page);
    await allShown(page, roofs);
    expectAllShown(await check('daecher'), roofs);
  });
});

for (const size of SIZES.filter((entry) => entry.width === 1280 || entry.width === 390)) {
  test.describe(`Überblick ${size.width} × ${size.height}`, () => {
    test.use({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: 1, isMobile: size.phone, hasTouch: size.phone });

    for (const [name, pick] of [
      ['nur einem Standort', (sites: ChargingSite[]) => sites.slice(20, 21)],
      ['einem Standort und einem weit außerhalb', (sites: ChargingSite[]) => [...sites.slice(12, 13), ...sites.slice(-1)]],
    ] as const) {
      test(`„Ladesäulen“ mit ${name}`, async ({ page }) => {
        test.setTimeout(180_000);
        const sites = pick(builtSites());
        await withSites(page, sites);
        await open(page);
        await page.getByRole('button', { name: 'Ladesäulen zeigen' }).click();
        await expect(page.getByRole('region', { name: 'Ansicht Ladesäulen' })).toBeVisible();
        const measured = await quiet(page);
        expect(overlaps(measured)).toEqual([]);
        const inside = splitSites(sites, false).inside;
        expect(inside).toHaveLength(1);
        expectAllShown(measured, chargingSigns(inside).signs.map((sign) => sign.id));
        // Der eine Standort bestimmt den Blick, nicht der außerhalb: Er liegt nahe der Mitte des freien Teils
        expect(Number(await page.locator('canvas').getAttribute('data-distance'))).toBeLessThan(600);
      });
    }

    test('„Ladesäulen“ ohne Standort zeigt die Startansicht und sagt, dass nichts da ist', async ({ page }) => {
      test.setTimeout(180_000);
      await withSites(page, []);
      await open(page);
      const canvas = page.locator('canvas');
      const before = await canvas.getAttribute('data-distance');
      await page.locator('canvas').focus();
      await page.keyboard.press('+');
      await page.getByRole('button', { name: 'Ladesäulen zeigen' }).click();
      await expect(page.getByTestId('lade-summe')).toHaveText('Gerade sind keine Daten zu Ladesäulen da.');
      await calm(page);
      expect(await canvas.getAttribute('data-distance')).toBe(before);
      expect(overlaps(await quiet(page))).toEqual([]);
    });
  });
}

test.describe('Schilder beim Drehen und mit der Tastatur', () => {
  test.use({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });

  test('kein Schild flackert, während die Kamera langsam dreht', async ({ page }) => {
    test.setTimeout(240_000);
    await withSites(page, builtSites());
    await open(page);
    // Näher heran: mehr Schilder, die aneinander vorbeiziehen
    await page.locator('canvas').focus();
    await page.keyboard.press('+');
    await calm(page);
    await page.evaluate(() => {
      const canvas = document.querySelector('canvas') as HTMLCanvasElement;
      const root = document.querySelector('[data-labels]') as HTMLElement;
      const log: { name: string; shown: boolean; azimuth: number }[] = [];
      (window as unknown as { signLog: typeof log }).signLog = log;
      // Ein Schild sind bis zu zwei Elemente (Name und kleines Zeichen einer Haltestelle oder Ladesäule): Es steht,
      // solange eines davon steht. Der Wechsel vom Zeichen zum Namen ist kein Kommen und Gehen.
      const keyOf = (element: HTMLElement) => element.dataset['busStop'] ?? element.dataset['busStopIcon'] ?? element.getAttribute('aria-label') ?? element.textContent ?? '';
      const state = new Map<string, boolean>();
      const standing = (key: string) => [...root.children].some((child) => keyOf(child as HTMLElement) === key && (child as HTMLElement).dataset['sign'] === 'shown');
      for (const child of root.children) {
        const key = keyOf(child as HTMLElement);
        state.set(key, standing(key));
      }
      new MutationObserver((records) => {
        for (const key of new Set(records.map((record) => keyOf(record.target as HTMLElement)))) {
          const shown = standing(key);
          if (state.get(key) !== shown) {
            state.set(key, shown);
            log.push({ name: key, shown, azimuth: Number(canvas.dataset['azimuth']) });
          }
        }
      }).observe(root, { attributes: true, attributeFilter: ['data-sign'], subtree: true });
    });
    const canvas = page.locator('canvas');
    const from = Number(await canvas.getAttribute('data-azimuth'));
    await page.keyboard.down('Shift');
    await page.mouse.move(700, 400);
    await page.mouse.down();
    for (let x = 700; x < 780; x += 1) {
      await page.mouse.move(x, 400);
      await settle(page, 60);
    }
    await page.mouse.up();
    await page.keyboard.up('Shift');
    await calm(page);
    const turned = Math.abs(Number(await canvas.getAttribute('data-azimuth')) - from);
    expect(turned).toBeGreaterThan(20);
    const log = await page.evaluate(() => (window as unknown as { signLog: { name: string; shown: boolean; azimuth: number }[] }).signLog);
    const bySign = new Map<string, { shown: boolean; azimuth: number }[]>();
    for (const entry of log) {
      bySign.set(entry.name, [...(bySign.get(entry.name) ?? []), entry]);
    }
    expect(bySign.size, 'beim Drehen wechseln Schilder').toBeGreaterThan(0);
    for (const [name, changes] of bySign) {
      // Je Schwelle höchstens ein Wechsel: Zwischen Gehen und Wiederkommen liegt ein Stück Drehung (14 px Luft statt
      // Berührung), nie ein Hin und Her an derselben Stelle
      changes.slice(1).forEach((change, index) => {
        const previous = changes[index] as { shown: boolean; azimuth: number };
        expect(change.shown, `${name} wechselt ab`).toBe(!previous.shown);
        expect(Math.abs(change.azimuth - previous.azimuth), `${name} wechselt nach ${previous.azimuth}° erst wieder bei ${change.azimuth}°`).toBeGreaterThanOrEqual(1);
      });
      expect(changes.length, `${name}: Wechsel auf ${turned.toFixed(0)}° Drehung`).toBeLessThanOrEqual(4);
    }
    expect(overlaps(await quiet(page))).toEqual([]);

    // Das ruhende Bild bleibt ruhig: Ohne Bewegung rechnet nichts neu
    const runs = await canvas.getAttribute('data-sign-runs');
    // Die eine Stelle, die Zeit braucht: „es passiert nichts“ lässt sich nur über eine Spanne zeigen (1,5 s und Bilder)
    await settle(page, 1500);
    expect(await canvas.getAttribute('data-sign-runs')).toBe(runs);
  });

  test('verborgene Schilder sind nicht mit Tab erreichbar, ein Schild mit Fokus bleibt stehen, lange Namen sind gekürzt', async ({ page }) => {
    test.setTimeout(180_000);
    await open(page);
    const state = await page.evaluate(() => {
      const all = [...document.querySelectorAll<HTMLElement>('[data-labels] > button')];
      const hidden = all.filter((sign) => sign.dataset['sign'] !== 'shown');
      return { hidden: hidden.length, reachable: hidden.filter((sign) => getComputedStyle(sign).visibility !== 'hidden' && getComputedStyle(sign).display !== 'none').length, shown: all.length - hidden.length };
    });
    expect(state.hidden, 'in der Startansicht haben nicht alle Schilder Platz').toBeGreaterThan(0);
    expect(state.reachable).toBe(0);
    expect(state.shown).toBeGreaterThan(0);

    // Ein Schild niedrigen Rangs (Haltestelle) bekommt den Fokus und bleibt, auch wenn beim Wegzoomen alles zusammenrückt
    await page.locator('[data-labels] > [data-sign="shown"][data-bus-stop], [data-labels] > [data-sign="shown"][data-bus-stop-icon]').first().evaluate((sign) => {
      sign.id = 'schild-mit-fokus';
      (sign as HTMLElement).focus();
    });
    const stop = page.locator('#schild-mit-fokus');
    await page.mouse.move(700, 420);
    for (let k = 0; k < 6; k += 1) {
      await page.mouse.wheel(0, 400);
      await settle(page, 150);
    }
    await calm(page);
    await expect(stop).toBeFocused();
    await expect(stop).toHaveAttribute('data-sign', 'shown');

    // Langer Name: am Schild gekürzt, voll im title und im Namen des Knopfs; in den Daten unverändert
    const long = 'Landwirtschaftsschule Schwabmünchen – Abteilung Hauswirtschaft';
    const sign = page.locator(`[data-landmark="${long}"]`);
    await expect(sign).toHaveAttribute('title', long);
    // Der Name des Knopfs ist sein Text: voll im DOM, nur in der Anzeige gekürzt
    await expect(sign).toHaveText(long);
    expect(await sign.getAttribute('aria-label')).toBeNull();
    expect(await sign.locator('span').evaluate((label) => [getComputedStyle(label).maxWidth, getComputedStyle(label).textOverflow])).toEqual(['200px', 'ellipsis']);

    // Alle Orte bleiben über die Suche erreichbar
    await (await searchField(page)).fill('Landwirtschaftsschule');
    await expect(page.getByRole('listbox', { name: 'Treffer' }).getByRole('option').first()).toContainText('Landwirtschaftsschule');
  });
});
