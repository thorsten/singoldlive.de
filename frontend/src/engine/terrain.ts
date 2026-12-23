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
  if (magic !== 'SLTR' || view.getUint8(4) !== 1) {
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
  for (let k = 0; k < heights.length; k++, offset += 2) {
    heights[k] = view.getInt16(offset, true) / 10;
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
 * zu y dazu. Die kleinen Abstände der Ebenen (Fläche, Weg, Schiene) bleiben also erhalten.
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

/** Der Boden selbst über einem Rechteck [x0, z0, x1, z1]: je Rasterzelle zwei Dreiecke, geteilt wie in heightAt() */
export function terrainGrid(builder: MeshBuilder, terrain: Terrain, bounds: readonly [number, number, number, number], color: Rgb, snow: number): void {
  const { step } = terrain;
  const at = (x: number, z: number): Vec3 => [x, heightAt(terrain, x, z), z];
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
 * gestützt; an jeder Stütze liegt der Spiegel y über dem höchsten Punkt des Bodens quer zum Band (Mitte und beide Ufer).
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
): void {
  const r = width / 2;
  const stations: { x: number; z: number; y: number }[] = [];
  const station = (x: number, z: number, nx: number, nz: number) => {
    const level = Math.max(heightAt(terrain, x, z), heightAt(terrain, x + nx, z + nz), heightAt(terrain, x - nx, z - nz));
    stations.push({ x, z, y: y + level });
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
