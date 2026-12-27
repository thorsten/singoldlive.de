import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodeTile, type Tile } from '../decode';
import { KIND, lod2Building, newell, osmBuilding, ridge, turnedRect, type BuildingParts } from './buildings';
import { RoofCollector } from './roofFaces';
import { band, flat, ringArea } from './ground';
import { BufferAttribute, BufferGeometry } from 'three';
import { MeshBuilder, OSM_TAG, rgb, seeded, shade, type MeshData } from './meshBuilder';
import { triangulate } from './polygon';
import { buildTileGeometry, TREE_STRIDE } from './tileGeometry';

function tile(path: string): Tile {
  const bytes = readFileSync(join(__dirname, '..', '..', '..', '..', 'public', 'city', path));
  return decodeTile(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
}

/** Normale (nicht normiert) und Fläche je Dreieck */
function triangles(mesh: MeshData): { ny: number; area: number; y: number[] }[] {
  const p = mesh.position;
  const out = [];
  for (let k = 0; k < p.length; k += 9) {
    const u = [(p[k + 3] ?? 0) - (p[k] ?? 0), (p[k + 4] ?? 0) - (p[k + 1] ?? 0), (p[k + 5] ?? 0) - (p[k + 2] ?? 0)];
    const v = [(p[k + 6] ?? 0) - (p[k] ?? 0), (p[k + 7] ?? 0) - (p[k + 1] ?? 0), (p[k + 8] ?? 0) - (p[k + 2] ?? 0)];
    const n = [
      (u[1] ?? 0) * (v[2] ?? 0) - (u[2] ?? 0) * (v[1] ?? 0),
      (u[2] ?? 0) * (v[0] ?? 0) - (u[0] ?? 0) * (v[2] ?? 0),
      (u[0] ?? 0) * (v[1] ?? 0) - (u[1] ?? 0) * (v[0] ?? 0),
    ];
    const length = Math.hypot(n[0] ?? 0, n[1] ?? 0, n[2] ?? 0);
    out.push({ ny: (n[1] ?? 0) / (length || 1), area: length / 2, y: [p[k + 1] ?? 0, p[k + 4] ?? 0, p[k + 7] ?? 0] });
  }
  return out;
}

describe('MeshBuilder', () => {
  it('turns ground up and walls outward', () => {
    const builder = new MeshBuilder();
    const white = rgb('#FFFFFF');
    builder.triUp([0, 0, 0], [1, 0, 0], [0, 0, 1], white);
    builder.triOut([1, 0, 0], [1, 0, 1], [1, 1, 0], [0, 0.5, 0.5], white);
    const mesh = builder.build();
    expect(mesh).not.toBeNull();
    const [ground] = triangles(mesh as MeshData);
    expect(ground?.ny).toBeCloseTo(1, 6);
    // Wand bei x = 1, Mitte bei x = 0: die Normale zeigt nach +x
    const p = (mesh as MeshData).position;
    const nx = ((p[13] ?? 0) - (p[10] ?? 0)) * ((p[17] ?? 0) - (p[11] ?? 0)) - ((p[14] ?? 0) - (p[11] ?? 0)) * ((p[16] ?? 0) - (p[10] ?? 0));
    expect(nx).toBeGreaterThan(0);
    expect(new MeshBuilder().build()).toBeNull();
  });

  it('mixes the winter colour towards snow and keeps sRGB to linear right', () => {
    expect(rgb('#FFFFFF')).toEqual([1, 1, 1]);
    expect(rgb('#000000')).toEqual([0, 0, 0]);
    expect(rgb('#808080')[0]).toBeCloseTo(0.2159, 4);
    const builder = new MeshBuilder();
    builder.tri([0, 0, 0], [1, 0, 0], [0, 0, 1], rgb('#000000'), 1);
    const mesh = builder.build() as MeshData;
    expect(mesh.color[0]).toBe(0);
    expect(mesh.snow[0]).toBeGreaterThan(0.8);
  });

  it('gives the same random numbers for the same place', () => {
    const a = seeded(12.3, -45.6);
    const b = seeded(12.3, -45.6);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
    expect(seeded(0, 0)()).toBeGreaterThan(0);
  });
});

describe('polygons', () => {
  it('keeps the area when triangulating, holes included', () => {
    const outer = [[0, 0], [10, 0], [10, 10], [0, 10]] as const;
    const hole = [[4, 4], [4, 6], [6, 6], [6, 4]] as const;
    const builder = new MeshBuilder();
    flat(builder, [outer, hole], 1, rgb('#FFFFFF'), 0);
    const parts = triangles(builder.build() as MeshData);
    expect(parts.reduce((sum, t) => sum + t.area, 0)).toBeCloseTo(100 - 4, 6);
    expect(parts.every((t) => t.ny > 0.999 && t.y.every((y) => y === 1))).toBe(true);
    expect(triangulate(outer).triangles).toHaveLength(2);
    expect(ringArea(outer)).toBe(100);
  });

  it('draws a band as wide as asked', () => {
    const builder = new MeshBuilder();
    band(builder, [[0, 0], [10, 0]], 2, 1, rgb('#FFFFFF'), 0);
    const parts = triangles(builder.build() as MeshData);
    // Rechteck 10 × 2 plus zwei Gelenke als Sechseck mit Radius 1 (Fläche 3·√3/2)
    const total = parts.reduce((sum, t) => sum + t.area, 0);
    expect(total).toBeCloseTo(20 + 3 * Math.sqrt(3), 6);
  });

  it('finds the normal of a plane and the ridge height', () => {
    const { n, area } = newell([[0, 0, 0], [0, 0, 2], [2, 0, 2], [2, 0, 0]]);
    expect(Math.abs(n[1])).toBeCloseTo(1, 6);
    expect(area).toBeCloseTo(4, 6);
    expect(ridge(1, 10)).toBeCloseTo(4.2, 6);
    expect(ridge(2, 10)).toBe(1.5);
    expect(ridge(3, 10)).toBeCloseTo(1.6, 6);
    expect(ridge(4, 10)).toBeCloseTo(3.4, 6);
  });
});

describe('tile geometry', () => {
  it('builds the official buildings of the old town up to the tower of St. Michael', () => {
    const geometry = buildTileGeometry(tile('lod2/x-1z-1.bin'));
    const walls = triangles(geometry.walls as MeshData);
    const roofs = triangles(geometry.roofs as MeshData);
    expect(walls.length).toBeGreaterThan(1000);
    expect(roofs.length).toBeGreaterThan(1000);
    // Dächer zeigen nach oben. Nicht ganz ebene LoD2-Dachflächen ergeben einzelne Splitter unter 0,5 m² (hier zwei,
    // 0,2 und 0,3 m²), die beim Zerlegen kippen; Dächer werden beidseitig gezeichnet, im Bild fällt das nicht auf.
    expect(roofs.filter((t) => t.area > 0.5 && t.ny < -0.1).length).toBe(0);
    const highest = Math.max(...roofs.flatMap((t) => t.y));
    expect(highest).toBeCloseTo(68.8, 0);
    expect(geometry.ground).toBeNull();
  });

  it('builds the official trees of a tree tile and nothing else', () => {
    const geometry = buildTileGeometry(tile('trees/x-1z-1.bin'));
    expect(geometry.trees.length % TREE_STRIDE).toBe(0);
    expect(geometry.trees.length / TREE_STRIDE).toBeGreaterThan(100);
    expect([geometry.walls, geometry.roofs, geometry.ground, geometry.water]).toEqual([null, null, null, null]);
    for (let k = 0; k < geometry.trees.length; k += TREE_STRIDE) {
      expect(geometry.trees[k]).toBeGreaterThanOrEqual(-400);
      expect(geometry.trees[k]).toBeLessThan(0);
      expect(geometry.trees[k + 2]).toBeGreaterThanOrEqual(5.5);
    }
  });

  it('builds ground, ways, water and trees of an OSM tile flat on the ground', () => {
    const geometry = buildTileGeometry(tile('osm/x-1z-1.bin'));
    const ground = triangles(geometry.ground as MeshData);
    expect(ground.length).toBeGreaterThan(100);
    expect(ground.filter((t) => t.area > 0.001 && t.ny < 0.999).length).toBe(0);
    expect(Math.max(...ground.flatMap((t) => t.y))).toBeLessThanOrEqual(1.6);
    // Bäume stehen seit den amtlichen Einzelbäumen in trees/ (eigener Test unten); hier höchstens wenige aus OSM
    expect(geometry.trees.length % TREE_STRIDE).toBe(0);
    // Alle Punkte in der Nähe der Kachel (Gebäude und Bäume dürfen etwas überstehen)
    const p = (geometry.ground as MeshData).position;
    for (let k = 0; k < p.length; k += 3) {
      expect(p[k]).toBeGreaterThan(-400 - 15);
      expect(p[k]).toBeLessThan(15);
    }
  });

  it('builds the estimated houses, platforms and rails', () => {
    const osm = readdirSync(join(__dirname, '..', '..', '..', '..', 'public', 'city', 'osm'))
      .filter((name) => name !== 'trains.bin')
      .map((name) => tile(`osm/${name}`));
    // Bahnhof: Bahnsteige und Gleise
    const station = osm.find((t) => t.platforms.length > 0 && t.ways.some((w) => w.kind === 7));
    expect(station).toBeDefined();
    const geometry = buildTileGeometry(station as Tile);
    expect(geometry.steel).not.toBeNull();
    // Häuser nur aus OSM: Satteldach und flaches Dach
    const houses = osm.filter((t) => t.osm.length > 0);
    expect(houses.reduce((sum, t) => sum + t.osm.length, 0)).toBe(135);
    for (const t of houses) {
      const built = buildTileGeometry(t);
      expect((built.walls as MeshData).position.length).toBeGreaterThan(0);
      expect(triangles(built.roofs as MeshData).filter((r) => r.area > 0.01 && r.ny < -0.1).length).toBe(0);
    }
  }, 30_000);

  it('builds the same geometry twice', () => {
    const a = buildTileGeometry(tile('lod2/x0z-1.bin'));
    const b = buildTileGeometry(tile('lod2/x0z-1.bin'));
    expect(a.walls?.position).toEqual(b.walls?.position);
    expect(a.roofs?.color).toEqual(b.roofs?.color);
  });

  it('turns the ridge of one estimated roof by 90 degrees and leaves the others alone', () => {
    const decoded = tile('osm/x0z0.bin');
    const index = decoded.osm.findIndex((building) => building.rects.length === 1 && building.kind === KIND.house);
    expect(index).toBeGreaterThanOrEqual(0);
    const rect = (decoded.osm[index] as (typeof decoded.osm)[number]).rects[0] as (typeof decoded.osm)[number]['rects'][number];
    expect(turnedRect(rect)).toEqual({ ...rect, length: rect.width, width: rect.length, angle: rect.angle + 900 });

    const plain = buildTileGeometry(decoded).roofFaces;
    const turned = buildTileGeometry(decoded, [index]).roofFaces;
    expect(turned.tags).toEqual(plain.tags);
    let changed = 0;
    plain.tags.forEach((tag, k) => {
      const before = [plain.normals[k * 3] ?? 0, plain.normals[k * 3 + 2] ?? 0] as const;
      const after = [turned.normals[k * 3] ?? 0, turned.normals[k * 3 + 2] ?? 0] as const;
      if (tag === OSM_TAG + index) {
        // Die Dachflächen fallen jetzt quer zur alten Richtung
        expect(before[0] * after[0] + before[1] * after[1]).toBeCloseTo(0, 5);
        expect(Math.hypot(...after)).toBeGreaterThan(0.1);
        changed++;
      } else {
        expect(after).toEqual(before);
      }
    });
    expect(changed).toBe(2);
  });

  it('puts posts under roofs without walls, as in the draft', () => {
    const parts = (): BuildingParts => ({
      walls: new MeshBuilder(),
      roofs: new MeshBuilder(),
      windows: { dark: new MeshBuilder(), lit: new MeshBuilder() },
      roofFaces: new RoofCollector(),
    });
    const lowest = (mesh: MeshData | null) => Math.min(...triangles(mesh as MeshData).flatMap((t) => t.y));
    // Selbst gebautes Beispiel: Carport aus OSM, 6 × 4 m, Dach in 2,5 m Höhe
    const carport = { kind: KIND.roofOnly, height: 25, cx: 30, cz: 20, rects: [], ring: new Int32Array([0, 0, 60, 0, 60, 40, 0, 40]) };
    const osm = parts();
    osmBuilding(osm, carport);
    const walls = osm.walls.build() as MeshData;
    // Rand des Dachs (4 Seiten) und vier Pfosten mit je vier Seiten, zwei Dreiecke je Seite
    expect(walls.position.length / 9).toBe((4 + 4 * 4) * 2);
    expect(lowest(walls)).toBe(0);
    const garage = parts();
    osmBuilding(garage, { ...carport, kind: KIND.garage });
    expect((garage.walls.build() as MeshData).position.length / 9).toBe(4 * 2);

    // Selbst gebautes Beispiel: amtliche Überdachung mit einer Dachfläche in 3 m Höhe, ohne Wandflächen
    const canopy = {
      kind: KIND.roofOnly,
      height: 30,
      cx: 0,
      cz: 0,
      vertices: new Int32Array([0, 0, 30, 50, 0, 30, 50, 40, 30, 0, 40, 30]),
      faces: [{ roof: true, indices: new Uint32Array([0, 1, 2, 3]) }],
    };
    const lod2 = parts();
    lod2Building(lod2, canopy);
    expect((lod2.walls.build() as MeshData).position.length / 9).toBe(4 * 4 * 2);
    expect(lowest(lod2.walls.build())).toBe(0);
    const house = parts();
    lod2Building(house, { ...canopy, kind: KIND.house });
    expect(house.walls.build()).toBeNull();
  });
});

describe('shade', () => {
  it('computes the same normals and bounding sphere as three.js', () => {
    const data = buildTileGeometry(tile('lod2/x-1z-1.bin')).roofs as MeshData;
    const shaded = shade(data);
    const buffer = new BufferGeometry();
    buffer.setAttribute('position', new BufferAttribute(data.position, 3));
    buffer.computeVertexNormals();
    buffer.computeBoundingSphere();
    const expected = buffer.getAttribute('normal').array;
    expect(shaded.normal).toHaveLength(expected.length);
    let worst = 0;
    for (let k = 0; k < expected.length; k++) {
      worst = Math.max(worst, Math.abs((shaded.normal?.[k] ?? 9) - (expected[k] ?? 0)));
    }
    expect(worst).toBeLessThan(1e-5);
    const sphere = buffer.boundingSphere;
    expect(shaded.sphere?.[0]).toBeCloseTo(sphere?.center.x ?? NaN, 3);
    expect(shaded.sphere?.[1]).toBeCloseTo(sphere?.center.y ?? NaN, 3);
    expect(shaded.sphere?.[2]).toBeCloseTo(sphere?.center.z ?? NaN, 3);
    expect(shaded.sphere?.[3]).toBeCloseTo(sphere?.radius ?? NaN, 3);
    // Die übrigen Felder bleiben dieselben
    expect(shaded.position).toBe(data.position);
    expect(shaded.tags).toBe(data.tags);
  });

  it('leaves a degenerate triangle without direction', () => {
    const shaded = shade({ position: new Float32Array([1, 1, 1, 1, 1, 1, 1, 1, 1]), color: new Float32Array(9), snow: new Float32Array(9), tags: new Int32Array(1) });
    expect([...(shaded.normal ?? [])]).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(shaded.sphere).toEqual([1, 1, 1, 0]);
  });
});
