import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodeTile } from '../decode';
import { groundFromFiles } from '../groundModel';
import { groundTop } from './cast';
import { SCENE_TOP } from './day';
import { buildSolids, buildTrees } from './obstacles';

const CITY = join(__dirname, '..', '..', '..', '..', 'public', 'city');

function file(path: string): ArrayBuffer {
  const bytes = readFileSync(join(CITY, path));
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

describe('obstacles of the real town', () => {
  it('stay below the height at which every ray ends', () => {
    const ground = groundFromFiles(file('terrain/lod2-terrain.dat'), file('osm/trains.bin'), file('osm/water.bin'));
    let top = groundTop(ground);
    let triangles = 0;
    let trees = 0;
    const names = (set: string) => readdirSync(join(CITY, set)).filter((name) => /^x-?\d+z-?\d+\.bin$/.test(name));
    for (const name of new Set([...names('lod2'), ...names('osm')])) {
      const tiles = ['lod2', 'osm'].filter((set) => names(set).includes(name)).map((set) => decodeTile(file(`${set}/${name}`)));
      const solids = buildSolids(tiles, ground);
      top = Math.max(top, solids?.maxY ?? -Infinity);
      triangles += (solids?.positions.length ?? 0) / 9;
    }
    for (const name of names('trees')) {
      const found = buildTrees(decodeTile(file(`trees/${name}`)), ground);
      top = Math.max(top, found?.maxY ?? -Infinity);
      trees += (found?.data.length ?? 0) / 7;
    }
    expect(top).toBeLessThan(SCENE_TOP);
    expect(top).toBeGreaterThan(40);
    expect(triangles).toBeGreaterThan(200_000);
    expect(trees).toBeGreaterThan(20_000);
  });
});
