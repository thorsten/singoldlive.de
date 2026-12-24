import type { LiveResponse } from '../api/types';
import { dateTime } from './format';

/**
 * Ab wann eine Antwort von /api/live als alter Stand gilt. Die Seite fragt jede Minute; fünf Minuten ohne neue Antwort
 * heißt: kein Netz (der Service Worker liefert dann die letzte Antwort aus dem Cache) oder der Server antwortet nicht.
 * Das ist eine andere Frage als „veraltet“ nach docs/PLAN.md 5.1: Dort ist die Quelle alt, hier die Antwort.
 */
export const OUTDATED_AFTER_MS = 5 * 60_000;

/** Ist die Antwort älter als die Grenze? Ohne lesbares generatedAt lässt sich das nicht sagen: dann nein */
export function isOutdated(data: Pick<LiveResponse, 'generatedAt'>, now: number): boolean {
  const generated = Date.parse(data.generatedAt);
  return Number.isFinite(generated) && now - generated > OUTDATED_AFTER_MS;
}

/**
 * Ein alter Stand, klar gekennzeichnet (docs/PLAN.md Phase 8): Die Überschrift nennt nur noch den Zeitpunkt, die vier
 * Werte bleiben stehen und gelten als veraltet. Für die Stadt und die Listen gilt dasselbe wie bei veralteten Quellen
 * nach 5.1: kein Zug, Module neutral, Säulen grau, klarer Himmel, kein Radar.
 */
export function asOutdated(data: LiveResponse): LiveResponse {
  return {
    ...data,
    headline: { ...data.headline, text: `Keine neuen Daten. Stand vom ${dateTime(data.generatedAt)} Uhr.`, short: `Keine neuen Daten. Stand vom ${dateTime(data.generatedAt)} Uhr.` },
    values: data.values.map((value) => ({ ...value, stale: true })),
    trains: { ...data.trains, stale: true, departures: [] },
    solar: { ...data.solar, stale: true, glow: null },
    charging: {
      ...data.charging,
      stale: true,
      available: null,
      occupied: null,
      withoutStatus: null,
      sites: data.charging.sites.map((site) => ({ ...site, state: 'unknown', available: null, occupied: null, withoutStatus: null })),
    },
    weather: { ...data.weather, stale: true },
    ...(data.rain === undefined ? {} : { rain: { ...data.rain, stale: true, text: null } }),
  };
}
