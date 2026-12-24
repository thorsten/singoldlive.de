import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resetBusStops } from '../engine/busStops';
import { loadPlaces, parsePlaces, resetPlaces, searchPlaces, stopPlaces } from './places';

const file = JSON.parse(readFileSync(join(__dirname, '../../../public/city/places-osm.json'), 'utf8')) as { entries: unknown[] };
const stopsFile = readFileSync(join(__dirname, '../../../public/city/stops-osm.json'), 'utf8');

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

  it('offers the bus stops as destinations', () => {
    const stops = stopPlaces([{ id: 'de:09772:7203', name: 'Krankenhaus', x: -1158.8, z: 343.5, shelter: 'yes', bench: 'yes', wheelchair: null, lines: null, place: 'osm' }]);
    expect(stops).toEqual([{ kind: 'bus_stop', name: 'Bushaltestelle Krankenhaus', x: -1158.8, z: 343.5 }]);
    expect(searchPlaces([...places, ...stops], 'bus').map((p) => p.name)).toEqual(['Bushaltestelle Krankenhaus']);
  });

  it('loads the files once and survives a failure', async () => {
    resetPlaces();
    resetBusStops();
    const urls: string[] = [];
    const fetcher = (url: string) => {
      urls.push(url);
      if (url.endsWith('stops-osm.json')) {
        return Promise.resolve(new Response(stopsFile));
      }
      return Promise.resolve(url.endsWith('places-osm.json') ? new Response(JSON.stringify(file)) : new Response('', { status: 404 }));
    };
    const loaded = await loadPlaces('/city', fetcher as unknown as typeof fetch);
    await loadPlaces('/city', fetcher as unknown as typeof fetch);
    expect(urls).toEqual(['/city/places-osm.json', '/city/stops-osm.json', '/city/stops-avv.json']);
    expect(loaded.filter((p) => p.kind === 'bus_stop').map((p) => p.name)).toContain('Bushaltestelle Krankenhaus');
    resetPlaces();
    resetBusStops();
    await expect(loadPlaces('/city', () => Promise.reject(new Error('offline')))).resolves.toEqual([]);
    resetPlaces();
    resetBusStops();
    await expect(loadPlaces('/city', () => Promise.resolve(new Response('', { status: 404 })))).resolves.toEqual([]);
    resetPlaces();
    resetBusStops();
  });
});
