import { atRest, expect, freeCentre, PHONE, searchField, test } from './support';

/**
 * Wege durch die Stadt (docs/PLAN.md, Wege): Haus wählen, „Zum Bahnhof“, Band in der Stadt, Länge, Dauer und
 * Wegbeschreibung. Gerechnet wird im Browser; im Netzwerkprotokoll darf keine Adresse und keine Koordinate stehen.
 * Bildschirmfotos für Desktop und Telefon landen in e2e/.results (route.png).
 */
test('plant den Weg von einem Haus zum Bahnsteig, ohne die Adresse zu senden', PHONE, async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  await page.goto('/');
  const canvas = page.locator('canvas');
  await expect.poll(async () => Number((await canvas.getAttribute('data-tiles')) ?? 0), { timeout: 60_000 }).toBeGreaterThan(3);
  // Haus wählen: über die Suche hinfliegen, dann das Haus in der Bildmitte anklicken
  await (await searchField(page)).fill('augsburger strase 1');
  await page.getByRole('listbox', { name: 'Treffer' }).getByRole('option').first().click();
  await atRest(page);
  const centre = await freeCentre(page);
  await page.mouse.click(centre.x, centre.y);
  const house = page.getByRole('region', { name: 'Gewähltes Haus' });
  await expect(house).toContainText('Augsburger Straße 1');
  // Die Gehzeit rechnet erst die offene Karte
  await expect(house.getByRole('button', { name: /^Zum Bahnhof etwa \d+ min zu Fuß$/ })).toBeVisible();
  await house.getByRole('button', { name: /^Zum Bahnhof/ }).click();

  const planner = house;
  await expect(planner.locator('[data-route-summary]')).toHaveText(/^(Los um \d\d:\d\d Uhr|etwa \d+ min)/);
  await expect(planner.getByRole('list', { name: /^Wegbeschreibung von Augsburger Straße 1 nach Gleis 3, Richtung Augsburg$/ })).toBeAttached();
  await expect(canvas).toHaveAttribute('data-route', /^\d+$/);
  await expect(page.locator('[data-route="start"]')).toHaveText('Start');
  await expect(page.locator('[data-route="end"]')).toHaveText('Bahnsteig');
  // Kamerafahrt und Figur abwarten, dann ruht das Bild
  // Blick auf die Route: am Telefon ohne Ruhe (support.ts, atRest)
  await atRest(page, { turning: true });
  await page.screenshot({ path: testInfo.outputPath('route.png') });
  testInfo.annotations.push({ type: 'route', description: (await planner.innerText()).replace(/\s+/g, ' ') });

  // Keine Adresse, keine Koordinate, kein Weg in der URL oder in einer Anfrage
  expect(new URL(page.url()).search + new URL(page.url()).hash).toBe('');
  expect(requests.some((url) => url.endsWith('/city/osm/paths.bin'))).toBe(true);
  for (const url of requests) {
    const { origin, pathname, search } = new URL(url);
    expect(origin, url).toBe(new URL(page.url()).origin);
    expect(decodeURIComponent(pathname + search).toLowerCase(), url).not.toMatch(/augsburger|stra(ss|ß)e|gleis|\d+\.\d+,\s*\d|[?&](x|z|lat|lon|from|to)=/);
  }
});
