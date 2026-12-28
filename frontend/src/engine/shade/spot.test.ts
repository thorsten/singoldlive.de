import { describe, expect, it } from 'vitest';
import { spotFromHit, SPOT_LABEL } from './spot';

const DOWN = { x: 0.5, y: -0.7, z: 0.5 };

describe('spot from a hit', () => {
  it('is on the ground beside the houses and on platforms', () => {
    expect(spotFromHit({ x: 1.234, y: 5.678, z: -9.001 }, { x: 0.2, y: 0.9, z: 0 }, DOWN, false)).toEqual({ x: 1.23, y: 5.68, z: -9, normal: { x: 0, y: 1, z: 0 }, kind: 'ground' });
  });

  it('is a wall when the face is steep and a roof otherwise', () => {
    expect(spotFromHit({ x: 0, y: 3, z: 0 }, { x: 0, y: 0, z: 1 }, { x: 0, y: -0.2, z: -1 }, true)).toMatchObject({ kind: 'wall', normal: { x: 0, y: 0, z: 1 } });
    expect(spotFromHit({ x: 0, y: 8, z: 0 }, { x: 0, y: 2, z: 2 }, { x: 0, y: -1, z: -1 }, true)).toMatchObject({ kind: 'roof' });
    expect(spotFromHit({ x: 0, y: 8, z: 0 }, { x: 0, y: 1, z: 0 }, DOWN, true).kind).toBe('roof');
  });

  it('turns the normal towards the viewer and gives it length 1', () => {
    // Rückseite getroffen: Die Normale der Fläche zeigt vom Betrachter weg
    const spot = spotFromHit({ x: 0, y: 3, z: 0 }, { x: 0, y: 0, z: -4 }, { x: 0, y: -0.2, z: -1 }, true);
    expect(spot.normal).toEqual({ x: -0, y: -0, z: 1 });
    expect(spotFromHit({ x: 0, y: 3, z: 0 }, { x: 0, y: 0, z: 0 }, DOWN, true).normal).toEqual({ x: 0, y: 0, z: 0 });
  });

  it('names the three kinds', () => {
    expect(Object.values(SPOT_LABEL)).toEqual(['am Boden', 'an einer Wand', 'auf einem Dach']);
  });
});
