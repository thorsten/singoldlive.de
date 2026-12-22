import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { planTiles, withinReach, type ManifestTile } from './tilePlan';

const manifest = JSON.parse(readFileSync(join(__dirname, '..', '..', '..', 'public', 'city', 'manifest.json'), 'utf8')) as {
  tiles: ManifestTile[];
};

describe('planTiles', () => {
  it('loads the tiles in reach, nearest first', () => {
    const { load, unload } = planTiles(manifest.tiles, 0, 0, 300, new Set());

    // Die nächsten Nachbarn liegen 400 m weg: Im Radius 300 sind es nur die vier Kacheln um den Nullpunkt
    expect(load.map((tile) => `${tile.i},${tile.j}`).sort()).toEqual(['-1,-1', '-1,0', '0,-1', '0,0']);
    expect(unload).toEqual([]);

    const wider = planTiles(manifest.tiles, 0, 0, 500, new Set()).load;
    expect(wider.slice(0, 4).map((tile) => `${tile.i},${tile.j}`).sort()).toEqual(['-1,-1', '-1,0', '0,-1', '0,0']);
    expect(wider.length).toBeGreaterThan(4);
  });

  it('keeps loaded tiles until 1.5 times the radius, then frees them', () => {
    const loaded = new Set(['0,0', '-1,-1', '-5,4']);
    const near = planTiles(manifest.tiles, 500, 0, 300, loaded);
    // -1,-1 ist 500 m entfernt, mehr als 1,5 × 300
    expect(near.unload).toEqual(['-1,-1', '-5,4']);
    expect(near.load.some((tile) => tile.i === 0 && tile.j === 0)).toBe(false);

    const far = planTiles(manifest.tiles, 2000, 2000, 300, loaded);
    expect(far.unload).toEqual(['-1,-1', '-5,4', '0,0']);
  });
});

describe('withinReach', () => {
  it('measures from the camera to the nearest point of the tile on the ground', () => {
    const bounds: ManifestTile['bounds'] = [0, 0, 400, 400];
    expect(withinReach(bounds, 200, 300, 200, 300)).toBe(true);
    expect(withinReach(bounds, 200, 301, 200, 300)).toBe(false);
    // 300 m östlich und 400 m hoch: 500 m
    expect(withinReach(bounds, 700, 400, 200, 500)).toBe(true);
    expect(withinReach(bounds, 700, 400, -10, 500)).toBe(false);
  });
});
