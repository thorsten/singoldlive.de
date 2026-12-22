import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodeTile } from './decode';
import { toLonLat } from './geo';
import { MeshBuilder, OSM_TAG, type MeshData, type Vec3 } from './geometry/meshBuilder';
import { buildTileGeometry } from './geometry/tileGeometry';
import {
  assignPlants,
  buildingId,
  distanceToRoof,
  facesByBuilding,
  homeRoofState,
  MAX_DISTANCE,
  mayOverflow,
  moduleCount,
  modulesOnFace,
  OVERFLOW_AREA,
  OVERFLOW_MODULES,
  ownModules,
  OWN_MODULES,
  placeModules,
  roofPlants,
  roofTurnable,
  solarLayout,
  sunnyFaces,
  sunScore,
  type PlantsCollection,
} from './solar';

/** Satteldach-Hälfte nach Süden (+z): 10 m breit, 6 m tief, 30° geneigt */
function southRoof(width = 10, depth = 6): { points: Vec3[]; n: Vec3 } {
  const rise = depth * Math.sin(Math.PI / 6);
  const run = depth * Math.cos(Math.PI / 6);
  const points: Vec3[] = [
    [0, 6, run],
    [width, 6, run],
    [width, 6 + rise, 0],
    [0, 6 + rise, 0],
  ];
  return { points, n: [0, Math.cos(Math.PI / 6), Math.sin(Math.PI / 6)] };
}

function tile(path: string) {
  const bytes = readFileSync(join(__dirname, '..', '..', '..', 'public', 'city', path));
  return decodeTile(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
}

describe('roofPlants', () => {
  it('keeps only roof plants with a point and power, in city metres', () => {
    // Selbst gebautes Beispiel in der Form von /api/plants (GeoJSON wie bei Singoldstrom)
    const { lon, lat } = toLonLat(100, -50);
    const collection: PlantsCollection = {
      features: [
        { id: 'b', geometry: { type: 'Point', coordinates: [lon, lat] }, properties: { kind: 'pv-roof', kw: 9.9 } },
        { id: 'a', geometry: { type: 'Point', coordinates: [lon, lat] }, properties: { kind: 'hydro', kw: 160 } },
        { id: 'c', geometry: { type: 'Point', coordinates: [lon, lat] }, properties: { kind: 'pv-roof', kw: null } },
        { id: 'd', geometry: null, properties: { kind: 'pv-roof', kw: 5 } },
        { id: 'e', geometry: { type: 'Point', coordinates: ['x', lat] }, properties: { kind: 'pv-roof', kw: 5 } },
        { geometry: { type: 'Point', coordinates: [lon, lat] }, properties: { kind: 'pv-roof', kw: 2 } },
      ],
    };
    const plants = roofPlants(collection);
    expect(plants.map((p) => p.id)).toEqual([`${lon},${lat}`, 'b']);
    expect(plants[1]).toMatchObject({ name: null, commissioned: null });
    expect(plants[1]?.x).toBeCloseTo(100, 6);
    expect(plants[1]?.z).toBeCloseTo(-50, 6);
    expect(roofPlants(null)).toEqual([]);
  });

  it('draws one module per 400 W, at least four', () => {
    expect(moduleCount(9.9)).toBe(25);
    expect(moduleCount(0.5)).toBe(4);
  });
});

describe('placing modules', () => {
  it('fills a south roof in rows, above the roof and facing up', () => {
    const builder = new MeshBuilder();
    const roof = southRoof();
    // 10 m / 1,13 m → 8 Spalten, 6 m / 1,76 m → 3 Reihen; der Rand von 0,4 m lässt weniger zu
    const placed = modulesOnFace(builder, roof, 100);
    expect(placed).toBeGreaterThan(6);
    expect(placed).toBeLessThan(24);
    const mesh = builder.build() as MeshData;
    expect(mesh.position.length / 18).toBe(placed);
    const p = mesh.position;
    const u = [(p[3] ?? 0) - (p[0] ?? 0), (p[4] ?? 0) - (p[1] ?? 0), (p[5] ?? 0) - (p[2] ?? 0)];
    const v = [(p[6] ?? 0) - (p[0] ?? 0), (p[7] ?? 0) - (p[1] ?? 0), (p[8] ?? 0) - (p[2] ?? 0)];
    expect((u[2] ?? 0) * (v[0] ?? 0) - (u[0] ?? 0) * (v[2] ?? 0)).toBeGreaterThan(0);
    expect(modulesOnFace(new MeshBuilder(), roof, 3)).toBe(3);
  });

  it('prefers sunny faces and skips north faces and small roofs', () => {
    const south = southRoof();
    const north = { points: south.points.map(([x, y, z]): Vec3 => [x, y, -z]), n: [0, south.n[1], -south.n[2]] as Vec3 };
    expect(sunScore(south, 60)).toBeGreaterThan(0.5);
    expect(sunScore(north, 60)).toBeNull();
    expect(sunScore(south, 10)).toBeNull();
    expect(sunScore({ points: [], n: [0, 1, 0] }, 100)).toBe(0.2);
    expect(sunScore({ points: [], n: [0, 1, 0] }, 20)).toBeNull();
    // 100 Module passen nicht: so viele wie Platz ist, nur auf der Südseite
    const builder = new MeshBuilder();
    const placed = placeModules(builder, [north, south], 40);
    expect(placed).toBeGreaterThan(0);
    expect(placed).toBeLessThan(100);
    const p = (builder.build() as MeshData).position;
    for (let k = 2; k < p.length; k += 3) {
      expect(p[k]).toBeGreaterThan(0);
    }
    expect(placeModules(new MeshBuilder(), [north], 10)).toBe(0);
  });
});

describe('assigning plants', () => {
  const roof = southRoof();
  const buildings = new Map([[7, [roof]]]);

  it('measures the distance to the roof from above', () => {
    expect(distanceToRoof([roof], 5, 2)).toBe(0);
    expect(distanceToRoof([roof], 5, -10)).toBeCloseTo(10, 6);
    expect(distanceToRoof([roof], 13, 2)).toBeCloseTo(3, 6);
  });

  it('takes the nearest building of all tiles up to 45 m and leaves the rest out', () => {
    const other = new Map([[OSM_TAG + 1, [{ points: roof.points.map(([x, y, z]): Vec3 => [x + 30, y, z]), n: roof.n }]]]);
    const plants = [
      { id: 'near', x: 37, z: 2, kw: 5 },
      { id: 'here', x: 5, z: 2, kw: 5 },
      { id: 'far', x: 5, z: 2 + MAX_DISTANCE + 10, kw: 5 },
      { id: 'away', x: 5000, z: 0, kw: 5 },
    ];
    const assigned = assignPlants(plants, [
      { key: 'a', buildings },
      { key: 'b', buildings: other },
    ]);
    expect(assigned.map((a) => [a.plant.id, a.key, a.tag])).toEqual([
      ['near', 'b', OSM_TAG + 1],
      ['here', 'a', 7],
    ]);
    const tiles = [
      { key: 'a', buildings },
      { key: 'b', buildings: other },
    ];
    const layout = solarLayout(assigned, tiles);
    expect(layout.mesh?.position.length).toBeGreaterThan(0);
    expect([...layout.buildings.keys()]).toEqual([buildingId('b', OSM_TAG + 1), buildingId('a', 7)]);
    expect(layout.buildings.get(buildingId('a', 7))?.map((plant) => plant.id)).toEqual(['here']);
    expect(solarLayout([], tiles)).toEqual({ mesh: null, buildings: new Map() });
    // Kachel inzwischen entladen: nichts zu legen
    expect(solarLayout(assigned, [])).toEqual({ mesh: null, buildings: new Map() });
  });

  it('puts several plants on one building together instead of on top of each other', () => {
    const large = new Map([[7, [southRoof(20, 8)]]]);
    // Wie in /api/plants: zwei Anlagen mit derselben Koordinate (echt: Kern Liebers, Demharter)
    const both = assignPlants(
      [
        { id: 'one', x: 5, z: 2, kw: 2 },
        { id: 'two', x: 5, z: 2, kw: 2 },
      ],
      [{ key: 'a', buildings: large }],
    );
    const layout = solarLayout(both, [{ key: 'a', buildings: large }]);
    expect(layout.buildings.get(buildingId('a', 7))?.map((plant) => plant.id)).toEqual(['one', 'two']);
    const together = layout.mesh as MeshData;
    // 4 kW zusammen: 10 Module nebeneinander statt zweimal 5 übereinander
    expect(together.position.length / 18).toBe(10);
    const corners = new Set<string>();
    for (let k = 0; k < together.position.length; k += 18) {
      corners.add(`${together.position[k]?.toFixed(2)},${together.position[k + 2]?.toFixed(2)}`);
    }
    expect(corners.size).toBe(10);
  });

  it('moves what does not fit of a large plant to the nearest large roofs without a plant', () => {
    // Selbst gebautes Beispiel: kleines Haus mit der Koordinate, daneben zwei Hallen, ein Haus und eine Halle mit eigener Anlage
    const shifted = (width: number, depth: number, dx: number) => {
      const face = southRoof(width, depth);
      return { points: face.points.map(([x, y, z]): Vec3 => [x + dx, y, z]), n: face.n };
    };
    const tiles = [
      {
        key: 'a',
        buildings: new Map([
          [1, [southRoof(10, 6)]],
          [2, [shifted(30, 12, 15)]],
          [3, [shifted(10, 6, -15)]],
          [4, [shifted(30, 12, -50)]],
        ]),
      },
      { key: 'b', buildings: new Map([[1, [shifted(30, 12, 50)]]]) },
      { key: 'c', buildings: new Map([[1, [shifted(30, 12, 200)]]]) },
    ];
    const modules = (layout: { mesh: MeshData | null }) => (layout.mesh?.position.length ?? 0) / 18;
    const owner = { id: 'own', x: -40, z: 2, kw: 4 };
    const large = { id: 'large', x: 5, z: 2, kw: 400 };
    const assigned = assignPlants([large, owner], tiles);
    // Ohne Adressen (noch nicht geladen) bleibt jede Anlage auf ihrem Gebäude
    expect([...solarLayout(assigned, tiles).buildings.keys()]).toEqual([buildingId('a', 1), buildingId('a', 4)]);
    const layout = solarLayout(assigned, tiles, new Map([[buildingId('a', 1), ['Werkstraße 1']], [buildingId('b', 1), ['Werkstraße 1', 'Werkstraße 3']]]));
    // Halle a|2 (10 m), dann Halle b|1 (34 m); nicht das Haus a|3 (zu klein), nicht a|4 (eigene Anlage), nicht c|1 (zu weit)
    expect([...layout.buildings.keys()]).toEqual([buildingId('a', 1), buildingId('a', 4), buildingId('a', 2), buildingId('b', 1)]);
    expect(layout.buildings.get(buildingId('b', 1))).toEqual([large]);
    expect(layout.buildings.get(buildingId('a', 4))).toEqual([owner]);
    const alone = solarLayout(assignPlants([large], tiles), tiles);
    // Trägt die Halle a|2 eine fremde Adresse, bekommt sie nichts; die Halle b|1 mit derselben Adresse schon
    const foreign = solarLayout(assigned, tiles, new Map([[buildingId('a', 1), ['Werkstraße 1']], [buildingId('a', 2), ['Gartenweg 4']], [buildingId('b', 1), ['Werkstraße 1']]]));
    expect([...foreign.buildings.keys()]).toEqual([buildingId('a', 1), buildingId('a', 4), buildingId('b', 1)]);
    expect(mayOverflow([large])).toBe(true);
    expect(mayOverflow([owner])).toBe(false);
    expect(modules(layout)).toBeGreaterThan(modules(alone) + 2 * OVERFLOW_MODULES);
    expect(modules(layout)).toBeLessThanOrEqual(1000 + 10);

    // Kleiner Rest (unter OVERFLOW_MODULES) bleibt weg: Die Anlage gehört dann zu ihrem Haus allein
    const small = { id: 'small', x: 5, z: 2, kw: 20 };
    const kept = solarLayout(assignPlants([small], tiles), tiles, new Map());
    expect(50 - modules(kept)).toBeLessThan(OVERFLOW_MODULES);
    expect([...kept.buildings.keys()]).toEqual([buildingId('a', 1)]);
    expect(OVERFLOW_AREA).toBe(100);
  });

  it('lays the real large roof plants across the halls of their site', () => {
    // Echte, gekürzte Antwort von /api/plants (tests/Fixtures/sources) auf den echten Kacheln
    const collection = JSON.parse(readFileSync(join(__dirname, '..', '..', '..', 'tests', 'Fixtures', 'sources', 'real-singoldstrom-plants.json'), 'utf8')) as PlantsCollection;
    const tiles = readdirSync(join(__dirname, '..', '..', '..', 'public', 'city', 'lod2')).map((name) => ({
      key: name,
      buildings: facesByBuilding(buildTileGeometry(tile(`lod2/${name}`)).roofFaces),
    }));
    const plants = roofPlants(collection);
    expect(plants.find((plant) => plant.kw === 744.4)).toMatchObject({ name: 'Ritter GmbH', commissioned: '2024-06' });
    const addresses = new Map<string, string[]>();
    for (const file of ['addresses-lod2.json', 'addresses-osm.json']) {
      const { streets, entries } = JSON.parse(readFileSync(join(__dirname, '..', '..', '..', 'public', 'city', file), 'utf8')) as {
        streets: string[];
        entries: [number, string, number, number, string, number, number, number][];
      };
      for (const [street, number, , , set, i, j, index] of entries) {
        if (set === 'lod2') {
          const id = buildingId(`x${i}z${j}.bin`, index);
          addresses.set(id, [...(addresses.get(id) ?? []), `${streets[street]} ${number}`]);
        }
      }
    }
    const modules = (layout: { mesh: MeshData | null }) => (layout.mesh?.position.length ?? 0) / 18;
    const assigned = assignPlants(plants, tiles);
    const layout = solarLayout(assigned, tiles, addresses);
    const count = (name: string) => [...layout.buildings.values()].filter((list) => list.some((plant) => plant.name?.startsWith(name))).length;
    // Demharter (Mühlangerweg 2): vier Nachbardächer ohne Adresse, nicht Weberstraße 8 und 15
    expect({ demharter: count('Demharter'), kern: count('Kern Liebers'), ritter: count('Ritter') }).toEqual({ demharter: 5, kern: 2, ritter: 1 });
    // Module in der Stichprobe: 2 430 ohne Nachbardächer, 2 818 mit (gewünscht 3 581)
    expect([modules(solarLayout(assigned, tiles)), modules(layout)]).toEqual([2430, 2818]);
  }, 30_000);

  it('places a plant on a real house of the old town', () => {
    const geometry = buildTileGeometry(tile('lod2/x-1z-1.bin'));
    const faces = facesByBuilding(geometry.roofFaces);
    expect(faces.size).toBeGreaterThan(100);
    // Mitte der ersten Dachfläche eines Gebäudes mit Satteldach
    const [tag, roofs] = [...faces].find(([, list]) => list.some((f) => f.n[1] < 0.98 && f.n[2] > 0.3)) ?? [];
    expect(tag).toBeDefined();
    const face = (roofs ?? [])[0] as { points: Vec3[] };
    const x = face.points.reduce((s, p) => s + p[0], 0) / face.points.length;
    const z = face.points.reduce((s, p) => s + p[2], 0) / face.points.length;
    const [assigned] = assignPlants([{ id: 'p', x, z, kw: 8 }], [{ key: 'x-1z-1', buildings: faces }]);
    expect(assigned?.tag).toBe(tag);
    expect(assigned?.distance).toBe(0);
    const builder = new MeshBuilder();
    expect(placeModules(builder, roofs ?? [], 8)).toBeGreaterThan(0);
  });
});

describe('own modules on my house', () => {
  // Süddach (beste Seite), Ostdach (zweitbeste) und Norddach (taugt nicht)
  const south = southRoof(12, 7);
  const east = { points: [[20, 6, 0], [20, 6, 12], [14, 9.5, 12], [14, 9.5, 0]] as Vec3[], n: [0.5, Math.cos(Math.PI / 6), 0] as Vec3 };
  const north = { points: south.points.map(([x, y, z]): Vec3 => [x, y, -z]), n: [0, Math.cos(Math.PI / 6), -Math.sin(Math.PI / 6)] as Vec3 };
  const count = (sides: 0 | 1 | 2 | 3) => {
    const builder = new MeshBuilder();
    const placed = ownModules(builder, [north, east, south], sides);
    return { placed, quads: (builder.build()?.position.length ?? 0) / 18 };
  };

  it('ranks the sunny sides and leaves the north side out', () => {
    expect(sunnyFaces([north, east, south])).toEqual([south, east]);
  });

  it('puts modules on the sunny side, the other side, both or none', () => {
    expect(count(0)).toEqual({ placed: 0, quads: 0 });
    const sunny = count(1);
    const other = count(2);
    expect(sunny.placed).toBeGreaterThan(0);
    expect(sunny.placed).toBeLessThanOrEqual(OWN_MODULES);
    expect(sunny.quads).toBe(sunny.placed);
    expect(other.placed).toBeGreaterThan(0);
    expect(count(3).placed).toBe(sunny.placed + other.placed);
  });

  it('draws the sunny side to the south', () => {
    const builder = new MeshBuilder();
    ownModules(builder, [north, east, south], 1);
    const position = (builder.build() as MeshData).position;
    for (let k = 0; k < position.length; k += 3) {
      expect(position[k + 2] as number).toBeGreaterThan(0);
      expect(position[k] as number).toBeLessThan(13);
    }
  });

  it('lets only estimated gabled roofs be turned', () => {
    const flat = { points: south.points.map(([x, , z]): Vec3 => [x, 6, z]), n: [0, 1, 0] as Vec3 };
    expect(roofTurnable('osm', [south, north])).toBe(true);
    expect(roofTurnable('lod2', [south, north])).toBe(false);
    expect(roofTurnable('osm', [flat])).toBe(false);
    expect(roofTurnable('osm', [])).toBe(false);
  });

  it('sums up what can be set on the roofs of my address', () => {
    expect(homeRoofState([])).toBeNull();
    expect(homeRoofState([{ set: 'lod2', faces: undefined, registered: false }])).toBeNull();
    expect(homeRoofState([{ set: 'lod2', faces: [north, east, south], registered: false }])).toEqual({ sides: 2, registered: false, turnable: false });
    expect(
      homeRoofState([
        { set: 'lod2', faces: [north], registered: true },
        { set: 'osm', faces: [south], registered: false },
        { set: 'osm', faces: undefined, registered: false },
      ]),
    ).toEqual({ sides: 1, registered: true, turnable: true });
  });
});
