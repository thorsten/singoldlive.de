/**
 * Orte aus places-osm.json (Supermärkte, Schulen, Bäder, Sporthallen, Spielplätze) und Bushaltestellen mit Schild
 * (stops-osm.json, engine/busStops.ts) als Ziel in der Suche. Rein, ohne Netz; die Dateien lädt loadPlaces() erst mit
 * der ersten Suche. Namen wie in OpenStreetMap, ohne Logo.
 */
import { loadBusStops, type BusStop } from '../engine/busStops';
import { normalizeStreet } from './addressIndex';

export interface Place {
  kind: string;
  name: string;
  /** Meter der Stadt */
  x: number;
  z: number;
}

/** Art als Wort, für Treffer ohne den Namen im Suchtext */
export const PLACE_KINDS: Record<string, string> = {
  supermarket: 'Supermarkt',
  school: 'Schule',
  pool: 'Bad',
  sports_hall: 'Sporthalle',
  playground: 'Spielplatz',
  bus_stop: 'Bus',
};

/** Haltestellen als Ziele: „Bushaltestelle Krankenhaus“ */
export function stopPlaces(stops: readonly BusStop[]): Place[] {
  return stops.map((stop) => ({ kind: 'bus_stop', name: `Bushaltestelle ${stop.name}`, x: stop.x, z: stop.z }));
}

/** Einträge [Art, Name, x, z] in Dezimetern; Spielplätze ohne Namen fallen weg (zu viele gleiche Treffer) */
export function parsePlaces(file: { entries?: unknown }): Place[] {
  const result: Place[] = [];
  for (const entry of Array.isArray(file.entries) ? (file.entries as unknown[]) : []) {
    if (!Array.isArray(entry)) {
      continue;
    }
    const [kind, name, x, z] = entry as unknown[];
    if (typeof kind === 'string' && typeof name === 'string' && name !== '' && typeof x === 'number' && typeof z === 'number') {
      result.push({ kind, name, x: x / 10, z: z / 10 });
    }
  }
  return result;
}

/** Orte, deren Name oder Art den Suchtext enthält */
export function searchPlaces(places: readonly Place[], query: string, limit = 4): Place[] {
  const key = normalizeStreet(query);
  if (key.length < 2) {
    return [];
  }
  return places.filter((place) => normalizeStreet(`${place.name} ${PLACE_KINDS[place.kind] ?? ''}`).includes(key)).slice(0, limit);
}

let cached: Promise<Place[]> | null = null;

/** Lädt places-osm.json und die Haltestellen einmal; schlägt es fehl, gibt es eben keine Orte in der Suche */
export function loadPlaces(base = '/city', fetcher: typeof fetch = fetch): Promise<Place[]> {
  const places = (): Promise<Place[]> =>
    fetcher(`${base}/places-osm.json`)
      .then((response) => (response.ok ? (response.json() as Promise<{ entries?: unknown }>) : { entries: [] }))
      .then(parsePlaces);
  cached ??= Promise.all([places(), loadBusStops(base, fetcher)])
    .then(([found, { stops }]) => [...found, ...stopPlaces(stops)])
    .catch(() => {
      cached = null;
      return [];
    });
  return cached;
}

/** Nur für Tests */
export function resetPlaces(): void {
  cached = null;
}
