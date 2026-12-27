import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import digests from './city-digest.json';
import { decodeTile, FormatError, type Polyline, type Tile } from './decode';

const CITY = join(__dirname, '..', '..', '..', 'public', 'city');

function read(path: string): ArrayBuffer {
  const bytes = readFileSync(join(CITY, path));
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

function points(lines: Polyline[]): [number, number] {
  let count = 0;
  let sum = 0;
  for (const line of lines) {
    count += line.length / 2;
    for (const value of line) {
      sum += value;
    }
  }
  return [count, sum];
}

/** Dieselben Zählwerte und Prüfsummen wie scripts/city/digest.py */
function digest(tile: Tile): Record<string, number> {
  const buildings = [...tile.lod2, ...tile.osm];
  let vertices = 0;
  let faces = 0;
  let roofs = 0;
  let indices = 0;
  for (const b of tile.lod2) {
    for (let k = 0; k < b.vertices.length; k += 3) {
      vertices += (b.vertices[k] ?? 0) + 2 * (b.vertices[k + 1] ?? 0) + 3 * (b.vertices[k + 2] ?? 0);
    }
    faces += b.faces.length;
    for (const face of b.faces) {
      roofs += face.roof ? 1 : 0;
      for (const index of face.indices) {
        indices += index;
      }
    }
  }
  const [ringPoints, ring] = points(tile.osm.filter((b) => b.ring.length > 0).map((b) => b.ring));
  const [areaPoints, areaSum] = points(tile.areas.flatMap((area) => area.rings));
  const [wayPoints, waySum] = points(tile.ways.map((way) => way.line));
  const [platformPoints, platformSum] = points(tile.platforms);
  const [trainPoints, trainSum] = points(tile.trains);
  let treeSum = 0;
  for (let k = 0; k < tile.trees.length; k += 3) {
    treeSum += (tile.trees[k] ?? 0) + 2 * (tile.trees[k + 1] ?? 0) + 3 * (tile.trees[k + 2] ?? 0);
  }
  let officialSum = 0;
  for (let k = 0; k < tile.officialTrees.length; k += 4) {
    const t = tile.officialTrees;
    officialSum += (t[k] ?? 0) + 2 * (t[k + 1] ?? 0) + 3 * (t[k + 2] ?? 0) + 5 * (t[k + 3] ?? 0);
  }
  const sum = <T>(list: T[], value: (item: T) => number) => list.reduce((total, item) => total + value(item), 0);

  return {
    anchor: sum(buildings, (b) => b.cx + 2 * b.cz),
    areaKinds: sum(tile.areas, (a) => a.kind),
    areaPoints,
    areaSum,
    areas: tile.areas.length,
    buildings: buildings.length,
    chimneys: sum(tile.chimneys, (c) => c.x + 2 * c.z),
    faces,
    height: sum(buildings, (b) => b.height),
    indices,
    kinds: sum(buildings, (b) => b.kind),
    official: tile.officialTrees.length / 4,
    officialSum,
    platformPoints,
    platformSum,
    rects: sum(tile.osm, (b) => sum(b.rects, (r) => r.mx + 2 * r.mz + 3 * r.length + 5 * r.width + 7 * r.angle)),
    ring,
    ringPoints,
    roofs,
    silos: sum(tile.silos, (s) => s.x + 2 * s.z + 3 * s.radius),
    trainPoints,
    trainSum,
    treeSum,
    trees: tile.trees.length / 3,
    vertices,
    wayKinds: sum(tile.ways, (w) => w.kind + w.width),
    wayPoints,
    waySum,
    ways: tile.ways.length,
  };
}

describe('decodeTile', () => {
  const files = Object.keys(digests);

  it('covers every tile in public/city', () => {
    const onDisk = ['lod2', 'osm', 'trees'].flatMap((dir) => readdirSync(join(CITY, dir)).filter((name) => name !== 'paths.bin' && name !== 'roads.bin').map((name) => `${dir}/${name}`)).sort();
    expect(files.sort()).toEqual(onDisk);
  });

  it.each(files)('agrees with the Python reference on %s', (path) => {
    expect(digest(decodeTile(read(path)))).toEqual(digests[path as keyof typeof digests]);
  });

  it('adds up to the check values of the plan (section 6)', () => {
    let lod2 = 0;
    let osmBuildings = 0;
    let trees = 0;
    let official = 0;
    for (const path of files) {
      const tile = decodeTile(read(path));
      lod2 += tile.lod2.length;
      osmBuildings += tile.osm.length;
      trees += tile.trees.length / 3;
      official += tile.officialTrees.length / 4;
    }
    expect(lod2).toBe(9425); // 9 426 ohne das Brückenbauwerk über der Taubentalstraße
    expect(osmBuildings).toBe(135);
    // Amtliche Einzelbäume (27.12.2026); dazu 6 aus OSM und 6 gezeichnete im Wald ohne amtlichen Baum
    expect(official).toBe(26231);
    expect(trees).toBe(12);
  }, 30_000);

  it('finds St. Michael with 68.8 m', () => {
    // Kirchturm nahe x −323, z −20 (Plan, Abschnitt 6)
    const tile = decodeTile(read('lod2/x-1z-1.bin'));
    const tallest = tile.lod2
      .filter((b) => Math.hypot(b.cx / 10 + 323, b.cz / 10 + 20) < 22)
      .reduce((best, b) => (b.height > best ? b.height : best), 0);
    expect(tallest).toBe(688);
  });

  it('reads the two train paths', () => {
    const tile = decodeTile(read('osm/trains.bin'));
    expect(tile.trains).toHaveLength(2);
    expect(tile.i).toBe(0);
    expect(tile.set).toBe('osm');
  });

  it('rejects broken files and skips unknown sections', () => {
    const header = [0x53, 0x4c, 0x43, 0x54, 1, 2, 0, 0, 0, 0, 0, 0];
    const make = (bytes: number[]) => new Uint8Array(bytes).buffer;
    expect(() => decodeTile(make([1, 2, 3]))).toThrow(FormatError);
    expect(() => decodeTile(make([0x58, ...header.slice(1)]))).toThrow('not a city tile');
    expect(() => decodeTile(make([...header.slice(0, 4), 2, ...header.slice(5)]))).toThrow('version 2');
    expect(() => decodeTile(make([...header.slice(0, 5), 4, ...header.slice(6)]))).toThrow('data set 4');
    expect(() => decodeTile(make([...header, 8, 1, 9, 0]))).toThrow('runs past the end');
    // Schlot mit einem Byte zu viel
    expect(() => decodeTile(make([...header, 8, 1, 3, 2, 4, 0]))).toThrow('trailing bytes');
    expect(() => decodeTile(make([...header, 8, 1, 1, 2]))).toThrow('unexpected end');

    const unknown = decodeTile(make([...header, 42, 1, 2, 7, 7, 8, 1, 2, 2, 4]));
    expect(unknown.chimneys).toEqual([{ x: 1, z: 2 }]);
    // Große LEB128-Zahl (über 2^21)
    const far = decodeTile(make([...header, 8, 1, 5, 0x80, 0x80, 0x80, 0x01, 0]));
    expect(far.chimneys).toEqual([{ x: 1_048_576, z: 0 }]);
  });
});
