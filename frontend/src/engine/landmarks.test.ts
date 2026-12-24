import { describe, expect, it } from 'vitest';
import { BOUNDS, PLACES } from './camera';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LANDMARKS, landmarkVisible, PLACE_REACH, PLAYGROUND, placeLandmarks, type PlacesFile } from './landmarks';

describe('landmarks', () => {
  it('lie inside the town, fly to the places of the values for church and station', () => {
    for (const landmark of LANDMARKS) {
      expect(landmark.x).toBeGreaterThan(BOUNDS.x0);
      expect(landmark.x).toBeLessThan(BOUNDS.x1);
      expect(landmark.z).toBeGreaterThan(BOUNDS.z0);
      expect(landmark.z).toBeLessThan(BOUNDS.z1);
    }
    expect(LANDMARKS.find((l) => l.name === 'Bahnhof')?.view).toBe(PLACES.station);
    expect(new Set(LANDMARKS.map((l) => l.name)).size).toBe(LANDMARKS.length);
  });

  it('show only within their reach', () => {
    const landmark = { x: 0, y: 0, z: 0, reach: 100 };
    expect(landmarkVisible(landmark, { x: 60, y: 80, z: 0 })).toBe(true);
    expect(landmarkVisible(landmark, { x: 60, y: 81, z: 0 })).toBe(false);
  });

  it('turns the places from OpenStreetMap into signs with their names', () => {
    const file = JSON.parse(readFileSync(join(__dirname, '..', '..', '..', 'public', 'city', 'places-osm.json'), 'utf8')) as PlacesFile;
    const places = placeLandmarks(file);
    expect(places).toHaveLength(37);
    for (const place of places) {
      expect(place.x).toBeGreaterThan(BOUNDS.x0);
      expect(place.x).toBeLessThan(BOUNDS.x1);
      expect(place.z).toBeGreaterThan(BOUNDS.z0);
      expect(place.z).toBeLessThan(BOUNDS.z1);
      expect([PLACE_REACH, PLAYGROUND.reach]).toContain(place.reach);
    }
    const pool = places.find((place) => place.name === 'Freibad Singoldwelle');
    expect(pool).toMatchObject({ x: -827.2, y: 8, z: 713.5 });
    expect(pool?.view).toMatchObject({ x: -827.2, z: 713.5, distance: 260 });
    expect(places.find((place) => place.name === 'Aldi Süd')).toMatchObject({ x: -115.4, y: 16, z: -2093.2, reach: PLACE_REACH, place: 29 });
    // Nummer des Eintrags in places-osm.json: Darauf zeigt pois-osm.json (ein Ort, ein Schild)
    expect(places.find((place) => place.name === 'REWE')?.place).toBe(35);
    // 21 Spielplätze, 16 davon ohne Namen in OpenStreetMap: Aufschrift „Spielplatz“
    expect(places.filter((place) => place.reach === PLAYGROUND.reach)).toHaveLength(21);
    expect(places.filter((place) => place.name === 'Spielplatz')).toHaveLength(16);
    expect(places.find((place) => place.name === 'Spielplatz Wertachau')).toMatchObject({ x: -2232, y: 8, z: 561.7, reach: 800 });
  });

  it('skips entries of another form and names that already have a sign', () => {
    // Selbst gebaute Beispiele
    const entries = [['school', 'Schule', 10, 20], ['school', '', 10, 20], ['school', 'Schule'], 'x', ['school', 'Rathaus', 1, 2], [1, 'Schule', 1, 2]];
    expect(placeLandmarks({ entries }).map((place) => place.name)).toEqual(['Schule']);
    expect(placeLandmarks({ entries: [['playground', '', 10, 20], ['playground', 'Am Bach', 1, 2]] }).map((place) => place.name)).toEqual(['Spielplatz', 'Am Bach']);
    expect(placeLandmarks(null)).toEqual([]);
    expect(placeLandmarks({ entries: 'x' })).toEqual([]);
  });
});

describe('signs on the ground', () => {
  it('stand their own height above the ground', async () => {
    const { signPosition } = await import('./landmarks');
    expect(signPosition({ x: 1, y: 16, z: 2 }, (x, z) => x - z)).toEqual({ x: 1, y: 15, z: 2 });
  });
});
