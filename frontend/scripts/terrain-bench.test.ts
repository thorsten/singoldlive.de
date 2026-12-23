// Gelände (docs/PLAN.md 5.7): Dreiecke der Geometrie und Rechenzeit aller Kacheln mit und ohne Gelände, mit demselben
// Code wie im Web Worker (decodeTile und buildTileGeometry), aber in Node. Die gezeichneten Dreiecke im Browser misst
// scripts/terrain-measure.mjs. Von Hand in frontend/:
//   TERRAIN_BENCH=1 npx vitest run scripts/terrain-bench.test.ts
// Ohne TERRAIN_BENCH wird die Messung übersprungen, damit sie den normalen Testlauf nicht bremst.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodeTile } from '../src/engine/decode';
import { buildTileGeometry, type TileGeometry } from '../src/engine/geometry/tileGeometry';
import { groundFromFiles } from '../src/engine/groundModel';

const CITY = join(__dirname, '..', '..', 'public', 'city');

function file(path: string): ArrayBuffer {
  const bytes = readFileSync(join(CITY, path));
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

const MESHES = ['walls', 'roofs', 'ground', 'water', 'steel', 'windows', 'litWindows', 'terrain'] as const;
const manifest = JSON.parse(readFileSync(join(CITY, 'manifest.json'), 'utf8')) as {
  tiles: { lod2?: string; osm?: string }[];
  terrain: { path: string };
  trains: string;
  water: string;
};

describe.runIf(process.env['TERRAIN_BENCH'] === '1')('terrain: all tiles, decoded and built', () => {
  it('counts triangles and measures the time with and without terrain', () => {
    const started = performance.now();
    const ground = groundFromFiles(file(manifest.terrain.path), file(manifest.trains), file(manifest.water));
    const shapeMs = Math.round(performance.now() - started);
    const files = manifest.tiles.flatMap((tile) => [tile.lod2, tile.osm].filter((path): path is string => path !== undefined).map(file));
    const measure = (withTerrain: boolean) => {
      const begin = performance.now();
      const geometries: TileGeometry[] = files.map((buffer) => buildTileGeometry(decodeTile(buffer), [], withTerrain ? ground : null));
      const counts: Record<string, number> = { ms: Math.round(performance.now() - begin) };
      for (const key of MESHES) {
        counts[key] = geometries.reduce((sum, geometry) => sum + (geometry[key]?.position.length ?? 0) / 9, 0);
      }
      counts['summe'] = MESHES.reduce((sum, key) => sum + (counts[key] ?? 0), 0);
      return counts;
    };
    const flat = measure(false);
    const terrain = measure(true);
    const result = { 'Formung ms': shapeMs, 'ohne Gelände': flat, 'mit Gelände': terrain, 'mehr Dreiecke (Geometrie)': `${(((terrain['summe'] ?? 0) / (flat['summe'] ?? 1) - 1) * 100).toFixed(1)} %` };
    process.stdout.write(`${JSON.stringify(result, null, 1)}\n`);
    expect(terrain['summe']).toBeGreaterThan(flat['summe'] ?? 0);
  }, 300_000);
});
