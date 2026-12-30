import { test as plain } from '@playwright/test';
import { expect, test } from './support';

test.describe('PWA', () => {
  // Sonst gesperrt (playwright.config.ts); jeder Test hat seinen eigenen Browserkontext, also eigene Caches
  test.use({ serviceWorkers: 'allow' });

  test('ist installierbar', async ({ page, request }) => {
    await page.goto('/');

    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/manifest.webmanifest');
    const manifest = await (await request.get('/manifest.webmanifest')).json();
    expect(manifest.short_name).toBe('SingoldLive');
    expect(manifest.display).toBe('standalone');
    for (const icon of manifest.icons as Array<{ src: string }>) {
      expect((await request.get(icon.src)).ok()).toBe(true);
    }
    expect((await request.get('/apple-touch-icon.png')).ok()).toBe(true);
  });

  test('zeigt ohne Netz die Stadt und kennzeichnet die Werte als alten Stand', async ({ page, context }) => {
    test.setTimeout(120_000);
    const tiles = () => page.locator('canvas').getAttribute('data-tiles').then((count) => Number(count ?? 0));

    await page.goto('/');
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    // Zweiter Aufruf unter Kontrolle des Service Workers füllt die Caches für Seite, Build, API und Stadt
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Der nächste Zug nach Kempten kommt in neun Minuten\./);
    await expect.poll(tiles, { timeout: 60_000 }).toBeGreaterThan(3);
    // Das Straßennetz der Autos lädt erst nach dem ersten vollständigen Bild; offline soll es im Cache liegen
    await expect
      .poll(async () => page.evaluate(async () => (await (await caches.open('city-v1')).keys()).some((request) => request.url.endsWith('/city/osm/roads.bin'))), { timeout: 60_000 })
      .toBe(true);
    const cached = await page.evaluate(async () => (await (await caches.open('city-v1')).keys()).map((request) => new URL(request.url).pathname));
    expect(cached).toContain('/city/manifest.json');
    expect(cached).toContain('/city/osm/trains.bin');
    // Gelände (docs/PLAN.md 5.7): Höhenraster und Wasserläufe gehören zum ersten Blick und sind offline da
    expect(cached).toContain('/city/terrain/lod2-terrain.dat');
    expect(cached).toContain('/city/osm/water.bin');
    expect(cached).toContain('/city/osm/roads.bin');
    expect(cached.filter((path) => path.endsWith('.bin')).length).toBeGreaterThan(3);

    // Zehn Minuten später ohne Netz: Seite, Programm und Stadt kommen aus dem Cache, die Live-Werte sind die alten
    await context.setOffline(true);
    await page.clock.setFixedTime(new Date(Date.now() + 10 * 60_000));
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Keine neuen Daten\. Stand vom \d\d\.\d\d\., \d\d:\d\d Uhr\.$/);
    await expect.poll(tiles, { timeout: 60_000 }).toBeGreaterThan(3);
    await expect(page.getByText('25 von 73 frei')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Nächste Züge' })).toContainText('Ohne aktuelle Daten fährt hier kein Zug.');
    await context.setOffline(false);
  });

  test('leert den Cache der Stadt, wenn das Manifest eine neue Version meldet', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await page.reload();
    // Erst wenn die Stadt ihr Manifest geholt hat: Sonst leert dessen Antwort den Cache mitten im Aufbau unten
    await expect.poll(async () => Number((await page.locator('canvas').getAttribute('data-tiles')) ?? 0), { timeout: 60_000 }).toBeGreaterThan(3);
    const left = await page.evaluate(async () => {
      // Stand eines älteren Besuchs: anderes Manifest und eine Kachel, die es so nicht mehr gibt
      const cache = await caches.open('city-v1');
      await cache.put('/city/manifest.json', new Response(JSON.stringify({ dataVersion: 'alt' }), { headers: { 'Content-Type': 'application/json' } }));
      await cache.put('/city/osm/x99z99.bin', new Response('alt'));
      const manifest = (await (await fetch('/city/manifest.json')).json()) as { dataVersion: string };
      const cached = (await (await cache.match('/city/manifest.json'))?.json()) as { dataVersion: string };
      return { old: (await cache.match('/city/osm/x99z99.bin')) !== undefined, same: manifest.dataVersion === cached.dataVersion, version: manifest.dataVersion };
    });
    expect(left.old).toBe(false);
    expect(left.same).toBe(true);
    expect(left.version).not.toBe('alt');
  });

  test('holt als installierte App die ganze Stadt in den Cache', async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto('/');
    const files = await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      // Dieselbe Nachricht schickt src/lib/serviceWorker.ts, wenn die Seite im eigenen Fenster läuft
      registration.active?.postMessage({ type: 'cache-city' });
      const manifest = (await (await fetch('/city/manifest.json')).json()) as { files: unknown[] };
      return manifest.files.length;
    });
    await expect
      .poll(async () => page.evaluate(async () => (await (await caches.open('city-v1')).keys()).length), { timeout: 90_000 })
      .toBeGreaterThanOrEqual(files + 1);
  });
});

/**
 * Ohne die feste Uhr aus support.ts: Sie ersetzt auch performance, und die Seite liest daraus, was sie geladen hat.
 * Die Antwort des Testservers trägt die echte Uhrzeit und gilt deshalb als aktuell.
 */
plain.describe('PWA mit echter Uhr', () => {
  plain.use({ serviceWorkers: 'allow' });

  plain('ist schon nach dem ersten Besuch ohne Netz zu öffnen', async ({ page, context }) => {
    // Startet der Browser langsam (Docker unter Last: 18 s am 23.12.2026), reichen die üblichen 30 s nicht
    plain.setTimeout(120_000);
    await page.goto('/');
    // Die Seite nennt dem Service Worker, was sie vor ihm geladen hat (src/lib/serviceWorker.ts)
    const loaded = await page.evaluate(() =>
      performance.getEntriesByType('resource').map((entry) => new URL(entry.name).pathname).filter((path) => path.startsWith('/build/')),
    );
    expect(loaded.length).toBeGreaterThan(0);
    await expect
      .poll(async () => {
        const cached = await page.evaluate(async () => (await (await caches.open('assets-v1')).keys()).map((request) => new URL(request.url).pathname));
        return loaded.filter((path) => !cached.includes(path));
      }, { timeout: 30_000 })
      .toEqual([]);

    await context.setOffline(true);
    await page.clock.setFixedTime(new Date(Date.now() + 10 * 60_000));
    await page.reload();
    // React läuft aus dem Cache: Die Überschrift des alten Stands schreibt nur das Programm
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Keine neuen Daten\. Stand vom /);
    await context.setOffline(false);
  });
});
