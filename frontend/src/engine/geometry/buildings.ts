import type { Lod2Building, OsmBuilding, Tile } from '../decode';
import { MeshBuilder, NO_TAG, OSM_TAG, pick, rgb, seeded, type Rgb, type Vec3 } from './meshBuilder';
import { metres, signedArea, triangulate, type Point2 } from './polygon';
import { flat } from './ground';
import type { RoofCollector } from './roofFaces';
import { lod2WallWindows, windowRow, type WindowParts } from './windows';
import { heightAt, lowest, type Terrain } from '../terrain';

const WALLS = ['#FBF3E2', '#F6E7C8', '#F4EFE8', '#EFD9B4', '#E9E4DA', '#F2D2B4', '#DDE3E0'].map(rgb);
const TILES = ['#B4533A', '#A4482F', '#C0623F', '#9A4A3A', '#8E5546', '#77656A'].map(rgb);
const LARGE_WALLS = ['#E9E2D3', '#DDE1E6', '#EAD9BE', '#E3E6EA'].map(rgb);
const GREY_ROOFS = ['#B9BCC4', '#A9ABB2', '#C3C4C8'].map(rgb);

/** Gebäudearten (scripts/city/FORMAT.md) */
export const KIND = { house: 1, garage: 2, large: 3, flats: 4, church: 5, station: 6, roofOnly: 7, waterTower: 8 } as const;

export interface BuildingParts {
  walls: MeshBuilder;
  roofs: MeshBuilder;
  windows: WindowParts;
  /** Dachflächen für Solarmodule, nur Gebäude mit Fenstern (Wohnhaus, groß, Wohnblock, Bahnhof) */
  roofFaces: RoofCollector;
  /** Versuch „Gelände“: Jedes Gebäude steht als Ganzes auf seiner Bodenhöhe */
  terrain?: Terrain | null;
}

/** Versuch „Gelände“: So weit reichen Wände unter die Bodenhöhe ihres Gebäudes, damit am Hang keine Lücke klafft */
export const SKIRT = 1.5;

/** Arten mit Fenstern (im Entwurf 'hibw'): Wohnhaus, großer Bau, Wohnblock, Bahnhof */
const WITH_WINDOWS: ReadonlySet<number> = new Set([KIND.house, KIND.large, KIND.flats, KIND.station]);

/** Eigene Zufallsfolge für Fenster, damit Farben der Häuser gleich bleiben */
function windowRandom(cx: number, cz: number): () => number {
  return seeded(cz, cx);
}

/** Waagrechte Richtung aus der Wand p–o heraus, weg vom Punkt centre */
function outwardOf(p: Point2, o: Point2, centre: Point2): Point2 {
  const length = Math.hypot(o[0] - p[0], o[1] - p[1]) || 1;
  const nx = (o[1] - p[1]) / length;
  const nz = -(o[0] - p[0]) / length;
  const side = (p[0] + o[0]) / 2 - centre[0];
  const depth = (p[1] + o[1]) / 2 - centre[1];
  return nx * side + nz * depth < 0 ? [-nx, -nz] : [nx, nz];
}

function wallColor(kind: number, random: () => number): Rgb {
  if (kind === KIND.station) return rgb('#F0C878');
  if (kind === KIND.church) return rgb('#F8EBD0');
  if (kind === KIND.waterTower) return rgb('#F7F7F4');
  return pick(random, kind === KIND.large ? LARGE_WALLS : WALLS);
}

/** Normale eines ebenen Vielecks im Raum (Newell), Länge 1, dazu die Fläche */
export function newell(points: readonly Vec3[]): { n: Vec3; area: number } {
  let x = 0;
  let y = 0;
  let z = 0;
  points.forEach((a, k) => {
    const b = points[(k + 1) % points.length] as Vec3;
    x += (a[1] - b[1]) * (a[2] + b[2]);
    y += (a[2] - b[2]) * (a[0] + b[0]);
    z += (a[0] - b[0]) * (a[1] + b[1]);
  });
  const length = Math.hypot(x, y, z) || 1;
  return { n: [x / length, y / length, z / length], area: length / 2 };
}

/** Ebenes Vieleck im Raum, Vorderseite in Richtung n */
function polygon(builder: MeshBuilder, points: readonly Vec3[], n: Vec3, color: Rgb, snow: number): void {
  const ax = Math.abs(n[0]);
  const ay = Math.abs(n[1]);
  const az = Math.abs(n[2]);
  const [i, j] = ay >= ax && ay >= az ? [0, 2] : ax >= az ? [1, 2] : [0, 1];
  const triangles =
    points.length === 3
      ? [[0, 1, 2]]
      : triangulate(points.map((p): Point2 => [p[i] ?? 0, p[j] ?? 0])).triangles;
  for (const [a, b, c] of triangles) {
    const A = points[a ?? 0] as Vec3;
    const B = points[b ?? 0] as Vec3;
    const C = points[c ?? 0] as Vec3;
    const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
    const v = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    const d =
      ((u[1] ?? 0) * (v[2] ?? 0) - (u[2] ?? 0) * (v[1] ?? 0)) * n[0] +
      ((u[2] ?? 0) * (v[0] ?? 0) - (u[0] ?? 0) * (v[2] ?? 0)) * n[1] +
      ((u[0] ?? 0) * (v[1] ?? 0) - (u[1] ?? 0) * (v[0] ?? 0)) * n[2];
    if (d < 0) {
      builder.tri(A, C, B, color, snow);
    } else {
      builder.tri(A, B, C, color, snow);
    }
  }
}

const POST = rgb('#6B7796');

/** Pfosten unter einem Dach ohne Wände (Carport, Überdachung): vier Seiten vom Boden bis height, wie im Entwurf */
function post(walls: MeshBuilder, x: number, z: number, half: number, height: number, skirt = 0): void {
  const centre: Vec3 = [x, height / 2, z];
  const corners = [
    [-half, -half],
    [half, -half],
    [half, half],
    [-half, half],
  ] as const;
  corners.forEach(([dx, dz], k) => {
    const [ex, ez] = corners[(k + 1) % corners.length] as readonly [number, number];
    walls.quadOut([x + dx, 0 - skirt, z + dz], [x + ex, 0 - skirt, z + ez], [x + ex, height, z + ez], [x + dx, height, z + dz], centre, POST);
  });
}

/**
 * Wand, die am Boden steht, unten um skirt verlängert: Ihre untersten Ecken rücken tiefer, die Fläche bleibt eben.
 * Wände, die erst weiter oben beginnen (Gauben, Aufbauten), bleiben, wie sie sind.
 */
function withSkirt(points: readonly Vec3[], lowestOfBuilding: number, skirt: number): readonly Vec3[] {
  const low = Math.min(...points.map((p) => p[1]));
  if (low > lowestOfBuilding + 3) {
    return points;
  }
  return points.map((p): Vec3 => (p[1] <= low + 0.5 ? [p[0], p[1] - skirt, p[2]] : p));
}

/** Amtliches Modell: Wände und Dachflächen, wie sie vermessen sind */
export function lod2Building(parts: BuildingParts, building: Lod2Building, skirt = 0): void {
  const cx = building.cx / 10;
  const cz = building.cz / 10;
  const random = seeded(cx, cz);
  const wall = wallColor(building.kind, random);
  const tile = building.kind === KIND.station || building.kind === KIND.church ? rgb('#A4482F') : pick(random, TILES);
  const grey = pick(random, GREY_ROOFS);
  const windows = WITH_WINDOWS.has(building.kind) ? windowRandom(cx, cz) : null;
  const v = building.vertices;
  const corner = (index: number): Vec3 => [cx + (v[index * 3] ?? 0) / 10, (v[index * 3 + 2] ?? 0) / 10, cz + (v[index * 3 + 1] ?? 0) / 10];
  let lowestCorner = 0;
  if (skirt > 0) {
    lowestCorner = Infinity;
    for (let k = 2; k < v.length; k += 3) {
      lowestCorner = Math.min(lowestCorner, (v[k] ?? 0) / 10);
    }
  }

  for (const face of building.faces) {
    const points = [...face.indices].map(corner);
    if (points.length < 3) {
      continue;
    }
    const plane = newell(points);
    let { n } = plane;
    if (!face.roof) {
      if (building.kind !== KIND.roofOnly) {
        polygon(parts.walls, skirt > 0 ? withSkirt(points, lowestCorner, skirt) : points, n, wall, 0);
      }
      if (windows !== null) {
        lod2WallWindows(parts.windows, points, n, plane.area, windows);
      }
      continue;
    }
    if (n[1] < 0) {
      n = [-n[0], -n[1], -n[2]];
    }
    const top = Math.max(...points.map((p) => p[1]));
    const color =
      building.kind === KIND.roofOnly
        ? rgb('#8E9ABB')
        : building.kind === KIND.waterTower
          ? rgb('#5FA08E')
          : building.kind === KIND.church && top > 42
            ? rgb('#4A5568')
            : n[1] > 0.985
              ? grey
              : tile;
    polygon(parts.roofs, points, n, color, 0.94);
    parts.roofFaces.add(points, n);
    if (building.kind === KIND.roofOnly) {
      // Wie im Entwurf: an bis zu sechs Ecken je Dachfläche ein Pfosten, etwas zur Mitte gerückt
      const mx = points.reduce((sum, p) => sum + p[0], 0) / points.length;
      const mz = points.reduce((sum, p) => sum + p[2], 0) / points.length;
      for (const p of points.slice(0, 6)) {
        post(parts.walls, p[0] + (mx - p[0]) * 0.06, p[2] + (mz - p[2]) * 0.06, 0.11, p[1], skirt);
      }
    }
  }
}

/** Firsthöhe des geschätzten Satteldachs nach Art und Breite, wie first() im Entwurf */
export function ridge(kind: number, width: number): number {
  if (kind === KIND.garage) return Math.min(1.5, width * 0.22);
  if (kind === KIND.large) return Math.min(3, width * 0.16);
  if (kind === KIND.flats) return Math.min(5, width * 0.34);
  return Math.min(6.5, width * 0.42);
}

/** Rechteck mit Satteldach (Haus nur aus OpenStreetMap), wie haus() im Entwurf, ohne Module */
function gabled(
  parts: BuildingParts,
  rect: OsmBuilding['rects'][number],
  height: number,
  kind: number,
  wall: Rgb,
  tile: Rgb,
  windows: (() => number) | null,
  skirt = 0,
): void {
  const cx = rect.mx / 10;
  const cz = rect.mz / 10;
  const length = rect.length / 10;
  const width = rect.width / 10;
  const angle = (rect.angle / 10) * (Math.PI / 180);
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const at = (u: number, v: number, y: number): Vec3 => [cx + u * c - v * s, y, cz + u * s + v * c];
  const W = length / 2;
  const T = width / 2;
  const top = ridge(kind, width);
  const centre: Vec3 = [cx, height * 0.5, cz];
  // 0 − skirt: ohne Verlängerung bleibt es +0
  const foot = 0 - skirt;
  const corners = [at(-W, -T, foot), at(W, -T, foot), at(W, T, foot), at(-W, T, foot)];
  corners.forEach((p, k) => {
    const o = corners[(k + 1) % 4] as Vec3;
    parts.walls.quadOut(p, o, [o[0], height, o[2]], [p[0], height, p[2]], centre, wall);
    if (windows !== null) {
      windowRow(parts.windows, [p[0], p[2]], [o[0], o[2]], outwardOf([p[0], p[2]], [o[0], o[2]], [cx, cz]), 0, height, windows);
    }
  });
  for (const u of [-W, W]) {
    parts.walls.triOut(at(u, -T, height), at(u, T, height), at(u, 0, height + top), centre, wall);
  }
  const overhang = windows === null ? 0.25 : 0.6;
  const eave = height - (top * overhang) / T;
  for (const v of [-1, 1]) {
    const plane = [
      at(-W - overhang, v * (T + overhang), eave),
      at(W + overhang, v * (T + overhang), eave),
      at(W + overhang, 0, height + top),
      at(-W - overhang, 0, height + top),
    ] as const;
    parts.roofs.quadOut(...plane, [cx, height + top - 50, cz], tile, 0.93);
    parts.roofFaces.add(plane, newell(plane).n);
  }
}

/** Prisma aus einem Umriss mit flachem Deckel */
function prism(
  parts: BuildingParts,
  ring: readonly Point2[],
  base: number,
  height: number,
  wall: Rgb,
  lid: Rgb,
  windows: (() => number) | null = null,
  skirt = 0,
): void {
  const points = signedArea(ring) < 0 ? [...ring].reverse() : [...ring];
  const cx = points.reduce((sum, p) => sum + p[0], 0) / points.length;
  const cz = points.reduce((sum, p) => sum + p[1], 0) / points.length;
  const centre: Vec3 = [cx, base + height / 2, cz];
  points.forEach((p, k) => {
    const o = points[(k + 1) % points.length] as Point2;
    parts.walls.quadOut([p[0], base - skirt, p[1]], [o[0], base - skirt, o[1]], [o[0], base + height, o[1]], [p[0], base + height, p[1]], centre, wall);
    if (windows !== null) {
      windowRow(parts.windows, p, o, outwardOf(p, o, [cx, cz]), base, height, windows);
    }
  });
  flat(parts.roofs, [points], base + height, lid, 0.95);
  parts.roofFaces.add(
    points.map((p): Vec3 => [p[0], base + height, p[1]]),
    [0, 1, 0],
  );
}

/** First um 90 Grad gedreht: Länge und Breite getauscht (wie „Dach drehen“ im Entwurf) */
export function turnedRect(rect: OsmBuilding['rects'][number]): OsmBuilding['rects'][number] {
  return { ...rect, length: rect.width, width: rect.length, angle: rect.angle + 900 };
}

/**
 * Haus ohne amtliches Modell: Rechtecke mit geschätztem Dach oder Umriss mit flachem Dach. turned dreht den First
 * (Einstellung von „Mein Haus“, nur im localStorage).
 */
export function osmBuilding(parts: BuildingParts, building: OsmBuilding, turned = false, skirt = 0): void {
  const cx = building.cx / 10;
  const cz = building.cz / 10;
  const height = building.height / 10;
  const random = seeded(cx, cz);
  const wall = wallColor(building.kind, random);
  const tile = building.kind === KIND.station ? rgb('#A4482F') : pick(random, TILES);
  // Wie im Entwurf: alles außer Garagen bekommt Fenster
  const windows = building.kind === KIND.garage ? null : windowRandom(cx, cz);
  if (building.rects.length > 0) {
    for (const rect of building.rects) {
      gabled(parts, turned ? turnedRect(rect) : rect, height, building.kind, wall, tile, windows, skirt);
    }
    return;
  }
  const ring = metres(building.ring);
  if (ring.length < 3) {
    return;
  }
  if (building.kind === KIND.roofOnly) {
    prism(parts, ring, height, 0.45, rgb('#7C89AC'), rgb('#8E9ABB'));
    // Wie im Entwurf: etwa sechs Pfosten an den Ecken, etwas zur Mitte gerückt
    const step = Math.max(1, Math.round(ring.length / 6));
    ring.forEach(([x, z], k) => {
      if (k % step === 0) {
        post(parts.walls, x + (cx - x) * 0.12, z + (cz - z) * 0.12, 0.2, height, skirt);
      }
    });
    return;
  }
  prism(parts, ring, 0, height, wall, pick(random, GREY_ROOFS), windows, skirt);
}

/** Ecken eines Hauses aus OpenStreetMap in Metern: seine Rechtecke oder sein Umriss */
export function osmCorners(building: OsmBuilding): Point2[] {
  if (building.rects.length === 0) {
    return metres(building.ring);
  }
  return building.rects.flatMap((rect): Point2[] => {
    const angle = (rect.angle / 10) * (Math.PI / 180);
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([u, v]): Point2 => {
      const du = ((u ?? 0) * rect.length) / 20;
      const dv = ((v ?? 0) * rect.width) / 20;
      return [rect.mx / 10 + du * c - dv * s, rect.mz / 10 + du * s + dv * c];
    });
  });
}

/** Versuch „Gelände“: Die folgenden Dreiecke, Fenster und Dachflächen stehen um lift Meter höher */
function liftParts(parts: BuildingParts, lift: number): void {
  parts.walls.lift = lift;
  parts.roofs.lift = lift;
  parts.windows.dark.lift = lift;
  parts.windows.lit.lift = lift;
  parts.roofFaces.lift = lift;
}

/** Folgende Dreiecke von Wänden und Dächern gehören zu diesem Gebäude */
function tagParts(parts: BuildingParts, tag: number, kind: number | null = null): void {
  parts.walls.tag = tag;
  parts.roofs.tag = tag;
  parts.roofFaces.tag = kind !== null && WITH_WINDOWS.has(kind) ? tag : NO_TAG;
}

/**
 * Alle Gebäude und Bahnsteige einer Kachel. Mit parts.terrain (Versuch „Gelände“) steht jedes als Ganzes auf seiner
 * Bodenhöhe, nie verbogen: amtliche Modelle auf der eigenen (aus lod2-terrain.dat), Häuser aus OpenStreetMap und
 * Bahnsteige am tiefsten Punkt des Bodens unter ihren Ecken. Wände reichen SKIRT tiefer.
 */
export function buildBuildings(tile: Tile, parts: BuildingParts, turned: ReadonlySet<number> = new Set()): void {
  const terrain = parts.terrain ?? null;
  const skirt = terrain === null ? 0 : SKIRT;
  const bases = terrain?.bases.get(`${tile.i},${tile.j}`);
  tile.lod2.forEach((building, index) => {
    tagParts(parts, index, building.kind);
    if (terrain !== null) {
      liftParts(parts, bases?.[index] ?? heightAt(terrain, building.cx / 10, building.cz / 10));
    }
    lod2Building(parts, building, skirt);
  });
  tile.osm.forEach((building, index) => {
    tagParts(parts, OSM_TAG + index, building.kind);
    if (terrain !== null) {
      const corners = osmCorners(building);
      liftParts(parts, lowest(terrain, corners.length > 0 ? corners : [[building.cx / 10, building.cz / 10]]));
    }
    osmBuilding(parts, building, turned.has(index), skirt);
  });
  tagParts(parts, NO_TAG);
  for (const platform of tile.platforms) {
    const ring = metres(platform);
    if (ring.length >= 3) {
      if (terrain !== null) {
        liftParts(parts, lowest(terrain, ring));
      }
      prism(parts, ring, 0, 2.1, rgb('#CFCBC2'), rgb('#E8E5DD'), null, skirt);
    }
  }
  liftParts(parts, 0);
}
