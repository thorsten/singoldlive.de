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
  ...(timing ? { workers: 1 } : {}),
  projects: timing
    ? [
        { name: 'start-desktop', testMatch: /start-timing\.spec\.ts/, use: { ...devices['Desktop Chrome'], launchOptions } },
        { name: 'start-phone', testMatch: /start-timing\.spec\.ts/, use: { ...devices['Pixel 7'], launchOptions } },
      ]
    : [
        { name: 'desktop', testIgnore: [/start-timing\.spec\.ts/, /signs\.spec\.ts/], use: { ...devices['Desktop Chrome'], launchOptions } },
        { name: 'mobile', testIgnore: [/start-timing\.spec\.ts/, /signs\.spec\.ts/], use: { ...devices['Pixel 7'], launchOptions } },
        // Die Schilder (e2e/signs.spec.ts) zeichnen bis 1920 × 1080 und die ganze Stadt aus der Ferne, ohne Grafikkarte
        // minutenlang unter Volllast. Neben anderen Tests ließen sie deren Wartezeiten ablaufen (26.12.2026: report,
        // smoke, radar und pwa im Container rot). Deshalb erst nach allen anderen und nacheinander.
        { name: 'signs', testMatch: /signs\.spec\.ts/, dependencies: ['desktop', 'mobile'], fullyParallel: false, use: { ...devices['Desktop Chrome'], launchOptions } },
      ],
  webServer: {
    command: 'node e2e/server.mjs',
    url: `http://127.0.0.1:${port}/robots.txt`,
    reuseExistingServer: !process.env.CI,
    env: { E2E_PORT: String(port), ...(process.env.E2E_BUILD ? { E2E_BUILD: process.env.E2E_BUILD } : {}) },
  },
});
