import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { decodeTile, type OsmBuilding, type Tile } from './decode';
import { buildBuildings, osmCorners, SKIRT, type BuildingParts } from './geometry/buildings';
import { buildGround } from './geometry/ground';
import { MeshBuilder, OSM_TAG, rgb, type MeshData, type Vec3 } from './geometry/meshBuilder';
import { RoofCollector } from './geometry/roofFaces';
import { buildTileGeometry, TREE_STRIDE } from './geometry/tileGeometry';
import { cut, decodeTerrain, DrapedBuilder, heightAt, highestUnder, lowest, simplify, terrainGrid, TerrainError, waterBand, type Terrain } from './terrain';
import { TileLoader, type WorkerLike } from './tileLoader';
import { handle, serve, transferables, type TileResponse } from './tileWorker';

const CITY = join(__dirname, '..', '..', '..', 'public', 'city');
const TERRAIN_FILE = 'terrain/lod2-terrain.dat';
/** Die acht Kacheln des ersten Schritts: darin liegt die Stufe zwischen Singold und Bahnhof */
const TILES = [-3, -2, -1, 0].flatMap((i) => [-1, 0].map((j) => ({ i, j })));

function file(path: string): ArrayBuffer {
  const bytes = readFileSync(join(CITY, path));
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

const real = () => decodeTerrain(file(TERRAIN_FILE));
/** Alle Kacheln der Stadt */
const MANIFEST = (JSON.parse(readFileSync(join(CITY, 'manifest.json'), 'utf8')) as { tiles: { i: number; j: number; lod2?: unknown }[] }).tiles;
const tile = (set: 'lod2' | 'osm', i: number, j: number) => decodeTile(file(`${set}/x${i}z${j}.bin`));

/** Selbst gebautes Gelände: 5 × 5 Knoten ab (0, 0), Höhe je Knoten aus einer Formel */
function made(height: (x: number, z: number) => number, bases: [string, number[]][] = []): Terrain {
  const heights = new Float64Array(25);
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 5; c++) {
      heights[r * 5 + c] = height(c * 10, r * 10);
    }
  }
  return { x0: 0, z0: 0, step: 10, columns: 5, rows: 5, heights, bases: new Map(bases.map(([key, list]) => [key, Float64Array.from(list)])) };
}

/** Hügelig: keine zwei Dreiecke des Netzes in einer Ebene */
const hilly = () => made((x, z) => Math.sin(x * 0.31) * 2 + Math.cos(z * 0.47) * 1.5 + (x * z) / 400);

/** Datei wie von scripts/city/terrain.py: 3 × 3 Knoten ab (0, 100) und eine Kachel */
function encoded(change: (view: DataView) => void = () => undefined, extra = 0): ArrayBuffer {
  const nodes = [0, 10, 20, 30, 40, 50, 60, 70, 100];
  const buffer = new ArrayBuffer(24 + nodes.length * 2 + 2 + 6 + 4 + extra);
  const view = new DataView(buffer);
  [...'SLTR'].forEach((letter, k) => view.setUint8(k, letter.charCodeAt(0)));
  view.setUint8(4, 1);
  view.setUint8(5, 10);
  view.setInt32(8, 5520, true);
  view.setInt32(12, 0, true);
  view.setInt32(16, 100, true);
  view.setUint16(20, 3, true);
  view.setUint16(22, 3, true);
  nodes.forEach((value, k) => view.setInt16(24 + k * 2, value, true));
  view.setUint16(42, 1, true);
  view.setInt16(44, -3, true);
  view.setInt16(46, 0, true);
  view.setUint16(48, 2, true);
  view.setInt16(50, -120, true);
  view.setInt16(52, 35, true);
  change(view);
  return buffer;
}

interface Triangle {
  points: [Vec3, Vec3, Vec3];
}

function triangles(mesh: MeshData | null | undefined): Triangle[] {
  const p = mesh?.position ?? new Float32Array(0);
  const result: Triangle[] = [];
  for (let k = 0; k < p.length; k += 9) {
    const at = (o: number): Vec3 => [p[k + o] ?? 0, p[k + o + 1] ?? 0, p[k + o + 2] ?? 0];
    result.push({ points: [at(0), at(3), at(6)] });
  }
  return result;
}

/** Ecken, Kantenmitten und Mitte eines Dreiecks */
function samples([a, b, c]: [Vec3, Vec3, Vec3]): Vec3[] {
  const mid = (p: Vec3, q: Vec3): Vec3 => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2];
  return [a, b, c, mid(a, b), mid(b, c), mid(c, a), [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3]];
}

const area = ([a, b, c]: readonly Vec3[]) => Math.abs(((b as Vec3)[0] - (a as Vec3)[0]) * ((c as Vec3)[2] - (a as Vec3)[2]) - ((c as Vec3)[0] - (a as Vec3)[0]) * ((b as Vec3)[2] - (a as Vec3)[2])) / 2;

describe('terrain file', () => {
  it('reads the raster and the ground heights of the buildings', () => {
    const terrain = decodeTerrain(encoded());
    expect(terrain).toMatchObject({ x0: 0, z0: 100, step: 10, columns: 3, rows: 3 });
    expect([...terrain.heights]).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 10]);
    expect([...(terrain.bases.get('-3,0') ?? [])]).toEqual([-12, 3.5]);
  });

  it('rejects broken files', () => {
    expect(() => decodeTerrain(new ArrayBuffer(10))).toThrow(TerrainError);
    expect(() => decodeTerrain(encoded((view) => view.setUint8(0, 88)))).toThrow('not a terrain file');
    expect(() => decodeTerrain(encoded((view) => view.setUint8(4, 3)))).toThrow('not a terrain file');
    expect(() => decodeTerrain(encoded((view) => view.setUint8(5, 0)))).toThrow('bad raster');
    expect(() => decodeTerrain(encoded((view) => view.setUint16(20, 300, true)))).toThrow('bad raster');
    expect(() => decodeTerrain(encoded((view) => view.setUint16(42, 2, true)))).toThrow('runs past the end');
    expect(() => decodeTerrain(encoded((view) => view.setUint16(48, 9, true)))).toThrow('runs past the end');
    expect(() => decodeTerrain(encoded(undefined, 1))).toThrow('trailing bytes');
  });

  it('covers every tile of the town with a 10 m raster', () => {
    const terrain = real();
    // 120 Kacheln: i −7 bis 2, j −6 bis 5
    expect(terrain).toMatchObject({ x0: -2800, z0: -2400, step: 10, columns: 401, rows: 481 });
    expect([...terrain.bases.keys()].sort()).toEqual(MANIFEST.map((t) => `${t.i},${t.j}`).sort());
    // Je LoD2-Gebäude der Kachel eine Bodenhöhe, in derselben Reihenfolge
    let buildings = 0;
    for (const { i, j } of MANIFEST) {
      const count = existsSync(join(CITY, `lod2/x${i}z${j}.bin`)) ? tile('lod2', i, j).lod2.length : 0;
      expect(terrain.bases.get(`${i},${j}`)?.length).toBe(count);
      buildings += count;
    }
    expect(buildings).toBe(9425); // 9 426 ohne das Brückenbauwerk über der Taubentalstraße
    // Die Stufe zwischen Singold und Bahnhof: etwa zehn Meter von West nach Ost. Aus den Hausböden gemessen 549,1 und
    // 559,2 m (AUFTRAG.md), im Geländemodell DGM1 (seit 25.12.2026) auf einen Meter dasselbe
    expect(Math.abs(heightAt(terrain, -750, 100) + 552 - 549.1)).toBeLessThan(1);
    expect(Math.abs(heightAt(terrain, -150, 100) + 552 - 559.2)).toBeLessThan(1);
  });
});

describe('heightAt', () => {
  const terrain = decodeTerrain(encoded());

  it('follows the drawn triangles, like height_at in terrain.py', () => {
    expect(heightAt(terrain, 0, 100)).toBe(0);
    expect(heightAt(terrain, 10, 110)).toBe(4);
    expect(heightAt(terrain, 20, 120)).toBe(10);
    // Auf der Diagonale zählen nur ihre beiden Ecken
    expect(heightAt(terrain, 15, 115)).toBeCloseTo(7, 12);
    // Dreieck nach +x (Ecken 4, 5, 10) und nach +z (4, 7, 10), nicht bilinear (6,5)
    expect(heightAt(terrain, 17.5, 112.5)).toBeCloseTo(4 + 0.75 * 1 + 0.25 * 5, 12);
    expect(heightAt(terrain, 12.5, 117.5)).toBeCloseTo(4 + 0.25 * 3 + 0.75 * 3, 12);
  });

  it('repeats the border outside the raster', () => {
    expect(heightAt(terrain, -50, 90)).toBe(0);
    expect(heightAt(terrain, 500, 500)).toBe(10);
    expect(heightAt(terrain, 500, 105)).toBeCloseTo(3.5, 12);
  });

  it('finds the lowest ground under a set of points', () => {
    expect(lowest(terrain, [[20, 120], [10, 110], [15, 115]])).toBe(4);
  });
});

describe('cut', () => {
  const terrain = hilly();

  it('leaves a triangle inside one triangle of the mesh alone', () => {
    const parts = cut(terrain, [12, 1, 11], [18, 2, 12], [18, 3, 17]);
    expect(parts).toEqual([[[12, 1, 11], [18, 2, 12], [18, 3, 17]]]);
  });

  it('cuts along raster lines and diagonals without losing area', () => {
    const a: Vec3 = [3, 5, 4];
    const b: Vec3 = [37, 5, 9];
    const c: Vec3 = [14, 5, 36];
    const parts = cut(terrain, a, b, c);
    expect(parts.length).toBeGreaterThan(10);
    const fans = parts.flatMap((part) => part.slice(2).map((p, k) => [part[0] as Vec3, part[k + 1] as Vec3, p]));
    expect(fans.reduce((sum, fan) => sum + area(fan), 0)).toBeCloseTo(area([a, b, c]), 9);
    for (const part of parts) {
      const mx = part.reduce((sum, p) => sum + p[0], 0) / part.length;
      const mz = part.reduce((sum, p) => sum + p[2], 0) / part.length;
      const cx = Math.floor(mx / 10) * 10;
      const cz = Math.floor(mz / 10) * 10;
      const upper = mx - cx >= mz - cz;
      for (const p of part) {
        // In einer Zelle und auf einer Seite ihrer Diagonale
        expect(p[0]).toBeGreaterThanOrEqual(cx - 1e-9);
        expect(p[0]).toBeLessThanOrEqual(cx + 10 + 1e-9);
        expect(p[2]).toBeGreaterThanOrEqual(cz - 1e-9);
        expect(p[2]).toBeLessThanOrEqual(cz + 10 + 1e-9);
        expect((p[0] - cx - (p[2] - cz)) * (upper ? 1 : -1)).toBeGreaterThanOrEqual(-1e-9);
        expect(p[1]).toBe(5);
      }
    }
  });

  it('interpolates the height of new corners along the edges', () => {
    const parts = cut(terrain, [5, 0, 2], [25, 20, 2], [5, 0, 8]);
    const onLine = parts.flat().filter((p) => p[0] === 10 || p[0] === 20);
    expect(onLine.length).toBeGreaterThan(0);
    for (const p of parts.flat()) {
      // Die Ebene des Dreiecks: y = x − 5
      expect(p[1]).toBeCloseTo(p[0] - 5, 9);
    }
  });

  it('drops slivers and degenerate triangles', () => {
    expect(cut(terrain, [1, 0, 1], [2, 0, 2], [3, 0, 3])).toEqual([]);
    expect(cut(terrain, [5, 0, 5], [15, 0, 5], [25, 0, 5])).toEqual([]);
  });
});

describe('draped geometry', () => {
  it('lays every triangle parallel onto the ground, at its own small distance', () => {
    const terrain = hilly();
    const builder = new DrapedBuilder(terrain);
    builder.triUp([2, 1.25, 3], [38, 1.25, 12], [9, 1.25, 37], rgb('#CFCDC8'), 0.5);
    builder.quadUp([-5, 0.3, -5], [45, 0.3, -5], [45, 0.3, 45], [-5, 0.3, 45], rgb('#93BE66'));
    const data = builder.build() as MeshData;
    expect(data.position.length / 9).toBeGreaterThan(40);
    expect(data.color.length).toBe(data.position.length);
    for (const { points } of triangles(data)) {
      const offset = points[0][1] - heightAt(terrain, points[0][0], points[0][2]);
      expect(Math.abs(offset - 1.25) < 1e-5 || Math.abs(offset - 0.3) < 1e-5).toBe(true);
      for (const p of samples(points)) {
        expect(p[1] - heightAt(terrain, p[0], p[2])).toBeCloseTo(offset, 4);
      }
      // Vorderseite oben
      const [a, b, c] = points;
      expect((b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2])).toBeGreaterThan(0);
    }
  });

  it('draws the ground itself with two triangles per cell, split like heightAt', () => {
    const terrain = hilly();
    const builder = new MeshBuilder();
    terrainGrid(builder, terrain, [0, 0, 40, 30], rgb('#A9C77C'), 0.93);
    const list = triangles(builder.build());
    expect(list.length).toBe(4 * 3 * 2);
    expect(list.reduce((sum, t) => sum + area(t.points), 0)).toBeCloseTo(40 * 30, 6);
    for (const { points } of list) {
      for (const p of samples(points)) {
        expect(p[1]).toBeCloseTo(heightAt(terrain, p[0], p[2]), 5);
      }
    }
  });

  it('keeps a stream level across and lets it follow the slope', () => {
    // Hang nach Osten und quer dazu geneigt
    const terrain = made((x, z) => x * 0.1 + z * 0.05);
    const builder = new MeshBuilder();
    const line = [[2, 20], [22, 20], [38, 24]] as const;
    waterBand(builder, terrain, line, 6, 0.98, rgb('#4FA3D1'), 0.05);
    const list = triangles(builder.build());
    // Quer waagerecht: In jedem Dreieck liegen Ecken an derselben Stelle des Laufs gleich hoch
    for (const { points } of list) {
      const levels = [...new Set(points.map((p) => p[1].toFixed(4)))];
      expect(levels.length).toBeLessThanOrEqual(2);
      for (const p of samples(points)) {
        expect(p[1]).toBeGreaterThan(heightAt(terrain, p[0], p[2]));
      }
    }
    // Dem Gefälle nach: am östlichen Ende höher als am westlichen
    const ys = list.flatMap((t) => t.points.map((p) => p[1]));
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(3);
    // Schmale Rinnsale ohne runde Gelenke, wie band()
    const narrow = new MeshBuilder();
    waterBand(narrow, terrain, line, 0.8, 0.98, rgb('#4FA3D1'), 0.05);
    expect(triangles(narrow.build()).length).toBe((4 + 4) * 2);
  });

  it('keeps a pond level, at the highest ground under it', () => {
    const terrain = made((x) => x * 0.2);
    expect(highestUnder(terrain, [2, 2], [33, 4], [5, 30])).toBeCloseTo(6.6, 9);
    const ground = new MeshBuilder();
    const water = new MeshBuilder();
    const pond = Int32Array.from([20, 20, 330, 20, 330, 300, 20, 300]);
    const content: Tile = { set: 'osm', i: 0, j: 0, lod2: [], osm: [], areas: [{ kind: 11, rings: [pond] }, { kind: 11, rings: [] }], ways: [], platforms: [], trees: new Int32Array(0), officialTrees: new Int32Array(0), silos: [], chimneys: [], trains: [], underpasses: [] };
    buildGround(content, ground, water, new MeshBuilder(), terrain);
    const ys = triangles(water.build()).flatMap((t) => t.points.map((p) => p[1]));
    expect(new Set(ys.map((y) => y.toFixed(4))).size).toBe(1);
    expect(ys[0]).toBeCloseTo(6.6 + 0.12 + 11 * 0.06, 5);
    expect(ground.build()).toBeNull();
  });
});

describe('buildings on the terrain', () => {
  function parts(terrain: Terrain | null): BuildingParts {
    return { walls: new MeshBuilder(), roofs: new MeshBuilder(), windows: { dark: new MeshBuilder(), lit: new MeshBuilder() }, roofFaces: new RoofCollector(), terrain };
  }

  const empty: Tile = { set: 'osm', i: 0, j: 0, lod2: [], osm: [], areas: [], ways: [], platforms: [], trees: new Int32Array(0), officialTrees: new Int32Array(0), silos: [], chimneys: [], trains: [], underpasses: [] };
  const box: Tile['lod2'][number] = {
    kind: 1,
    height: 60,
    cx: 200,
    cz: 200,
    // Ein Quader 8 × 6 m, 6 m hoch, mit einem Aufbau, dessen Wand erst in 4 m Höhe beginnt
    vertices: Int32Array.from([-40, -30, 0, 40, -30, 0, 40, 30, 0, -40, 30, 0, -40, -30, 60, 40, -30, 60, 40, 30, 60, -40, 30, 60, -40, -30, 40, 40, -30, 40, 40, -30, 80, -40, -30, 80]),
    faces: [
      { roof: false, indices: Uint32Array.from([0, 1, 5, 4]) },
      { roof: false, indices: Uint32Array.from([1, 2, 6, 5]) },
      { roof: false, indices: Uint32Array.from([8, 9, 10, 11]) },
      { roof: true, indices: Uint32Array.from([4, 5, 6, 7]) },
    ],
  };
  const range = (mesh: MeshData | null) => {
    const ys = triangles(mesh).flatMap((t) => t.points.map((p) => p[1]));
    return [Math.min(...ys), Math.max(...ys)];
  };

  it('lifts an official model as a whole to its own ground height and lengthens its walls', () => {
    const terrain = made(() => 1, [['0,0', [3.5]]]);
    const flatParts = parts(null);
    buildBuildings({ ...empty, lod2: [box] }, flatParts);
    const lifted = parts(terrain);
    buildBuildings({ ...empty, lod2: [box] }, lifted);
    expect(range(flatParts.walls.build())).toEqual([0, 8]);
    // Wände am Boden reichen 1,5 m tiefer; die Wand des Aufbaus beginnt weiter bei 4 m
    expect(range(lifted.walls.build())).toEqual([3.5 - SKIRT, 3.5 + 8]);
    const upper = triangles(lifted.walls.build()).slice(4);
    expect(Math.min(...upper.flatMap((t) => t.points.map((p) => p[1])))).toBe(3.5 + 4);
    // Das Dach ist nicht verbogen, nur gehoben; Dachflächen und Fenster gehen mit
    expect(range(lifted.roofs.build())).toEqual([9.5, 9.5]);
    expect([...lifted.roofFaces.build().points].filter((_, k) => k % 3 === 1)).toEqual([9.5, 9.5, 9.5, 9.5]);
    const windows = [...triangles(lifted.windows.dark.build()), ...triangles(lifted.windows.lit.build())];
    const before = [...triangles(flatParts.windows.dark.build()), ...triangles(flatParts.windows.lit.build())];
    expect(windows.length).toBe(before.length);
    expect(windows.length).toBeGreaterThan(0);
    windows.forEach((t, k) => expect(t.points[0][1]).toBeCloseTo((before[k] as Triangle).points[0][1] + 3.5, 5));
    // Danach steht wieder alles auf null
    expect(lifted.walls.lift).toBe(0);
    expect(lifted.roofFaces.lift).toBe(0);
  });

  it('puts an official model without a ground height onto the raster', () => {
    const terrain = made((x) => x * 0.1);
    const lifted = parts(terrain);
    buildBuildings({ ...empty, lod2: [box] }, lifted);
    expect(range(lifted.roofs.build())).toEqual([8, 8]);
  });

  it('puts houses from OpenStreetMap and platforms at the lowest ground under their corners', () => {
    const terrain = made((x) => x * 0.1);
    const house: OsmBuilding = { kind: 1, height: 50, cx: 200, cz: 200, rects: [{ mx: 200, mz: 200, length: 100, width: 60, angle: 0 }], ring: new Int32Array(0) };
    const shed: OsmBuilding = { kind: 2, height: 30, cx: 320, cz: 100, rects: [], ring: Int32Array.from([300, 80, 340, 80, 340, 120, 300, 120]) };
    const carport: OsmBuilding = { ...shed, kind: 7 };
    expect(osmCorners(house)).toEqual([[15, 17], [25, 17], [25, 23], [15, 23]]);
    expect(osmCorners(shed)).toEqual([[30, 8], [34, 8], [34, 12], [30, 12]]);
    const turned = osmCorners({ ...house, rects: [{ mx: 200, mz: 200, length: 100, width: 60, angle: 900 }] });
    expect(turned[0]?.[0]).toBeCloseTo(23, 9);
    expect(turned[0]?.[1]).toBeCloseTo(15, 9);

    const built = parts(terrain);
    buildBuildings({ ...empty, osm: [house] }, built);
    // Tiefste Ecke bei x = 15: Boden 1,5 m; Wände reichen bis 0
    expect(range(built.walls.build())[0]).toBeCloseTo(1.5 - SKIRT, 5);
    expect(built.walls.build()?.tags[0]).toBe(OSM_TAG);

    const flatRoof = parts(terrain);
    buildBuildings({ ...empty, osm: [shed] }, flatRoof);
    expect(range(flatRoof.walls.build())).toEqual([3 - SKIRT, 3 + 3].map((v) => Math.fround(v)));

    const open = parts(terrain);
    buildBuildings({ ...empty, osm: [carport] }, open);
    // Pfosten reichen tiefer, der Rand des Dachs nicht
    expect(range(open.walls.build())[0]).toBeCloseTo(3 - SKIRT, 5);
    expect(range(open.roofs.build())).toEqual([3 + 3 + 0.45, 3 + 3 + 0.45].map((v) => Math.fround(v)));

    const platform = parts(terrain);
    buildBuildings({ ...empty, platforms: [Int32Array.from([100, 0, 140, 0, 140, 300, 100, 300]), Int32Array.from([0, 0, 10, 10])] }, platform);
    expect(range(platform.walls.build())).toEqual([1 - SKIRT, 1 + 2.1].map((v) => Math.fround(v)));

    const lone = parts(terrain);
    buildBuildings({ ...empty, osm: [{ ...shed, ring: new Int32Array(0) }] }, lone);
    expect(lone.walls.build()).toBeNull();
  });
});

describe('the eight tiles on the real terrain', () => {
  const terrain = real();
  const built = TILES.map(({ i, j }) => ({ i, j, osm: buildTileGeometry(tile('osm', i, j), [], terrain), lod2: buildTileGeometry(tile('lod2', i, j), [], terrain) }));

  it('keeps every point of every way, area and rail above the ground', () => {
    let count = 0;
    let lowestGap = Infinity;
    for (const { osm } of built) {
      for (const { points } of [...triangles(osm.ground), ...triangles(osm.steel)]) {
        const offset = points[0][1] - heightAt(terrain, points[0][0], points[0][2]);
        lowestGap = Math.min(lowestGap, offset);
        for (const p of samples(points)) {
          // Genau parallel zum Boden: überall im Dreieck derselbe Abstand (Float32 bei x bis 1200 m: unter 2 mm)
          if (Math.abs(p[1] - heightAt(terrain, p[0], p[2]) - offset) > 2e-3) {
            throw new Error(`not parallel at ${p.join(' ')}`);
          }
        }
        count += 1;
      }
      for (const { points } of triangles(osm.water)) {
        for (const p of samples(points)) {
          lowestGap = Math.min(lowestGap, p[1] - heightAt(terrain, p[0], p[2]));
        }
        count += 1;
      }
    }
    expect(count).toBeGreaterThan(100_000);
    // Die tiefste Ebene ist Acker, 0,12 m über dem Boden
    expect(lowestGap).toBeGreaterThan(0.11);
  }, 60_000);

  it('joins the ground of neighbouring tiles without a gap', () => {
    const edge = (i: number, j: number, axis: 0 | 2, value: number) => {
      const found = built.find((t) => t.i === i && t.j === j);
      const points = triangles(found?.osm.terrain).flatMap((t) => t.points.filter((p) => p[axis] === value));
      return [...new Set(points.map((p) => `${p[axis === 0 ? 2 : 0]} ${p[1]}`))].sort();
    };
    for (const { i, j } of TILES) {
      const here = built.find((t) => t.i === i && t.j === j);
      const grid = triangles(here?.osm.terrain);
      // Die Kachel ist ganz bedeckt: 40 × 40 Zellen, zwei Dreiecke je Zelle
      expect(grid.length).toBe(3200);
      expect(grid.reduce((sum, t) => sum + area(t.points), 0)).toBeCloseTo(400 * 400, 3);
      expect(here?.lod2.terrain).toBeNull();
      if (i < 0) {
        const shared = edge(i, j, 0, (i + 1) * 400);
        expect(shared.length).toBe(41);
        expect(edge(i + 1, j, 0, (i + 1) * 400)).toEqual(shared);
      }
      if (j < 0) {
        const shared = edge(i, j, 2, (j + 1) * 400);
        expect(shared.length).toBe(41);
        expect(edge(i, j + 1, 2, (j + 1) * 400)).toEqual(shared);
      }
    }
  });

  it('joins the ground of all tiles of the town without a gap', () => {
    const edges = new Map<string, string>();
    for (const { i, j } of MANIFEST) {
      const builder = new MeshBuilder();
      terrainGrid(builder, terrain, [i * 400, j * 400, (i + 1) * 400, (j + 1) * 400], rgb('#A9C77C'), 0);
      const grid = triangles(builder.build());
      expect(grid.length).toBe(3200);
      const side = (axis: 0 | 2, value: number) => [...new Set(grid.flatMap((t) => t.points.filter((p) => p[axis] === value)).map((p) => `${p[axis === 0 ? 2 : 0]} ${p[1]}`))].sort().join('|');
      edges.set(`${i},${j} west`, side(0, i * 400));
      edges.set(`${i},${j} east`, side(0, (i + 1) * 400));
      edges.set(`${i},${j} north`, side(2, j * 400));
      edges.set(`${i},${j} south`, side(2, (j + 1) * 400));
    }
    let shared = 0;
    for (const { i, j } of MANIFEST) {
      for (const [mine, other] of [[`${i},${j} east`, `${i + 1},${j} west`], [`${i},${j} south`, `${i},${j + 1} north`]] as const) {
        if (edges.has(other)) {
          expect(edges.get(mine)?.split('|').length).toBe(41);
          expect(edges.get(other)).toBe(edges.get(mine));
          shared += 1;
        }
      }
    }
    // 10 × 12 Kacheln: 9 × 12 + 10 × 11 gemeinsame Kanten
    expect(shared).toBe(218);
  });

  it('puts every tree with its foot on the ground', () => {
    for (const { osm } of built) {
      expect(osm.treeHeights?.length).toBe(osm.trees.length / TREE_STRIDE);
      for (let k = 0; k < (osm.treeHeights?.length ?? 0); k++) {
        expect(osm.treeHeights?.[k]).toBeCloseTo(heightAt(terrain, osm.trees[k * TREE_STRIDE] ?? 0, osm.trees[k * TREE_STRIDE + 1] ?? 0), 4);
      }
    }
  });

  it('lifts every official building by its own ground height without bending it', () => {
    const flat = buildTileGeometry(tile('lod2', -1, 0));
    const lifted = built.find((t) => t.i === -1 && t.j === 0)?.lod2;
    const bases = terrain.bases.get('-1,0') as Float64Array;
    const roofs = lifted?.roofs as MeshData;
    const before = flat.roofs as MeshData;
    expect(roofs.position.length).toBe(before.position.length);
    for (let k = 0; k < roofs.position.length; k += 3) {
      const base = bases[roofs.tags[Math.floor(k / 9)] ?? 0] as number;
      expect(roofs.position[k]).toBe(before.position[k]);
      expect(roofs.position[k + 2]).toBe(before.position[k + 2]);
      if (Math.abs((roofs.position[k + 1] ?? 0) - (before.position[k + 1] ?? 0) - base) > 1e-4) {
        throw new Error(`roof bent at ${k}`);
      }
    }
    // Klick: Marken und Höhen über Grund bleiben
    expect(lifted?.walls?.tags).toEqual(flat.walls?.tags);
    expect(lifted?.heights).toEqual(flat.heights);
    // Dachflächen für Solarmodule gehen mit
    expect(lifted?.roofFaces.points[1]).toBeCloseTo((flat.roofFaces.points[1] ?? 0) + (bases[lifted?.roofFaces.tags[0] ?? 0] ?? 0), 4);
    // Ohne Gelände kommt nichts dazu
    expect('terrain' in flat || 'treeHeights' in flat).toBe(false);
  });
});

describe('tile worker with terrain', () => {
  const fetcher = vi.fn((input: RequestInfo | URL) => Promise.resolve(new Response(file(String(input).replace('/city/', ''))))) as unknown as typeof fetch;

  it('builds every tile on the ground the main thread sent once', async () => {
    const posted: TileResponse[] = [];
    const receive = serve({ postMessage: (message) => posted.push(message) }, fetcher);
    const ground = real();
    await receive({ id: 1, url: '/city/lod2/x-1z0.bin' });
    await receive({ type: 'ground', ground });
    await receive({ id: 2, url: '/city/lod2/x-1z0.bin' });
    await receive({ id: 3, url: '/city/osm/x-1z0.bin' });
    await receive({ id: 5, url: '/city/trees/x-1z0.bin' });
    await receive({ type: 'ground', ground: null });
    await receive({ id: 4, url: '/city/osm/x-1z0.bin' });
    const [flat, lifted, osm, trees, flatAgain] = posted;
    expect(flat?.ok && flat.geometry.walls?.position).toEqual(buildTileGeometry(tile('lod2', -1, 0)).walls?.position);
    expect(lifted?.ok && lifted.geometry.walls?.position).toEqual(buildTileGeometry(tile('lod2', -1, 0), [], ground).walls?.position);
    expect(osm?.ok && osm.geometry.terrain?.position.length).toBe(3200 * 9);
    expect(flatAgain?.ok && 'terrain' in flatAgain.geometry).toBe(false);
    // Auch die neuen Felder wechseln den Thread ohne Kopie
    const buffers = osm?.ok ? transferables(osm.geometry) : [];
    expect(osm?.ok && buffers.includes(osm.geometry.terrain?.position.buffer as ArrayBuffer)).toBe(true);
    const treeBuffers = trees?.ok ? transferables(trees.geometry) : [];
    expect(trees?.ok && (trees.geometry.treeHeights?.length ?? 0) > 0 && treeBuffers.includes(trees.geometry.treeHeights?.buffer as ArrayBuffer)).toBe(true);
  });

  it('reports a missing tile', async () => {
    const missing = vi.fn(() => Promise.resolve(new Response('', { status: 404 }))) as unknown as typeof fetch;
    expect(await handle({ id: 7, url: '/city/osm/x9z9.bin' }, missing)).toEqual({ id: 7, ok: false, error: 'HTTP 404' });
  });

  it('sends the ground to the worker before the tiles', () => {
    const worker: WorkerLike = { postMessage: vi.fn(), onmessage: null, terminate: vi.fn() };
    const loader = new TileLoader(worker);
    loader.setGround(null);
    const pending = loader.load('/city/osm/x0z0.bin', [3]);
    expect(worker.postMessage).toHaveBeenNthCalledWith(1, { type: 'ground', ground: null });
    expect(worker.postMessage).toHaveBeenNthCalledWith(2, { id: 1, url: '/city/osm/x0z0.bin', turned: [3] });
    const geometry = buildTileGeometry(tile('osm', 0, 0));
    worker.onmessage?.({ data: { id: 1, ok: true, geometry } } as MessageEvent<TileResponse>);
    return expect(pending).resolves.toBe(geometry);
  });
});

describe('simplified ground', () => {
  /** Selbst gebaut: 9 × 9 Knoten, links eben, rechts ein Buckel */
  const bumpy = (): Terrain => {
    const heights = new Float64Array(81);
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        heights[r * 9 + c] = c >= 5 ? Math.sin(c * 1.3) * 2 + Math.cos(r * 0.9) : c * 0.1;
      }
    }
    return { x0: 0, z0: 0, step: 10, columns: 9, rows: 9, heights, bases: new Map() };
  };

  it('merges flat cells into blocks, keeps the bumps and closes every edge', () => {
    const terrain = simplify(bumpy(), 0.1, 4);
    const blocks = terrain.blocks;
    expect(blocks?.size.includes(4)).toBe(true);
    expect(blocks?.size.includes(1)).toBe(true);
    // Eben: dieselbe Höhe wie vorher; Buckel: auf den Knoten genau
    expect(heightAt(terrain, 15, 15)).toBeCloseTo(0.15);
    expect(heightAt(terrain, 70, 30)).toBeCloseTo(Math.sin(7 * 1.3) * 2 + Math.cos(3 * 0.9), 6);
    // Kein Sprung an einer Kante zwischen großem und kleinem Block
    expect(heightAt(terrain, 40 - 1e-6, 25)).toBeCloseTo(heightAt(terrain, 40 + 1e-6, 25), 6);
  });

  it('cuts only at blocks and draws the ground with two triangles per block', () => {
    const terrain = simplify(bumpy(), 0.1, 4);
    // Ein Dreieck im ebenen Block bleibt ganz, eines über den Buckel zerfällt
    expect(cut(terrain, [2, 1, 2], [30, 1, 2], [2, 1, 30])).toHaveLength(2);
    const parts = cut(terrain, [0, 1, 0], [80, 1, 0], [0, 1, 80]);
    const area = parts.reduce((sum, part) => sum + Math.abs(part.reduce((a, p, k) => a + p[0] * (part[(k + 1) % part.length] as Vec3)[2] - (part[(k + 1) % part.length] as Vec3)[0] * p[2], 0)) / 2, 0);
    expect(area).toBeCloseTo(3200, 3);
    const builder = new MeshBuilder();
    terrainGrid(builder, terrain, [0, 0, 80, 80], rgb('#A9C77C'), 0.9);
    const grid = builder.build();
    const triangles = (grid?.position.length ?? 0) / 9;
    expect(triangles).toBeLessThan(2 * 64);
    expect(triangles).toBeGreaterThanOrEqual(2 * (terrain.blocks?.size.length ?? 0));
    // Ein Rechteck quer über Blöcke: abgeschnitten, Fläche stimmt
    const half = new MeshBuilder();
    terrainGrid(half, terrain, [10, 10, 30, 30], rgb('#A9C77C'), 0.9);
    expect(((half.build()?.position.length ?? 0) / 9) * 1).toBeGreaterThanOrEqual(2);
  });
});

describe('water on its course', () => {
  it('lays a river area on the level of its course and a pond level over the highest ground', () => {
    const slope = made((x) => x / 10);
    const ground = Object.assign(slope, { water: [{ width: 6, points: [[0, 20], [40, 20]] as [number, number][], levels: [0.5, -1] }] });
    const river: Tile = { ...tile('osm', 0, 0), areas: [{ kind: 11, rings: [Int32Array.from([0, 170, 400, 170, 400, 230, 0, 230])] }], ways: [{ kind: 8, width: 30, line: Int32Array.from([0, 200, 400, 200]) }] };
    const water = new MeshBuilder();
    buildGround({ ...river, lod2: [], osm: [], platforms: [] }, new DrapedBuilder(ground), water, new DrapedBuilder(ground), ground);
    const position = water.build()?.position ?? new Float32Array();
    // Ecken der Fläche bei x = 0 und x = 40 liegen auf dem Spiegel des Laufs (plus ihr kleiner Abstand)
    const ys = new Set<number>();
    for (let k = 0; k < position.length; k += 3) {
      if (position[k] === 0 || position[k] === 40) {
        ys.add(Math.round((position[k + 1] ?? 0) * 100) / 100);
      }
    }
    expect([...ys].some((y) => y > 0.5 && y < 1.5)).toBe(true);
    // Ohne Lauf in der Nähe bleibt ein Teich waagerecht
    const pond: Tile = { ...river, areas: [{ kind: 11, rings: [Int32Array.from([0, 300, 100, 300, 100, 380])] }], ways: [] };
    const still = new MeshBuilder();
    buildGround({ ...pond, lod2: [], osm: [], platforms: [] }, new DrapedBuilder(ground), still, new DrapedBuilder(ground), ground);
    const level = new Set<number>();
    const points = still.build()?.position ?? new Float32Array();
    for (let k = 1; k < points.length; k += 3) {
      level.add(Math.round((points[k] ?? 0) * 1000));
    }
    expect(level.size).toBe(1);
  });
});
