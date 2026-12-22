import { describe, expect, it } from 'vitest';
import { BOUNDS, PLACES } from './camera';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LANDMARKS, landmarkVisible, PLACE_REACH, placeLandmarks, type PlacesFile } from './landmarks';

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
    expect(places).toHaveLength(16);
    for (const place of places) {
      expect(place.x).toBeGreaterThan(BOUNDS.x0);
      expect(place.x).toBeLessThan(BOUNDS.x1);
      expect(place.z).toBeGreaterThan(BOUNDS.z0);
      expect(place.z).toBeLessThan(BOUNDS.z1);
      expect(place.reach).toBe(PLACE_REACH);
    }
    const pool = places.find((place) => place.name === 'Freibad Singoldwelle');
    expect(pool).toMatchObject({ x: -827.2, y: 8, z: 713.5 });
    expect(pool?.view).toMatchObject({ x: -827.2, z: 713.5, distance: 260 });
    expect(places.find((place) => place.name === 'Aldi Süd')).toMatchObject({ x: -115.4, y: 16, z: -2093.2 });
  });

  it('skips entries of another form and names that already have a sign', () => {
    // Selbst gebaute Beispiele
    const entries = [['school', 'Schule', 10, 20], ['school', '', 10, 20], ['school', 'Schule'], 'x', ['school', 'Rathaus', 1, 2], [1, 'Schule', 1, 2]];
    expect(placeLandmarks({ entries }).map((place) => place.name)).toEqual(['Schule']);
    expect(placeLandmarks(null)).toEqual([]);
    expect(placeLandmarks({ entries: 'x' })).toEqual([]);
  });
});
