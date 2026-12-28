import { defineConfig, devices } from '@playwright/test';

// Port, Build und Ergebnisse lassen sich umlenken (E2E_PORT, E2E_BUILD, E2E_RESULTS): Läuft im selben Checkout schon ein
// Test, etwa make e2e in Docker, leert ein zweiter Lauf sonst dessen Ergebnisse und tauscht ihm den Build aus
const port = Number(process.env.E2E_PORT ?? 4173);
// Docker (Alpine) und Sandbox: Chromium des Systems statt des von Playwright geladenen
const executablePath = process.env.CHROME_PATH;
// /dev/shm ist in Containern klein. WebGL ohne Grafikkarte (Docker, CI): Software-Rendering mit SwiftShader über ANGLE,
// sonst blendet die Seite die 3D-Stadt aus (e2e/city.spec.ts)
const launchOptions = {
  args: ['--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  ...(executablePath ? { executablePath } : {}),
};

const timing = process.env.E2E_TIMING === '1';

/**
 * E2E-Tests gegen den Vite-Build mit festen API-Daten (e2e/server.mjs). Aufruf: npm run e2e
 */
export default defineConfig({
  testDir: './e2e',
  outputDir: process.env.E2E_RESULTS ?? './e2e/.results',
  fullyParallel: !timing,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
    // Der Service Worker würde Antworten zwischen den Tests zwischenspeichern
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
  },
  // E2E_TIMING=1 (npm run e2e:start): nur die Zeitprüfung des Starts, allein und nacheinander. Neben anderen Tests
  // schwankt sie ohne Grafikkarte um das Mehrfache; im normalen Lauf ist sie deshalb nicht dabei.
  // Sonst fest zwei Worker statt der Hälfte der Kerne: Ohne Grafikkarte rechnet jede Seite ihr Bild auf mehreren Kernen.
  // Am 28.12.2026 nahm Playwright im Docker fünf Worker, Klicks dauerten 10 bis 16 s, sechs Tests liefen in ihre Frist
  // (docs/DECISIONS.md). Mehr auf eigene Gefahr: npx playwright test --workers=4
  workers: timing ? 1 : 2,
  projects: timing
    ? [
        { name: 'start-desktop', testMatch: /start-timing\.spec\.ts/, use: { ...devices['Desktop Chrome'], launchOptions } },
        { name: 'start-phone', testMatch: /start-timing\.spec\.ts/, use: { ...devices['Pixel 7'], launchOptions } },
      ]
    : [
        // Jeder Test läuft am Desktop; am Telefon nur, was PHONE trägt (e2e/support.ts): Aussagen, bei denen die Breite
        // etwas ändert. Was nur Engine, Daten oder Netz prüft, lief vorher doppelt (var/speed-report.md, 27.12.2026).
        { name: 'desktop', testIgnore: [/start-timing\.spec\.ts/, /signs.*\.spec\.ts/], grepInvert: /@phone-only/, use: { ...devices['Desktop Chrome'], launchOptions } },
        { name: 'mobile', testIgnore: [/start-timing\.spec\.ts/, /signs.*\.spec\.ts/], grep: /@phone/, use: { ...devices['Pixel 7'], launchOptions } },
        // Die Schilder (e2e/signs*.spec.ts) stellen ihre Fenstergröße selbst und zeichnen die ganze Stadt aus der Ferne,
        // ohne Grafikkarte unter Volllast. Neben anderen Tests ließen sie deren Wartezeiten ablaufen (26.12.2026: report,
        // smoke, radar und pwa im Container rot). Deshalb ein eigener Aufruf nach den anderen (npm run e2e, make
        // check-browser) und in der CI ein eigener Job. Kein abhängiges Projekt mehr: Mit „dependencies“ legte
        // --shard alle 180 Tests in den ersten Teil, die anderen Teile liefen leer (CI #42 und #43).
        { name: 'signs', testMatch: /signs.*\.spec\.ts/, use: { ...devices['Desktop Chrome'], launchOptions } },
      ],
  webServer: {
    command: 'node e2e/server.mjs',
    url: `http://127.0.0.1:${port}/robots.txt`,
    reuseExistingServer: !process.env.CI,
    env: { E2E_PORT: String(port), ...(process.env.E2E_BUILD ? { E2E_BUILD: process.env.E2E_BUILD } : {}) },
  },
});
