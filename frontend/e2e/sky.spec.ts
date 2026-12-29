import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { LiveResponse } from '../src/api/types';
import { CLOUDS } from '../src/engine/sky';
import { atRest, expect, test, type Page } from './support';

const live = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'live.json'), 'utf8')) as LiveResponse;

/** Andere Live-Daten als die Fixture: im ersten HTML (id="live-data") und unter /api/live */
async function serveLive(page: Page, data: LiveResponse) {
  const body = JSON.stringify(data);
  await page.route('**/api/live', (route) => route.fulfill({ contentType: 'application/json', body }));
  await page.route('/', async (route) => {
    const response = await route.fetch();
    const html = (await response.text()).replace(
      /(<script type="application\/json" id="live-data">).*?(<\/script>)/s,
      (_, open: string, close: string) => `${open}${body.replace(/</g, '\\u003C')}${close}`,
    );
    await route.fulfill({ response, body: html });
  });
}

async function city(page: Page) {
  await page.goto('/');
  const canvas = page.locator('canvas');
  await expect.poll(async () => Number((await canvas.getAttribute('data-tiles')) ?? 0), { timeout: 60_000 }).toBeGreaterThan(3);
  return canvas;
}

/**
 * Himmel aus dem Wetter (docs/PLAN.md Phase 5). Was gezeichnet wird, steht für Tests in data-sky am Canvas; die Bilder
 * landen in e2e/.results.
 */
test('zeichnet Wolken, Schneefall, Nebel und Schneedecke nach dem Wetter', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  // Fixture: Schneefall, bedeckt, 4 cm Schnee, 4200 m Sicht
  const canvas = await city(page);
  await expect(canvas).toHaveAttribute('data-sky', `clouds:${CLOUDS} snow fog:4200 cover`);
  await atRest(page);
  await page.screenshot({ path: testInfo.outputPath('schnee.png') });
});

test('zeichnet Regen ohne Schneedecke', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  // Selbst gebaut aus der Fixture: Regen am Mittag, Wind aus Westen
  await serveLive(page, {
    ...live,
    weather: { ...live.weather, weatherCode: 63, snowing: false, snowfall: 0, snowDepth: 0, precipitation: 1.2, cloudCover: 50, windSpeed: 24, windDirection: 270, visibility: 20_000 },
  });
  await page.clock.setFixedTime(new Date('2026-12-21T12:30:00+01:00'));
  const canvas = await city(page);
  await expect(canvas).toHaveAttribute('data-sky', `clouds:${CLOUDS / 2} rain`);
  await atRest(page);
  await page.screenshot({ path: testInfo.outputPath('regen.png') });
});

/**
 * Veraltete Daten nach docs/PLAN.md 5.1, alle vier Quellen zugleich. Selbst gebaut aus der Fixture, in der Form, in
 * der App\Live\View\LiveView veraltete Blöcke ausliefert (tests/Functional/Live/ApiTest.php prüft sie am Backend).
 */
test('zeigt bei veralteten Daten keinen Zug, graue Säulen, neutrale Module und klaren Himmel', async ({ page }) => {
  test.setTimeout(90_000);
  const none = 'keine aktuellen Daten';
  await serveLive(page, {
    ...live,
    values: live.values.map((value) => ({ ...value, stale: true, ...(value.key === 'roofs' ? {} : { value: none, detail: '' }) })),
    trains: { ...live.trains, stale: true, departures: [] },
    solar: { ...live.solar, stale: true, glow: null },
    charging: {
      ...live.charging,
      stale: true,
      chargePoints: null,
      live: false,
      available: null,
      occupied: null,
      outOfService: null,
      unknown: null,
      withoutLive: null,
      sites: live.charging.sites.map((site) => ({ ...site, state: 'unknown' as const })),
    },
    weather: {
      ...live.weather,
      stale: true,
      temperature: null,
      weatherCode: null,
      cloudCover: null,
      precipitation: null,
      snowfall: null,
      snowing: null,
      snowDepth: null,
      windSpeed: null,
      windDirection: null,
      visibility: null,
    },
  });
  // 20 Sekunden vor der Abfahrt des RE nach Augsburg: mit frischen Daten stünde er am Bahnsteig
  await page.clock.setFixedTime(new Date('2026-12-21T18:29:40Z'));
  const canvas = await city(page);
  await page.getByRole('button', { name: 'Bahnhof zeigen' }).click();
  await atRest(page);

  // Wetter: klarer Himmel nach Sonnenstand
  await expect(canvas).toHaveAttribute('data-sky', 'clear');
  // Solar: Module neutral
  await expect(canvas).toHaveAttribute('data-glow', 'neutral');
  // Züge: keine Zugbewegung
  await expect(page.locator('[data-train]')).toHaveCount(0);
  // Ladesäulen: alle grau
  await expect(page.locator('[data-charging="unknown"]').first()).toHaveText(/Ladesäule/);
  await expect(page.locator('[data-charging="free"], [data-charging="occupied"]')).toHaveCount(0);
  await expect(page.getByText(none).first()).toBeVisible();
});
