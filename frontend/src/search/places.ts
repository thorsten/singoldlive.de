/**
 * Orte aus places-osm.json (Supermärkte, Schulen, Bäder, Sporthallen, Spielplätze) als Ziel in der Suche. Rein, ohne
 * Netz; die Datei lädt loadPlaces() erst mit der ersten Suche. Namen wie in OpenStreetMap, ohne Logo.
 */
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
};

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

/** Lädt places-osm.json einmal; schlägt es fehl, gibt es eben keine Orte in der Suche */
export function loadPlaces(base = '/city', fetcher: typeof fetch = fetch): Promise<Place[]> {
  cached ??= fetcher(`${base}/places-osm.json`)
    .then((response) => (response.ok ? (response.json() as Promise<{ entries?: unknown }>) : { entries: [] }))
    .then(parsePlaces)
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
