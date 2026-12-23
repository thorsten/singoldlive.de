// Versuch „Gelände“ (docs/spikes/terrain.md): Dreiecke und Rechenzeit der acht Kacheln mit und ohne Gelände, mit
// demselben Code wie im Web Worker (decodeTile und buildTileGeometry), aber in Node. Von Hand in frontend/:
//   TERRAIN_BENCH=1 npx vitest run scripts/terrain-bench.test.ts
// Ohne TERRAIN_BENCH wird die Messung übersprungen, damit sie den normalen Testlauf nicht bremst.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodeTile } from '../src/engine/decode';
import { buildTileGeometry, type TileGeometry } from '../src/engine/geometry/tileGeometry';
import { inSpike, TERRAIN_PATH } from '../src/engine/spike';
import { decodeTerrain } from '../src/engine/terrain';

const CITY = join(__dirname, '..', '..', 'public', 'city');

function file(path: string): ArrayBuffer {
  const bytes = readFileSync(join(CITY, path));
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

const MESHES = ['walls', 'roofs', 'ground', 'water', 'steel', 'windows', 'litWindows', 'terrain'] as const;
const RUNS = 15;

describe.runIf(process.env['TERRAIN_BENCH'] === '1')('terrain spike: eight tiles, decoded and built', () => {
  it('counts triangles and measures the time with and without terrain', () => {
    const terrain = decodeTerrain(file(TERRAIN_PATH));
    const files = [-3, -2, -1, 0]
      .flatMap((i) => [-1, 0].map((j) => ({ i, j })))
      .filter(inSpike)
      .flatMap(({ i, j }) => ['lod2', 'osm'].map((set) => file(`${set}/x${i}z${j}.bin`)));
    const build = (withTerrain: boolean): TileGeometry[] => files.map((buffer) => buildTileGeometry(decodeTile(buffer), [], withTerrain ? terrain : null));
    const measure = (withTerrain: boolean) => {
      const counts: Record<string, number> = {};
      const geometries = build(withTerrain);
      for (const key of MESHES) {
        counts[key] = geometries.reduce((sum, geometry) => sum + (geometry[key]?.position.length ?? 0) / 9, 0);
      }
      counts['summe'] = MESHES.reduce((sum, key) => sum + (counts[key] ?? 0), 0);
      const times: number[] = [];
      for (let run = 0; run < RUNS; run++) {
        const started = performance.now();
        build(withTerrain);
        times.push(performance.now() - started);
      }
      times.sort((a, b) => a - b);
      counts['ms (Median)'] = Math.round(times[Math.floor(RUNS / 2)] ?? 0);
      return counts;
    };
    const result = { 'ohne Gelände': measure(false), 'mit Gelände': measure(true) };
    process.stdout.write(`${JSON.stringify(result, null, 1)}\n`);
    expect(result['mit Gelände']['summe']).toBeGreaterThan(result['ohne Gelände']['summe'] ?? 0);
  }, 120_000);
});
