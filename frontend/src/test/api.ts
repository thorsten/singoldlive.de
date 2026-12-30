import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { vi } from 'vitest';

/** API-Antworten aus e2e/fixtures (README dort), je Pfad. Für einen Pfad ohne Datei antwortet der Stub mit 404. */
const FILES: Record<string, string> = {
  '/api/live': 'live.json',
  '/api/events': 'events.json',
  '/api/status': 'status.json',
  '/api/radar': 'radar-none.json',
  '/api/meta': 'meta.json',
};

export function fixture<T>(path: string): T {
  const file = FILES[path];
  if (file === undefined) {
    throw new Error(`No fixture for ${path}`);
  }
  return JSON.parse(readFileSync(join(__dirname, '..', '..', 'e2e', 'fixtures', file), 'utf8')) as T;
}

/**
 * Abgewandelte Antworten für mockApi (README in e2e/fixtures): Schneefall, der RE nach Kempten sieben Minuten zu spät,
 * ein Standort voll belegt. Keine echten Antworten der Quellen mehr; ein Test, der sie nutzt, sagt das.
 */
export function altered(): Record<string, unknown> {
  const read = (file: string): unknown => JSON.parse(readFileSync(join(__dirname, '..', '..', 'e2e', 'fixtures', file), 'utf8'));
  return { '/api/live': read('live-altered.json'), '/api/events': read('events-altered.json') };
}

/** Zeitpunkt der Antworten in e2e/fixtures (wie NOW in e2e/support.ts) */
export const FIXTURE_NOW = new Date('2026-12-22T18:17:00+01:00');

/**
 * Stellt nur das Datum auf den Zeitpunkt der Fixtures, Timer laufen echt weiter. Ohne das hielte die Startseite die
 * Antwort von /api/live für einen alten Stand (lib/freshness.ts). Zurück stellt src/test/setup.ts.
 */
export function fixtureClock(): void {
  vi.useFakeTimers({ toFake: ['Date'], now: FIXTURE_NOW });
}

/** Ersetzt fetch; overrides gehen vor (Daten oder eine HTTP-Statuszahl) */
export function mockApi(overrides: Record<string, unknown> = {}) {
  const fetchMock = vi.fn((input: RequestInfo | URL) => {
    const path = String(input);
    const override = overrides[path];
    // Stadtdaten (Adressen, Orte, Wegenetz) aus public/city
    if (path.startsWith('/city/') && override === undefined) {
      try {
        return Promise.resolve(new Response(readFileSync(join(__dirname, '..', '..', '..', 'public', path))));
      } catch {
        return Promise.resolve(new Response('', { status: 404 }));
      }
    }
    if (typeof override === 'number') {
      return Promise.resolve(new Response('{}', { status: override }));
    }
    const body = override ?? (FILES[path] === undefined ? undefined : fixture(path));
    if (body === undefined) {
      return Promise.resolve(new Response('{}', { status: 404 }));
    }
    return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }));
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}
