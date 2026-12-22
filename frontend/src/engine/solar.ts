/**
 * Solarmodule nach docs/PLAN.md 5.3, rein und ohne WebGL. Auf Dächern erscheinen nur Dachanlagen aus /api/plants
 * (nie private): am nächsten Gebäude bis 45 m, sonst nicht. Wie viele Module, folgt der Leistung; wo genau sie liegen, ist
 * gezeichnet (wie solarAuf() im Entwurf). Alle Module leuchten gleich stark (glow aus /api/live).
 */
import { MeshBuilder, rgb, type MeshData, type Vec3 } from './geometry/meshBuilder';
import type { RoofFaces } from './geometry/roofFaces';
import { toCity } from './geo';

export interface RoofPlant {
  id: string;
  x: number;
  z: number;
  kw: number;
  /** Name aus dem Register, wie ihn /api/plants liefert; null, wenn er fehlt */
  name?: string | null;
  /** Inbetriebnahme als „JJJJ-MM“; null, wenn sie fehlt */
  commissioned?: string | null;
}

/** Was aus /api/plants gebraucht wird: GeoJSON wie bei Singoldstrom */
export interface PlantsCollection {
  features?: {
    id?: string | number;
    geometry?: { type?: string; coordinates?: unknown } | null;
    properties?: { kind?: string; kw?: number | null; name?: string | null; commissioned?: string | null } | null;
  }[];
}

/** Bis zu diesem Abstand gehört eine Anlage zum nächsten Gebäude (Plan 5.3) */
export const MAX_DISTANCE = 45;
/** Leistung eines gezeichneten Moduls in kW (1,13 × 1,76 m, etwa 400 W) */
export const MODULE_KW = 0.4;
const MODULE = { width: 1.13, height: 1.76, margin: 0.4 } as const;
const PANEL = rgb('#2B55BE');

/** Nur Dachanlagen mit Lage und Leistung */
export function roofPlants(collection: PlantsCollection | null | undefined): RoofPlant[] {
  const plants: RoofPlant[] = [];
  for (const feature of collection?.features ?? []) {
    const coordinates = feature.geometry?.type === 'Point' ? feature.geometry.coordinates : null;
    const kw = feature.properties?.kw ?? null;
    if (feature.properties?.kind !== 'pv-roof' || !Array.isArray(coordinates) || kw === null || !(kw > 0)) {
      continue;
    }
    const [lon, lat] = coordinates as unknown[];
    if (typeof lon !== 'number' || typeof lat !== 'number') {
      continue;
    }
    const { name, commissioned } = feature.properties;
    plants.push({
      id: String(feature.id ?? `${lon},${lat}`),
      ...toCity(lon, lat),
      kw,
      name: typeof name === 'string' && name !== '' ? name : null,
      commissioned: typeof commissioned === 'string' && /^\d{4}-\d{2}$/.test(commissioned) ? commissioned : null,
    });
  }
  return plants.sort((a, b) => a.id.localeCompare(b.id));
}

export function moduleCount(kw: number): number {
  return Math.max(4, Math.round(kw / MODULE_KW));
}

export interface Face {
  points: Vec3[];
  n: Vec3;
}

/** Flächen eines Gebäudes aus den Feldern einer Kachel */
export function facesByBuilding(roofs: RoofFaces): Map<number, Face[]> {
  const result = new Map<number, Face[]>();
  for (let k = 0; k < roofs.tags.length; k++) {
    const points: Vec3[] = [];
    for (let p = roofs.offsets[k] ?? 0; p < (roofs.offsets[k + 1] ?? 0); p++) {
      points.push([roofs.points[p * 3] ?? 0, roofs.points[p * 3 + 1] ?? 0, roofs.points[p * 3 + 2] ?? 0]);
    }
    const n: Vec3 = [roofs.normals[k * 3] ?? 0, roofs.normals[k * 3 + 1] ?? 1, roofs.normals[k * 3 + 2] ?? 0];
    const tag = roofs.tags[k] ?? -1;
    const list = result.get(tag) ?? [];
    list.push({ points, n });
    result.set(tag, list);
  }
  return result;
}

function inside(polygon: readonly (readonly [number, number])[], x: number, y: number): boolean {
  let result = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i] as readonly [number, number];
    const [xj, yj] = polygon[j] as readonly [number, number];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      result = !result;
    }
  }
  return result;
}

/** Abstand eines Punkts zur Grundfläche eines Gebäudes (Dachflächen von oben), 0 innen */
export function distanceToRoof(faces: readonly Face[], x: number, z: number): number {
  let best = Infinity;
  for (const face of faces) {
    const outline = face.points.map((p) => [p[0], p[2]] as const);
    if (inside(outline, x, z)) {
      return 0;
    }
    outline.forEach((a, k) => {
      const b = outline[(k + 1) % outline.length] as readonly [number, number];
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
      best = Math.min(best, Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z));
    });
  }
  return best;
}

export interface Assignment<K> {
  plant: RoofPlant;
  key: K;
  tag: number;
  distance: number;
}

/**
 * Jede Anlage zum nächsten Gebäude aller geladenen Kacheln, höchstens MAX_DISTANCE entfernt. Gebäude über einer
 * Kachelgrenze gehören zur Kachel ihres Ankerpunkts; deshalb wird über alle Kacheln gesucht.
 */
export function assignPlants<K>(plants: readonly RoofPlant[], tiles: readonly { key: K; buildings: Map<number, Face[]> }[]): Assignment<K>[] {
  const result: Assignment<K>[] = [];
  for (const plant of plants) {
    let best: Assignment<K> | null = null;
    for (const tile of tiles) {
      for (const [tag, faces] of tile.buildings) {
        // Grob vorab: Ecken weiter als 45 m plus Gebäudegröße fallen weg
        const first = faces[0]?.points[0];
        if (first === undefined || Math.abs(first[0] - plant.x) > 400 || Math.abs(first[2] - plant.z) > 400) {
          continue;
        }
        const distance = distanceToRoof(faces, plant.x, plant.z);
        if (distance <= MAX_DISTANCE && (best === null || distance < best.distance)) {
          best = { plant, key: tile.key, tag, distance };
        }
      }
    }
    if (best !== null) {
      result.push(best);
    }
  }
  return result;
}

/** Wie gut eine Fläche für Module taugt; null taugt nicht (wie im Entwurf: Süd, Ost, West, große flache Dächer) */
export function sunScore(face: Face, area: number): number | null {
  const [nx, ny, nz] = face.n;
  const horizontal = Math.hypot(nx, nz);
  if (ny >= 0.985) {
    return area > 30 ? 0.2 : null;
  }
  if (ny > 0.5 && area > 14 && nz > -0.3 * horizontal) {
    return nz / (horizontal || 1) + Math.min(0.3, area / 300);
  }
  return null;
}

function area(points: readonly Vec3[], n: Vec3): number {
  let x = 0;
  let y = 0;
  let z = 0;
  points.forEach((a, k) => {
    const b = points[(k + 1) % points.length] as Vec3;
    x += a[1] * b[2] - a[2] * b[1];
    y += a[2] * b[0] - a[0] * b[2];
    z += a[0] * b[1] - a[1] * b[0];
  });
  return Math.abs(x * n[0] + y * n[1] + z * n[2]) / 2;
}

/** Module im Raster auf einer Fläche, mit Abstand zum Rand; höchstens limit, von der Mitte aus. Liefert die Anzahl. */
export function modulesOnFace(builder: MeshBuilder, face: Face, limit: number): number {
  const { n } = face;
  const horizontal = Math.hypot(n[0], n[2]);
  // u: waagrecht entlang der Fläche, v: hangaufwärts
  let u: Vec3 = [1, 0, 0];
  if (horizontal > 0.1) {
    u = [n[2] / horizontal, 0, -n[0] / horizontal];
  } else {
    let longest = 0;
    face.points.forEach((a, k) => {
      const b = face.points[(k + 1) % face.points.length] as Vec3;
      const d = Math.hypot(b[0] - a[0], b[2] - a[2]);
      if (d > longest) {
        longest = d;
        u = [(b[0] - a[0]) / d, 0, (b[2] - a[2]) / d];
      }
    });
  }
  const v: Vec3 = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
  const origin = face.points[0] as Vec3;
  const flat = face.points.map((p) => {
    const d = [p[0] - origin[0], p[1] - origin[1], p[2] - origin[2]];
    return [(d[0] ?? 0) * u[0] + (d[2] ?? 0) * u[2], (d[0] ?? 0) * v[0] + (d[1] ?? 0) * v[1] + (d[2] ?? 0) * v[2]] as const;
  });
  const xs = flat.map((p) => p[0]);
  const ys = flat.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const { width: B, height: H, margin: R } = MODULE;
  const columns = Math.floor((x1 - x0) / B);
  const rows = Math.floor((y1 - y0) / H);
  const cells: [number, number, number][] = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      const x = (x0 + x1) / 2 + (i - columns / 2) * B;
      const y = (y0 + y1) / 2 + (j - rows / 2) * H;
      const corners = [
        [x - R, y - R],
        [x + B + R, y - R],
        [x + B + R, y + H + R],
        [x - R, y + H + R],
      ] as const;
      if (corners.every(([cx, cy]) => inside(flat, cx, cy))) {
        cells.push([x, y, Math.abs(j + 0.5 - rows / 2) * 3 + Math.abs(i + 0.5 - columns / 2)]);
      }
    }
  }
  cells.sort((a, b) => a[2] - b[2]);
  const at = (x: number, y: number): Vec3 => [
    origin[0] + u[0] * x + v[0] * y + n[0] * 0.14,
    origin[1] + v[1] * y + n[1] * 0.14,
    origin[2] + u[2] * x + v[2] * y + n[2] * 0.14,
  ];
  const placed = cells.slice(0, limit);
  const centre: Vec3 = [origin[0] - n[0] * 10, origin[1] - n[1] * 10, origin[2] - n[2] * 10];
  for (const [x, y] of placed) {
    builder.quadOut(at(x + 0.04, y + 0.04), at(x + B - 0.04, y + 0.04), at(x + B - 0.04, y + H - 0.04), at(x + 0.04, y + H - 0.04), centre, PANEL);
  }
  return placed.length;
}

/** Flächen eines Dachs, die für Module taugen, die sonnigste zuerst */
export function sunnyFaces(faces: readonly Face[]): Face[] {
  return faces
    .map((face) => ({ face, score: sunScore(face, area(face.points, face.n)) }))
    .filter((entry): entry is { face: Face; score: number } => entry.score !== null)
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.face);
}

/** Bis zu limit Module auf die sonnigsten Flächen eines Gebäudes; liefert die Anzahl gezeichneter Module */
function fillFaces(builder: MeshBuilder, faces: readonly Face[], limit: number): number {
  let left = limit;
  for (const face of sunnyFaces(faces)) {
    if (left <= 0) {
      break;
    }
    left -= modulesOnFace(builder, face, left);
  }
  return limit - left;
}

/** Module einer Anlage auf die sonnigsten Flächen ihres Gebäudes; liefert die Anzahl gezeichneter Module */
export function placeModules(builder: MeshBuilder, faces: readonly Face[], kw: number): number {
  return fillFaces(builder, faces, moduleCount(kw));
}

/** Höchstens so viele selbst gesetzte Module je Dachseite (wie im Entwurf) */
export const OWN_MODULES = 28;

/** Seiten für eigene Module als Bits: 1 Sonnenseite, 2 andere Seite, 3 beide */
export type OwnSides = 0 | 1 | 2 | 3;

/**
 * Selbst gesetzte Module auf „Mein Haus“ (docs/PLAN.md 5.3, nur localStorage): auf der sonnigsten Fläche, der
 * zweitbesten oder beiden. Rein gezeichnet, ohne Leistung. Liefert die Anzahl gezeichneter Module.
 */
export function ownModules(builder: MeshBuilder, faces: readonly Face[], sides: OwnSides, limit: number = OWN_MODULES): number {
  let placed = 0;
  sunnyFaces(faces)
    .slice(0, 2)
    .forEach((face, k) => {
      if ((sides & (k + 1)) !== 0) {
        placed += modulesOnFace(builder, face, limit);
      }
    });
  return placed;
}

/** Was sich am Dach von „Mein Haus“ einstellen lässt; die Engine meldet es, sobald die Kachel geladen ist */
export interface HomeRoof {
  /** Dachseiten, die für eigene Module taugen (0 bis 2) */
  sides: number;
  /** Auf dem Dach liegt schon eine Anlage aus /api/plants; dann keine eigenen Module */
  registered: boolean;
  /** Haus nur aus OpenStreetMap mit geschätztem Satteldach: der First lässt sich um 90 Grad drehen */
  turnable: boolean;
}

/** Geschätztes Satteldach? Nur Häuser ohne amtliches Modell, und nur wenn ihr Dach geneigte Flächen hat */
export function roofTurnable(set: 'lod2' | 'osm', faces: readonly Face[]): boolean {
  return set === 'osm' && faces.some((face) => face.n[1] < 0.985);
}

/**
 * Zustand des Dachs von „Mein Haus“ über alle Gebäude der Adresse; faces fehlt, solange die Kachel nicht geladen ist.
 * null: noch kein Gebäude geladen (dann zeigt die Seite keine Einstellungen).
 */
export function homeRoofState(buildings: readonly { set: 'lod2' | 'osm'; faces: readonly Face[] | undefined; registered: boolean }[]): HomeRoof | null {
  let state: HomeRoof | null = null;
  for (const building of buildings) {
    if (building.faces === undefined) {
      continue;
    }
    state ??= { sides: 0, registered: false, turnable: false };
    state.sides = Math.max(state.sides, Math.min(2, sunnyFaces(building.faces).length));
    state.registered ||= building.registered;
    state.turnable ||= roofTurnable(building.set, building.faces);
  }
  return state;
}

/** Ab so vielen Modulen, die auf dem eigenen Dach keinen Platz haben, geht der Rest auf Nachbardächer (50 Module: 20 kW) */
export const OVERFLOW_MODULES = 50;
/** Nachbardächer nehmen den Rest nur mit mindestens so viel tauglicher Dachfläche in m² (Hallen, keine Einfamilienhäuser) */
export const OVERFLOW_AREA = 100;

/** Schlüssel eines Gebäudes über alle Kacheln */
export function buildingId(key: unknown, tag: number): string {
  return `${String(key)}|${tag}`;
}

/** Adressen je Gebäude (buildingId), als „Straße Nummer“; Gebäude ohne Adresse fehlen */
export type BuildingAddresses = ReadonlyMap<string, readonly string[]>;

/** Ab dieser Leistung kann eine Dachanlage Nachbardächer brauchen; erst dann lohnt es, die Adressen zu laden */
export function mayOverflow(plants: readonly RoofPlant[]): boolean {
  return plants.some((plant) => moduleCount(plant.kw) >= OVERFLOW_MODULES);
}

export interface SolarLayout {
  /** Alle Module als ein Netz; null ohne Module */
  mesh: MeshData | null;
  /** Gebäude mit Modulen (buildingId) und die Anlagen, deren Module darauf liegen */
  buildings: Map<string, RoofPlant[]>;
}

function usableArea(faces: readonly Face[]): number {
  return sunnyFaces(faces).reduce((sum, face) => sum + area(face.points, face.n), 0);
}

/**
 * Legt die Module aller zugeordneten Anlagen. Mehrere Anlagen auf einem Gebäude (in /api/plants oft mit derselben
 * Koordinate) werden zusammengezählt und einmal gelegt, sonst lägen ihre Module übereinander. Passt eine große Anlage
 * nicht auf ihr Gebäude (Rest ab OVERFLOW_MODULES), geht der Rest auf die nächsten großen Dächer bis MAX_DISTANCE um
 * ihre Koordinate, die noch keine Anlage tragen: Gewerbeanlagen liegen oft auf mehreren Hallen, das Register nennt
 * aber nur einen Punkt. Ein Nachbardach kommt nur in Frage, wenn es keine eigene Adresse hat oder eine Adresse mit dem
 * Gebäude der Anlage teilt, damit keine Module auf fremden Häusern landen; ohne addresses (Adressen noch nicht
 * geladen) bleibt der Rest deshalb weg. Was danach übrig ist, fällt weg.
 */
export function solarLayout<K>(
  assignments: readonly Assignment<K>[],
  tiles: readonly { key: K; buildings: Map<number, Face[]> }[],
  addresses: BuildingAddresses | null = null,
): SolarLayout {
  const groups = new Map<string, { faces: Face[] | undefined; plants: RoofPlant[]; left: number }>();
  const foreign = (id: string, home: readonly string[]): boolean => {
    const own = addresses?.get(id) ?? [];
    return own.length > 0 && !own.some((address) => home.includes(address));
  };
  for (const assignment of assignments) {
    const id = buildingId(assignment.key, assignment.tag);
    const group = groups.get(id) ?? { faces: tiles.find((tile) => tile.key === assignment.key)?.buildings.get(assignment.tag), plants: [], left: 0 };
    group.plants.push(assignment.plant);
    groups.set(id, group);
  }
  const builder = new MeshBuilder();
  const buildings = new Map<string, RoofPlant[]>();
  for (const [id, group] of groups) {
    if (group.faces === undefined) {
      continue;
    }
    const kw = group.plants.reduce((sum, plant) => sum + plant.kw, 0);
    group.left = moduleCount(kw) - placeModules(builder, group.faces, kw);
    buildings.set(id, group.plants);
  }
  for (const [home, group] of groups) {
    if (addresses === null || group.left < OVERFLOW_MODULES) {
      continue;
    }
    const homeAddresses = addresses.get(home) ?? [];
    const neighbours: { id: string; faces: Face[]; distance: number }[] = [];
    for (const tile of tiles) {
      for (const [tag, faces] of tile.buildings) {
        const id = buildingId(tile.key, tag);
        const first = faces[0]?.points[0];
        if (first === undefined || groups.has(id) || buildings.has(id) || foreign(id, homeAddresses)) {
          continue;
        }
        if (group.plants.every((plant) => Math.abs(first[0] - plant.x) > 400 || Math.abs(first[2] - plant.z) > 400)) {
          continue;
        }
        const distance = Math.min(...group.plants.map((plant) => distanceToRoof(faces, plant.x, plant.z)));
        if (distance <= MAX_DISTANCE && usableArea(faces) >= OVERFLOW_AREA) {
          neighbours.push({ id, faces, distance });
        }
      }
    }
    neighbours.sort((a, b) => a.distance - b.distance || a.id.localeCompare(b.id));
    for (const neighbour of neighbours) {
      if (group.left <= 0) {
        break;
      }
      const placed = fillFaces(builder, neighbour.faces, group.left);
      if (placed > 0) {
        group.left -= placed;
        buildings.set(neighbour.id, group.plants);
      }
    }
  }
  return { mesh: builder.build(), buildings };
}
