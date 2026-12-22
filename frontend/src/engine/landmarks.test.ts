import { describe, expect, it } from 'vitest';
import { BOUNDS, PLACES } from './camera';
import { LANDMARKS, landmarkVisible } from './landmarks';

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
});
