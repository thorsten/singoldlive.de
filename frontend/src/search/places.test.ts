import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadPlaces, parsePlaces, resetPlaces, searchPlaces } from './places';

const file = JSON.parse(readFileSync(join(__dirname, '../../../public/city/places-osm.json'), 'utf8')) as { entries: unknown[] };

describe('places', () => {
  const places = parsePlaces(file);

  it('reads the named places of the real file', () => {
    expect(places.length).toBeGreaterThan(10);
    expect(places.every((p) => p.name !== '')).toBe(true);
    expect(parsePlaces({ entries: [['school', 'X', 1, 2], 'kaputt', ['pool', '', 1, 2], ['pool', 'Bad', 'a', 2]] })).toEqual([{ kind: 'school', name: 'X', x: 0.1, z: 0.2 }]);
    expect(parsePlaces({})).toEqual([]);
  });

  it('finds places by name or kind', () => {
    expect(searchPlaces(places, 'Singoldwelle').map((p) => p.name)).toEqual(['Freibad Singoldwelle']);
    expect(searchPlaces(places, 'schule').length).toBeGreaterThan(0);
    expect(searchPlaces(places, 'x')).toEqual([]);
  });

  it('loads the file once and survives a failure', async () => {
    resetPlaces();
    let calls = 0;
    const fetcher = () => {
      calls += 1;
      return Promise.resolve(new Response(JSON.stringify(file)));
    };
    await loadPlaces('/city', fetcher as typeof fetch);
    await loadPlaces('/city', fetcher as typeof fetch);
    expect(calls).toBe(1);
    resetPlaces();
    await expect(loadPlaces('/city', () => Promise.reject(new Error('offline')))).resolves.toEqual([]);
    resetPlaces();
    await expect(loadPlaces('/city', () => Promise.resolve(new Response('', { status: 404 })))).resolves.toEqual([]);
    resetPlaces();
  });
});
