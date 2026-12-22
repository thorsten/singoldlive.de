import { expect, test as base } from '@playwright/test';

/** Feste Uhr für reproduzierbare Tests */
// Zeitpunkt der Antworten in e2e/fixtures
export const NOW = new Date('2026-12-21T19:15:00+01:00');

/**
 * Jede Seite läuft mit fester Uhr und sammelt Fehler: Ausnahmen im Skript, console.error und fehlgeschlagene Anfragen
 * an die eigene Adresse lassen den Test scheitern.
 */
export const test = base.extend<{ problems: string[] }>({
  problems: [
    async ({ page }, use) => {
      const problems: string[] = [];
      page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
      page.on('console', (message) => {
        if (message.type() === 'error') {
          problems.push(`console: ${message.text()}`);
        }
      });
      page.on('response', (response) => {
        if (response.status() >= 400) {
          problems.push(`${response.status()} ${response.url()}`);
        }
      });
      await page.clock.setFixedTime(NOW);
      await use(problems);
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
export type { Page } from '@playwright/test';
