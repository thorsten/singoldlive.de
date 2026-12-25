/**
 * Versuch „Gelände“ (docs/spikes/terrain.md): Höhenraster aus public/city/terrain/lod2-terrain.dat, gerechnet von
 * scripts/city/terrain.py aus den Bodenhöhen der LoD2-Gebäude. Rein, ohne WebGL, im Web Worker und in Tests nutzbar.
 *
 * Der Boden ist ein Dreiecksnetz: Jede Rasterzelle ist an derselben Diagonale geteilt, von (x0, z0) nach (x1, z1).
 * heightAt() rechnet auf genau diesem Netz, nicht bilinear, und cut() zerschneidet Dreiecke an seinen Kanten. Nur so
 * liegen Straßen und Flächen überall genau parallel zum Boden. Außerhalb des Rasters wiederholt sich der Rand.
 */
import { MeshBuilder, type Rgb, type Vec3 } from './geometry/meshBuilder';
import type { Point2 } from './geometry/polygon';

export interface Terrain {
  /** Erster Knoten in Metern */
  x0: number;
  z0: number;
  /** Abstand der Knoten in Metern */
  step: number;
  columns: number;
  rows: number;
  /** Höhe je Knoten in Metern relativ zur Basis (552,0 m über NHN), zeilenweise: z außen, x innen */
  heights: Float64Array;
  /** Bodenhöhe je LoD2-Gebäude einer Kachel „i,j“, Reihenfolge wie in lod2/x{i}z{j}.bin, Meter relativ zur Basis */
  bases: Map<string, Float64Array>;
  /** Vereinfachtes Netz (simplify): ebene Blöcke statt einzelner Zellen; fehlt es, gilt jede Zelle für sich */
  blocks?: Blocks;
}

/**
 * Ebene Blöcke aus 1 bis LARGEST_BLOCK Zellen Kantenlänge (Zweierpotenzen), ausgerichtet am Raster. Jeder Block ist an seiner Diagonale geteilt wie eine Zelle; seine Ecken liegen auf langen Nachbarkanten, damit es keine
 * Ritzen gibt.
 */
export interface Blocks {
  /** Block je Zelle, zeilenweise ((rows − 1) × (columns − 1)) */
  of: Int32Array;
  /** Je Block: erste Spalte, erste Zeile, Größe in Zellen */
  column: Int32Array;
  row: Int32Array;
  size: Int32Array;
  /** Je Block die Höhen der Ecken (x0, z0), (x1, z0), (x0, z1), (x1, z1) hintereinander */
  corners: Float64Array;
}

export class TerrainError extends Error {}

const HEADER = 24;

/** Liest lod2-terrain.dat (Aufbau: scripts/city/terrain.py) */
export function decodeTerrain(buffer: ArrayBuffer): Terrain {
  const view = new DataView(buffer);
  if (view.byteLength < HEADER + 2) {
    throw new TerrainError('file too short');
  }
  const magic = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
  const version = view.getUint8(4);
  if (magic !== 'SLTR' || (version !== 1 && version !== 2)) {
    throw new TerrainError(`not a terrain file: ${magic}`);
  }
  const step = view.getUint8(5);
  const columns = view.getUint16(20, true);
  const rows = view.getUint16(22, true);
  if (step === 0 || columns < 2 || rows < 2 || view.byteLength < HEADER + columns * rows * 2 + 2) {
    throw new TerrainError('bad raster');
  }
  const heights = new Float64Array(columns * rows);
  let offset = HEADER;
  // Version 2: je Zeile die Differenz zum Knoten davor (der erste zu 0), siehe scripts/city/terrain.py
  let running = 0;
  for (let k = 0; k < heights.length; k++, offset += 2) {
    const value = view.getInt16(offset, true);
    running = version === 2 ? (k % columns === 0 ? value : running + value) : value;
    heights[k] = running / 10;
  }
  const bases = new Map<string, Float64Array>();
  const tiles = view.getUint16(offset, true);
  offset += 2;
  for (let t = 0; t < tiles; t++) {
    if (offset + 6 > view.byteLength) {
      throw new TerrainError('tile list runs past the end');
    }
    const key = `${view.getInt16(offset, true)},${view.getInt16(offset + 2, true)}`;
    const count = view.getUint16(offset + 4, true);
    offset += 6;
    if (offset + count * 2 > view.byteLength) {
      throw new TerrainError('tile list runs past the end');
    }
    const values = new Float64Array(count);
    for (let k = 0; k < count; k++, offset += 2) {
      values[k] = view.getInt16(offset, true) / 10;
    }
    bases.set(key, values);
  }
  if (offset !== view.byteLength) {
    throw new TerrainError('trailing bytes');
  }
  return { x0: view.getInt32(12, true), z0: view.getInt32(16, true), step, columns, rows, heights, bases };
}

/** Höhe des Bodens in Metern relativ zur Basis, auf dem gezeichneten Dreiecksnetz (wie height_at in terrain.py) */
export function heightAt(terrain: Terrain, x: number, z: number): number {
  const u = Math.min(Math.max((x - terrain.x0) / terrain.step, 0), terrain.columns - 1);
  const v = Math.min(Math.max((z - terrain.z0) / terrain.step, 0), terrain.rows - 1);
  const c = Math.min(Math.floor(u), terrain.columns - 2);
  const r = Math.min(Math.floor(v), terrain.rows - 2);
  const blocks = terrain.blocks;
  if (blocks !== undefined) {
    const block = blocks.of[r * (terrain.columns - 1) + c] as number;
    const size = blocks.size[block] as number;
    const fu = (u - (blocks.column[block] as number)) / size;
    const fv = (v - (blocks.row[block] as number)) / size;
    const [h00, h10, h01, h11] = [0, 1, 2, 3].map((k) => blocks.corners[block * 4 + k] as number) as [number, number, number, number];
    return fu >= fv ? h00 + (h10 - h00) * fu + (h11 - h10) * fv : h00 + (h11 - h01) * fu + (h01 - h00) * fv;
  }
  const fu = u - c;
  const fv = v - r;
  const k = r * terrain.columns + c;
  const h00 = terrain.heights[k] as number;
  const h10 = terrain.heights[k + 1] as number;
  const h01 = terrain.heights[k + terrain.columns] as number;
  const h11 = terrain.heights[k + terrain.columns + 1] as number;
  return fu >= fv ? h00 + (h10 - h00) * fu + (h11 - h10) * fv : h00 + (h11 - h01) * fu + (h01 - h00) * fv;
}

/** Tiefster Punkt des Bodens unter den Punkten (x, z); Gebäude ohne eigene Bodenhöhe stehen dort */
export function lowest(terrain: Terrain, points: readonly Point2[]): number {
  let low = Infinity;
  for (const [x, z] of points) {
    low = Math.min(low, heightAt(terrain, x, z));
  }
  return low;
}

type Polygon = Vec3[];

/**
 * Teilt ein konvexes Vieleck an der Linie side(p) = 0: zuerst der Teil mit side ≤ 0, dann der mit side ≥ 0. Neue Ecken
 * auf der Linie setzt snap genau dorthin, damit die Teile lückenlos aneinander liegen.
 */
function split(polygon: Polygon, side: (p: Vec3) => number, snap: (p: Vec3) => Vec3): [Polygon, Polygon] {
  const low: Polygon = [];
  const high: Polygon = [];
  for (let k = 0; k < polygon.length; k++) {
    const a = polygon[k] as Vec3;
    const b = polygon[(k + 1) % polygon.length] as Vec3;
    const da = side(a);
    const db = side(b);
    if (da <= 0) {
      low.push(a);
    }
    if (da >= 0) {
      high.push(a);
    }
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
      const t = da / (da - db);
      const p = snap([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
      low.push(p);
      high.push(p);
    }
  }
  return [low, high];
}

/** Schneidet ein Vieleck an allen Rasterlinien einer Achse (0: x, 2: z) in Streifen */
function strips(polygon: Polygon, axis: 0 | 2, origin: number, step: number): Polygon[] {
  let min = Infinity;
  let max = -Infinity;
  for (const p of polygon) {
    min = Math.min(min, p[axis]);
    max = Math.max(max, p[axis]);
  }
  const first = Math.floor((min - origin) / step) + 1;
  const last = Math.ceil((max - origin) / step) - 1;
  if (first > last) {
    return [polygon];
  }
  const result: Polygon[] = [];
  let rest = polygon;
  for (let k = first; k <= last && rest.length >= 3; k++) {
    const line = origin + k * step;
    const [before, after] = split(
      rest,
      (p) => p[axis] - line,
      (p) => (axis === 0 ? [line, p[1], p[2]] : [p[0], p[1], line]),
    );
    if (before.length >= 3) {
      result.push(before);
    }
    rest = after;
  }
  if (rest.length >= 3) {
    result.push(rest);
  }
  return result;
}

/** Doppelte Fläche eines Vielecks in (x, z), Betrag */
function area2(polygon: Polygon): number {
  let sum = 0;
  for (let k = 0; k < polygon.length; k++) {
    const a = polygon[k] as Vec3;
    const b = polygon[(k + 1) % polygon.length] as Vec3;
    sum += a[0] * b[2] - b[0] * a[2];
  }
  return Math.abs(sum);
}

/** Kleinere Splitter (unter einem Quadratmillimeter) fallen weg */
const MIN_AREA2 = 2e-6;

/**
 * Zerschneidet ein Dreieck an den Rasterlinien und Diagonalen des Bodens. Jedes Stück liegt danach in genau einem
 * Dreieck des Netzes; y der neuen Ecken ist entlang der Kanten gemittelt. Umlaufsinn wie das Dreieck.
 */
export function cut(terrain: Terrain, a: Vec3, b: Vec3, c: Vec3): Polygon[] {
  if (terrain.blocks !== undefined) {
    return cutBlocks(terrain, terrain.blocks, a, b, c);
  }
  const { x0, z0, step } = terrain;
  const result: Polygon[] = [];
  for (const column of strips([a, b, c], 0, x0, step)) {
    for (const cell of strips(column, 2, z0, step)) {
      // Zelle des Stücks aus seiner Mitte; die Diagonale läuft von ihrer Ecke (x0, z0) nach (x1, z1)
      let mx = 0;
      let mz = 0;
      for (const p of cell) {
        mx += p[0];
        mz += p[2];
      }
      const cx = x0 + Math.floor((mx / cell.length - x0) / step) * step;
      const cz = z0 + Math.floor((mz / cell.length - z0) / step) * step;
      const side = (p: Vec3) => p[2] - cz - (p[0] - cx);
      let below = false;
      let above = false;
      for (const p of cell) {
        const d = side(p);
        below ||= d < 0;
        above ||= d > 0;
      }
      const parts = below && above ? split(cell, side, (p) => p) : [cell];
      for (const part of parts) {
        if (part.length >= 3 && area2(part) > MIN_AREA2) {
          result.push(part);
        }
      }
    }
  }
  return result;
}

/** Wie cut(), aber an den Blöcken des vereinfachten Netzes: Rechteck des Blocks, dann seine Diagonale */
function cutBlocks(terrain: Terrain, blocks: Blocks, a: Vec3, b: Vec3, c: Vec3): Polygon[] {
  const { x0, z0, step, columns, rows } = terrain;
  const cell = (value: number, origin: number, count: number) => Math.min(count - 2, Math.max(0, Math.floor((value - origin) / step)));
  const c0 = cell(Math.min(a[0], b[0], c[0]), x0, columns);
  const c1 = cell(Math.max(a[0], b[0], c[0]), x0, columns);
  const r0 = cell(Math.min(a[2], b[2], c[2]), z0, rows);
  const r1 = cell(Math.max(a[2], b[2], c[2]), z0, rows);
  const result: Polygon[] = [];
  const seen = new Set<number>();
  for (let r = r0; r <= r1; r++) {
    for (let col = c0; col <= c1; col++) {
      const block = blocks.of[r * (columns - 1) + col] as number;
      if (seen.has(block)) {
        continue;
      }
      seen.add(block);
      const size = (blocks.size[block] as number) * step;
      const bx = x0 + (blocks.column[block] as number) * step;
      const bz = z0 + (blocks.row[block] as number) * step;
      // Am Rand des Rasters gilt der Randblock auch dahinter (wie heightAt): dort nicht abschneiden
      const left = col === 0 ? Number.NEGATIVE_INFINITY : bx;
      const right = (blocks.column[block] as number) + (blocks.size[block] as number) >= columns - 1 ? Number.POSITIVE_INFINITY : bx + size;
      const top = r === 0 ? Number.NEGATIVE_INFINITY : bz;
      const bottom = (blocks.row[block] as number) + (blocks.size[block] as number) >= rows - 1 ? Number.POSITIVE_INFINITY : bz + size;
      let part: Polygon = [a, b, c];
      for (const [axis, line, keep] of [
        [0, left, 1],
        [0, right, 0],
        [2, top, 1],
        [2, bottom, 0],
      ] as const) {
        if (!Number.isFinite(line) || part.length < 3) {
          continue;
        }
        part = split(
          part,
          (p) => p[axis] - line,
          (p) => (axis === 0 ? [line, p[1], p[2]] : [p[0], p[1], line]),
        )[keep];
      }
      if (part.length < 3) {
        continue;
      }
      const side = (p: Vec3) => p[2] - bz - (p[0] - bx);
      const parts = part.some((p) => side(p) < 0) && part.some((p) => side(p) > 0) ? split(part, side, (p) => p) : [part];
      for (const piece of parts) {
        if (piece.length >= 3 && area2(piece) > MIN_AREA2) {
          result.push(piece);
        }
      }
    }
  }
  return result;
}

/** Größter Block in Zellen (Kanten in Zellen, Zweierpotenz) */
export const LARGEST_BLOCK = 32;
/** Abweichung eines Blocks vom Raster beim Bauen; mit dem Anlegen an Nachbarkanten höchstens doppelt so viel (10 cm) */
export const BLOCK_TOLERANCE = 0.1;

/**
 * Vereinfacht das Netz: Zellen, die zusammen eben sind (höchstens tolerance neben jedem Knoten des Rasters), werden
 * ein Block mit zwei Dreiecken. Danach liegen Ecken kleiner Blöcke, die auf der Kante eines größeren liegen, genau auf
 * dieser Kante; so schließt das Netz ohne Ritzen. Abweichung vom Raster höchstens 2 × tolerance.
 */
export function simplify<T extends Terrain>(terrain: T, tolerance = BLOCK_TOLERANCE, largest = LARGEST_BLOCK): T {
  const { columns, rows, heights } = terrain;
  const cellColumns = columns - 1;
  const cellRows = rows - 1;
  const of = new Int32Array(cellColumns * cellRows);
  const column: number[] = [];
  const row: number[] = [];
  const size: number[] = [];
  const node = (c: number, r: number) => heights[r * columns + c] as number;
  const fits = (c0: number, r0: number, n: number): boolean => {
    if (c0 + n > cellColumns || r0 + n > cellRows) {
      return false;
    }
    const h00 = node(c0, r0);
    const h10 = node(c0 + n, r0);
    const h01 = node(c0, r0 + n);
    const h11 = node(c0 + n, r0 + n);
    for (let r = 0; r <= n; r++) {
      for (let c = 0; c <= n; c++) {
        const fu = c / n;
        const fv = r / n;
        const surface = fu >= fv ? h00 + (h10 - h00) * fu + (h11 - h10) * fv : h00 + (h11 - h01) * fu + (h01 - h00) * fv;
        if (Math.abs(node(c0 + c, r0 + r) - surface) > tolerance) {
          return false;
        }
      }
    }
    return true;
  };
  const place = (c0: number, r0: number, n: number): void => {
    if (c0 >= cellColumns || r0 >= cellRows) {
      return;
    }
    if (n > 1 && !fits(c0, r0, n)) {
      const half = n / 2;
      place(c0, r0, half);
      place(c0 + half, r0, half);
      place(c0, r0 + half, half);
      place(c0 + half, r0 + half, half);
      return;
    }
    const index = size.length;
    column.push(c0);
    row.push(r0);
    size.push(n);
    for (let r = r0; r < r0 + n; r++) {
      of.fill(index, r * cellColumns + c0, r * cellColumns + c0 + n);
    }
  };
  for (let r0 = 0; r0 < cellRows; r0 += largest) {
    for (let c0 = 0; c0 < cellColumns; c0 += largest) {
      place(c0, r0, largest);
    }
  }
  // Ecken auf langen Kanten: größte Blöcke zuerst, ihre eigenen Ecken stehen dann schon fest
  const vertex = Float64Array.from(heights);
  const order = size.map((_, k) => k).sort((p, q) => (size[q] as number) - (size[p] as number) || p - q);
  for (const k of order) {
    const n = size[k] as number;
    const c0 = column[k] as number;
    const r0 = row[k] as number;
    for (const [ca, ra, dc, dr] of [
      [c0, r0, 1, 0],
      [c0, r0 + n, 1, 0],
      [c0, r0, 0, 1],
      [c0 + n, r0, 0, 1],
    ] as const) {
      const from = vertex[ra * columns + ca] as number;
      const to = vertex[(ra + dr * n) * columns + ca + dc * n] as number;
      for (let t = 1; t < n; t++) {
        vertex[(ra + dr * t) * columns + ca + dc * t] = from + ((to - from) * t) / n;
      }
    }
  }
  const corners = new Float64Array(size.length * 4);
  size.forEach((n, k) => {
    const c0 = column[k] as number;
    const r0 = row[k] as number;
    corners.set([vertex[r0 * columns + c0] as number, vertex[r0 * columns + c0 + n] as number, vertex[(r0 + n) * columns + c0] as number, vertex[(r0 + n) * columns + c0 + n] as number], k * 4);
  });
  return { ...terrain, blocks: { of, column: Int32Array.from(column), row: Int32Array.from(row), size: Int32Array.from(size), corners } };
}

/** Höchster Punkt des Bodens unter einem Dreieck (y der Ecken zählt nicht): Dort liegt ein waagerechter Wasserspiegel */
export function highestUnder(terrain: Terrain, a: Point2, b: Point2, c: Point2): number {
  let high = Math.max(heightAt(terrain, a[0], a[1]), heightAt(terrain, b[0], b[1]), heightAt(terrain, c[0], c[1]));
  for (const part of cut(terrain, [a[0], 0, a[1]], [b[0], 0, b[1]], [c[0], 0, c[1]])) {
    for (const p of part) {
      high = Math.max(high, heightAt(terrain, p[0], p[2]));
    }
  }
  return high;
}

/**
 * Sammelt Dreiecke und legt sie auf den Boden: Jedes wird am Netz zerschnitten, dann kommt je Ecke die Höhe des Bodens
 * zu y dazu. Die kleinen Abstände der Ebenen (Fläche, Weg, Schiene) bleiben also erhalten. Mit vereinfachtem Netz
 * (simplify) wird nur an den Kanten und Diagonalen der Blöcke geschnitten.
 */
export class DrapedBuilder extends MeshBuilder {
  constructor(private readonly terrain: Terrain) {
    super();
  }

  override tri(a: Vec3, b: Vec3, c: Vec3, color: Rgb, snow = 0): void {
    const onGround = (p: Vec3): Vec3 => [p[0], p[1] + heightAt(this.terrain, p[0], p[2]), p[2]];
    for (const part of cut(this.terrain, a, b, c)) {
      const first = onGround(part[0] as Vec3);
      let previous = onGround(part[1] as Vec3);
      for (let k = 2; k < part.length; k++) {
        const next = onGround(part[k] as Vec3);
        super.tri(first, previous, next, color, snow);
        previous = next;
      }
    }
  }
}

/**
 * Der Boden selbst über einem Rechteck [x0, z0, x1, z1]: je Rasterzelle zwei Dreiecke, geteilt wie in heightAt(); mit
 * vereinfachtem Netz je Block zwei, am Rand des Rechtecks abgeschnitten.
 */
export function terrainGrid(builder: MeshBuilder, terrain: Terrain, bounds: readonly [number, number, number, number], color: Rgb, snow: number): void {
  const { step, blocks } = terrain;
  const at = (x: number, z: number): Vec3 => [x, heightAt(terrain, x, z), z];
  if (blocks !== undefined) {
    // Je Block, der das Rechteck berührt: sein Teil im Rechteck, geteilt an seiner Diagonale
    const cell = (value: number, origin: number, count: number) => Math.min(count - 2, Math.max(0, Math.floor((value - origin) / step)));
    const c0 = cell(bounds[0], terrain.x0, terrain.columns);
    const r0 = cell(bounds[1], terrain.z0, terrain.rows);
    const c1 = cell(bounds[2] - step / 2, terrain.x0, terrain.columns);
    const r1 = cell(bounds[3] - step / 2, terrain.z0, terrain.rows);
    const seen = new Set<number>();
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const block = blocks.of[r * (terrain.columns - 1) + c] as number;
        if (seen.has(block)) {
          continue;
        }
        seen.add(block);
        const size = (blocks.size[block] as number) * step;
        const bx = terrain.x0 + (blocks.column[block] as number) * step;
        const bz = terrain.z0 + (blocks.row[block] as number) * step;
        const xa = Math.max(bx, bounds[0]);
        const xb = Math.min(bx + size, bounds[2]);
        const za = Math.max(bz, bounds[1]);
        const zb = Math.min(bz + size, bounds[3]);
        const rect: Polygon = [
          [xa, 0, za],
          [xb, 0, za],
          [xb, 0, zb],
          [xa, 0, zb],
        ];
        const side = (p: Vec3) => p[2] - bz - (p[0] - bx);
        const parts = rect.some((p) => side(p) < 0) && rect.some((p) => side(p) > 0) ? split(rect, side, (p) => p) : [rect];
        for (const part of parts) {
          if (part.length < 3 || area2(part) <= MIN_AREA2) {
            continue;
          }
          const [first, ...rest] = part.map((p) => at(p[0], p[2]));
          for (let k = 1; k < rest.length; k++) {
            builder.triUp(first as Vec3, rest[k - 1] as Vec3, rest[k] as Vec3, color, snow);
          }
        }
      }
    }
    return;
  }
  for (let z = bounds[1]; z < bounds[3]; z += step) {
    for (let x = bounds[0]; x < bounds[2]; x += step) {
      const x1 = Math.min(x + step, bounds[2]);
      const z1 = Math.min(z + step, bounds[3]);
      builder.triUp(at(x, z), at(x1, z), at(x1, z1), color, snow);
      builder.triUp(at(x, z), at(x1, z1), at(x, z1), color, snow);
    }
  }
}

/**
 * Bach oder Fluss als Band: folgt dem Gefälle, ist quer aber waagerecht. Der Linienzug wird höchstens alle spacing Meter
 * gestützt. An jeder Stütze liegt der Spiegel y über level (Spiegel des Laufs aus groundModel.ts, nie bergauf); ohne
 * Wert dort über dem höchsten Punkt des Bodens quer zum Band (Mitte und beide Ufer).
 */
export function waterBand(
  builder: MeshBuilder,
  terrain: Terrain,
  points: readonly Point2[],
  width: number,
  y: number,
  color: Rgb,
  snow: number,
  spacing = 5,
  level: (x: number, z: number) => number | null = () => null,
): void {
  const r = width / 2;
  const stations: { x: number; z: number; y: number }[] = [];
  const station = (x: number, z: number, nx: number, nz: number) => {
    const course = level(x, z);
    const surface = course ?? Math.max(heightAt(terrain, x, z), heightAt(terrain, x + nx, z + nz), heightAt(terrain, x - nx, z - nz));
    stations.push({ x, z, y: y + surface });
  };
  points.forEach(([x, z], index) => {
    const [u, w] = points[Math.max(0, index - 1)] as Point2;
    const [p, q] = points[Math.min(points.length - 1, index + 1)] as Point2;
    if (index > 0) {
      const length = Math.hypot(x - u, z - w) || 1;
      const nx = (-(z - w) / length) * r;
      const nz = ((x - u) / length) * r;
      const pieces = Math.ceil(length / spacing);
      for (let k = 1; k < pieces; k++) {
        station(u + ((x - u) * k) / pieces, w + ((z - w) * k) / pieces, nx, nz);
      }
    }
    const along = Math.hypot(p - u, q - w) || 1;
    station(x, z, (-(q - w) / along) * r, ((p - u) / along) * r);
  });
  const segments = width > 5 ? 10 : 6;
  stations.forEach((s, index) => {
    if (width > 1) {
      for (let k = 0; k < segments; k++) {
        const a = (k / segments) * Math.PI * 2;
        const b = ((k + 1) / segments) * Math.PI * 2;
        builder.triUp([s.x, s.y, s.z], [s.x + Math.cos(b) * r, s.y, s.z + Math.sin(b) * r], [s.x + Math.cos(a) * r, s.y, s.z + Math.sin(a) * r], color, snow);
      }
    }
    if (index === 0) {
      return;
    }
    const t = stations[index - 1] as { x: number; z: number; y: number };
    const length = Math.hypot(s.x - t.x, s.z - t.z) || 1;
    const nx = (-(s.z - t.z) / length) * r;
    const nz = ((s.x - t.x) / length) * r;
    builder.quadUp([t.x + nx, t.y, t.z + nz], [s.x + nx, s.y, s.z + nz], [s.x - nx, s.y, s.z - nz], [t.x - nx, t.y, t.z - nz], color, snow);
  });
}
