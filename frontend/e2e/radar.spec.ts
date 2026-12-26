import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { LiveResponse } from '../src/api/types';
import type { RadarResponse } from '../src/engine/radar';
import { expect, test, type Page } from './support';

const fixtures = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');
const live = JSON.parse(readFileSync(join(fixtures, 'live.json'), 'utf8')) as LiveResponse;
const front = JSON.parse(readFileSync(join(fixtures, 'radar-front.json'), 'utf8')) as RadarResponse;

/** Die Front aus der Fixture läuft am Abend (Lauf 19:15 Uhr); für Bilder bei Tageslicht um sieben Stunden vorverlegt */
const SHIFT_MS = -7 * 3_600_000;
const shifted = (iso: string): string => new Date(Date.parse(iso) + SHIFT_MS).toISOString();
const noonFront: RadarResponse = {
  ...front,
  updatedAt: front.updatedAt === null ? null : shifted(front.updatedAt),
  run: front.run === null ? null : shifted(front.run),
  frames: front.frames.map((frame) => ({ ...frame, time: shifted(frame.time) })),
};
/** Uhr des Tests: Minuten nach dem Lauf des Radars (12:15 Uhr). Die Front rückt je fünf Minuten eine Zelle nach Osten */
const at = (minutes: number): Date => new Date(Date.parse('2026-12-21T12:15:00+01:00') + minutes * 60_000);

const NEUTRAL = 'Schwabmünchen, live';
/** Eine Viertelstunde nach dem Lauf: Die Front steht über der Westhälfte der Stadt */
const ARRIVING = { state: 'falling', mmH: 1, startsAt: null, text: 'Es regnet in Schwabmünchen, laut Radar auch noch um 14:15 Uhr.', headline: NEUTRAL, sky: 'leichter Regen, Wind 24 km/h' } as const;
/** Eine Dreiviertelstunde nach dem Lauf: Die Front ist durch */
const OVER_TOWN = { state: 'falling', mmH: 6, startsAt: null, text: 'Es regnet in Schwabmünchen, laut Radar auch noch um 14:15 Uhr.', headline: NEUTRAL, sky: 'Regen, Wind 24 km/h' } as const;
/** Zum Lauf: Die Front steht noch vier Kilometer westlich */
const COMING = {
  state: 'coming',
  mmH: 0,
  startsAt: at(15).toISOString(),
  text: 'Regen in etwa 15 Minuten, laut Radar auch noch um 14:15 Uhr.',
  headline: 'Regen in etwa 15 Minuten.',
  sky: 'bewölkt, Wind 24 km/h',
} as const;

/**
 * /api/live und /api/radar mit der Front von Westen. Selbst gebaut aus den Fixtures: Wetter wie im Regen-Test in
 * sky.spec.ts, der Block rain in der Form von App\Live\View\LiveView (tests/Functional/Live/RadarTest.php prüft ihn am
 * Backend), die Stärke über der Stadt wie in tests/Support/BuiltRadar.php (0,25 mm in fünf Minuten sind 3 mm je Stunde,
 * gemittelt über die neun Zellen um die Stadtmitte).
 */
async function serveFront(page: Page, now: Date, rain: { state: 'falling' | 'coming'; mmH: number; startsAt: string | null; text: string; headline: string; sky: string }) {
  const data: LiveResponse = {
    ...live,
    generatedAt: now.toISOString(),
    // Die Überschrift der Fixture spricht von Schnee; hier steht, was zum Regen passt (HeadlineRules, Regel 4), sonst
    // der neutrale Text der Seite
    headline: { ...live.headline, text: rain.headline },
    values: live.values.map((value) => (value.key === 'sky' ? { ...value, value: '4,1 °C', detail: rain.sky } : value)),
    weather: { ...live.weather, weatherCode: 63, snowing: false, snowfall: 0, snowDepth: 0, temperature: 4.1, precipitation: 1.2, cloudCover: 60, windSpeed: 24, windDirection: 270, visibility: 20_000 },
    rain: {
      updatedAt: now.toISOString(),
      stale: false,
      source: front.source,
      state: rain.state,
      kind: 'rain',
      startsAt: rain.startsAt,
      endsAt: null,
      mmH: rain.mmH,
      peakMmH: 12,
      text: rain.text,
    },
  };
  const body = JSON.stringify(data);
  await page.route('**/api/live', (route) => route.fulfill({ contentType: 'application/json', body }));
  await page.route('**/api/radar', (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(noonFront) }));
  await page.route('/', async (route) => {
    const response = await route.fetch();
    const html = (await response.text()).replace(
      /(<script type="application\/json" id="live-data">).*?(<\/script>)/s,
      (_, open: string, close: string) => `${open}${body.replace(/</g, '\\u003C')}${close}`,
    );
    await route.fulfill({ response, body: html });
  });
  await page.clock.setFixedTime(now);
}

async function city(page: Page) {
  await page.goto('/');
  const canvas = page.locator('canvas');
  await expect.poll(async () => Number((await canvas.getAttribute('data-tiles')) ?? 0), { timeout: 60_000 }).toBeGreaterThan(3);
  return canvas;
}

/** data-radar am Canvas: mittlere Nässe über der West- und der Osthälfte der Stadt, 0 bis 1 */
async function wetness(page: Page): Promise<{ west: number; east: number }> {
  const label = (await page.locator('canvas').getAttribute('data-radar')) ?? '';
  const match = /^west:([\d.]+) east:([\d.]+)$/.exec(label);
  return match === null ? { west: -1, east: -1 } : { west: Number(match[1]), east: Number(match[2]) };
}

/** Die Startansicht zeigt nur die Stadtmitte: für das Bild mit der Tastatur herauszoomen, bis die ganze Stadt drauf ist */
async function overview(page: Page) {
  await page.locator('canvas').focus();
  for (let step = 0; step < 12; step++) {
    await page.keyboard.press('Minus');
  }
  await page.waitForTimeout(3000);
}

/**
 * Regenradar in der Stadt (docs/PLAN.md Phase 9): Regen fällt nur, wo das Radar etwas zeigt. Die Bilder landen in
 * e2e/.results.
 */
test('lässt es im Westen der Stadt regnen, solange die Front den Osten nicht erreicht hat', async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  await serveFront(page, at(15), ARRIVING);
  await city(page);
  await expect.poll(async () => (await wetness(page)).west, { timeout: 30_000 }).toBeGreaterThan(0.2);
  // Nicht genau 0: Zwischen nassen und trockenen Zellen blendet die Stadt weich über
  expect((await wetness(page)).east).toBeLessThan(0.1);
  await overview(page);
  await page.screenshot({ path: testInfo.outputPath('front-west-nass.png') });
});

test('lässt es über der ganzen Stadt regnen, wenn die Front durch ist', async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  await serveFront(page, at(45), OVER_TOWN);
  await city(page);
  await expect.poll(async () => (await wetness(page)).east, { timeout: 30_000 }).toBeGreaterThan(0.2);
  expect((await wetness(page)).west).toBeGreaterThan(0.2);
  await overview(page);
  await page.screenshot({ path: testInfo.outputPath('front-stadt-nass.png') });
});

test('zeigt in der Ansicht Himmel die Radarkarte mit Schieber, Legende und Satz', async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  await serveFront(page, at(0), COMING);
  await page.goto('/');
  await page.getByRole('button', { name: /Himmel/ }).click();
  const view = page.getByRole('region', { name: 'Ansicht Himmel' });
  await expect(view.getByRole('img', { name: /Radarkarte, Messung, 12:15 Uhr, jetzt/ })).toBeVisible();
  await expect(view.getByText(/vor allem im Westen von Schwabmünchen/)).toBeVisible();
  await expect(view.getByText('mm je Stunde ab')).toBeVisible();

  await expect(view.getByText('Regen in etwa 15 Minuten, laut Radar auch noch um 14:15 Uhr.')).toBeVisible();
  // Der Schieber ändert nur die Karte: mit der Tastatur eine halbe Stunde voraus, das ist Vorhersage
  const slider = view.getByRole('slider', { name: /Zeit der Radarkarte/ });
  // Erst wenn die Stadt den Regen gestellt hat: Unter Last kommt data-radar später als die Karte der Ansicht
  const canvas = page.locator('canvas');
  await expect(canvas).toHaveAttribute('data-radar', /./, { timeout: 60_000 });
  let before = await canvas.getAttribute('data-radar');
  await expect
    .poll(
      async () => {
        await page.waitForTimeout(1500);
        const now = await canvas.getAttribute('data-radar');
        const same = now === before;
        before = now;
        return same;
      },
      { timeout: 30_000 },
    )
    .toBe(true);
  await slider.focus();
  for (let step = 0; step < 6; step++) {
    await page.keyboard.press('ArrowRight');
  }
  await expect(view.getByRole('img', { name: /Radarkarte, Vorhersage, 12:45 Uhr, in 30 Minuten/ })).toBeVisible();
  expect(await page.locator('canvas').getAttribute('data-radar')).toBe(before);
  await page.screenshot({ path: testInfo.outputPath('radarkarte.png') });
});
