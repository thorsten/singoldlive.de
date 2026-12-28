/**
 * Trifft ein Strahl von einer Stelle zur Sonne ein Hindernis? Rein, ohne WebGL. Der Strahl ist o + t · d mit d der Länge
 * 1 und 0 < t ≤ tMax; gefragt ist nur, ob etwas im Weg steht, nicht wo.
 */
import { heightAt, type Terrain } from '../terrain';
import { walk } from './grid';
import { TREE_VALUES, type Solids, type Trees } from './obstacles';

export type Vec = readonly [number, number, number];

/** Näher als so (Meter) zählt nichts: die Fläche, an der die Stelle selbst liegt */
const NEAR = 1e-4;

/** Strahl gegen Dreieck (Möller und Trumbore), beide Seiten */
function hitsTriangle(p: Float32Array, k: number, o: Vec, d: Vec, tMax: number): boolean {
  const ax = p[k] as number;
  const ay = p[k + 1] as number;
  const az = p[k + 2] as number;
  const e1x = (p[k + 3] as number) - ax;
  const e1y = (p[k + 4] as number) - ay;
  const e1z = (p[k + 5] as number) - az;
  const e2x = (p[k + 6] as number) - ax;
  const e2y = (p[k + 7] as number) - ay;
  const e2z = (p[k + 8] as number) - az;
  const px = d[1] * e2z - d[2] * e2y;
  const py = d[2] * e2x - d[0] * e2z;
  const pz = d[0] * e2y - d[1] * e2x;
  const det = e1x * px + e1y * py + e1z * pz;
  if (det > -1e-12 && det < 1e-12) {
    return false;
  }
  const inv = 1 / det;
  const sx = o[0] - ax;
  const sy = o[1] - ay;
  const sz = o[2] - az;
  const u = (sx * px + sy * py + sz * pz) * inv;
  if (u < 0 || u > 1) {
    return false;
  }
  const qx = sy * e1z - sz * e1y;
  const qy = sz * e1x - sx * e1z;
  const qz = sx * e1y - sy * e1x;
  const v = (d[0] * qx + d[1] * qy + d[2] * qz) * inv;
  if (v < 0 || u + v > 1) {
    return false;
  }
  const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
  return t > NEAR && t <= tMax;
}

/** Tiefster Punkt des Strahls im Abschnitt; liegt er über allem in der Zelle, entfällt die Prüfung */
const lowest = (o: Vec, d: Vec, a: number, b: number) => o[1] + d[1] * (d[1] >= 0 ? a : b);

/** Steht eine Wand oder ein Dach im Weg? */
export function hitsSolid(solids: Solids, o: Vec, d: Vec, tMax: number): boolean {
  const { start, items, top, positions } = solids;
  return walk(solids.frame, o[0], o[2], d[0], d[2], tMax, (cell, enter, exit) => {
    if (lowest(o, d, enter, exit) > (top[cell] as number)) {
      return false;
    }
    for (let n = start[cell] as number; n < (start[cell + 1] as number); n++) {
      if (hitsTriangle(positions, (items[n] as number) * 9, o, d, tMax)) {
        return true;
      }
    }
    return false;
  });
}

/** Strahl gegen einen Baum: Krone (Ellipsoid um die Hochachse) oder Stamm (Zylinder vom Fuß bis in die Krone) */
function hitsTree(data: Float32Array, k: number, o: Vec, d: Vec, tMax: number): boolean {
  const cx = data[k] as number;
  const cy = data[k + 1] as number;
  const cz = data[k + 2] as number;
  const wide = data[k + 3] as number;
  const tall = data[k + 4] as number;
  // Krone: im Raum, in dem sie eine Kugel mit Radius 1 ist
  const ux = (o[0] - cx) / wide;
  const uy = (o[1] - cy) / tall;
  const uz = (o[2] - cz) / wide;
  const vx = d[0] / wide;
  const vy = d[1] / tall;
  const vz = d[2] / wide;
  const a = vx * vx + vy * vy + vz * vz;
  const b = ux * vx + uy * vy + uz * vz;
  const c = ux * ux + uy * uy + uz * uz - 1;
  const disc = b * b - a * c;
  if (disc >= 0) {
    const root = Math.sqrt(disc);
    // Die Stelle in der Krone (c < 0) oder die Krone voraus
    if ((-b + root) / a > NEAR && (-b - root) / a <= tMax) {
      return true;
    }
  }
  // Stamm: Kreis in der Ebene, dann die Höhe im getroffenen Abschnitt
  const radius = data[k + 6] as number;
  const fx = o[0] - cx;
  const fz = o[2] - cz;
  const ha = d[0] * d[0] + d[2] * d[2];
  if (ha < 1e-12) {
    return false;
  }
  const hb = fx * d[0] + fz * d[2];
  const hd = hb * hb - ha * (fx * fx + fz * fz - radius * radius);
  if (hd < 0) {
    return false;
  }
  const hr = Math.sqrt(hd);
  const from = Math.max(NEAR, (-hb - hr) / ha);
  const to = Math.min(tMax, (-hb + hr) / ha);
  if (from > to) {
    return false;
  }
  const y0 = o[1] + d[1] * from;
  const y1 = o[1] + d[1] * to;
  return Math.max(y0, y1) >= (data[k + 5] as number) && Math.min(y0, y1) <= cy;
}

/** Steht ein Baum im Weg? */
export function hitsTrees(trees: Trees, o: Vec, d: Vec, tMax: number): boolean {
  const { start, items, top, data } = trees;
  return walk(trees.frame, o[0], o[2], d[0], d[2], tMax, (cell, enter, exit) => {
    if (lowest(o, d, enter, exit) > (top[cell] as number)) {
      return false;
    }
    for (let n = start[cell] as number; n < (start[cell + 1] as number); n++) {
      if (hitsTree(data, (items[n] as number) * TREE_VALUES, o, d, tMax)) {
        return true;
      }
    }
    return false;
  });
}

/** Schrittweite über den Boden, Meter in der Ebene: feiner als das Raster des Geländes (10 m) */
export const GROUND_STEP = 4;

const highest = new WeakMap<Terrain, number>();

/** Höchster Knoten des Geländes; darüber kann der Boden keinen Strahl mehr treffen */
export function groundTop(ground: Terrain): number {
  let top = highest.get(ground);
  if (top === undefined) {
    top = -Infinity;
    for (const height of ground.heights) {
      top = Math.max(top, height);
    }
    highest.set(ground, top);
  }
  return top;
}

/**
 * Liegt der Boden im Weg (Hang, Böschung)? Der Strahl wird in Schritten von GROUND_STEP abgegangen, bis er über dem
 * höchsten Punkt des Geländes ist oder das Raster verlässt. Ohne Gelände (flache Stadt) nie.
 */
export function hitsGround(ground: Terrain | null, o: Vec, d: Vec, tMax: number): boolean {
  if (ground === null) {
    return false;
  }
  const flat = Math.hypot(d[0], d[2]);
  if (flat < 1e-9) {
    return false;
  }
  const top = groundTop(ground);
  const x1 = ground.x0 + (ground.columns - 1) * ground.step;
  const z1 = ground.z0 + (ground.rows - 1) * ground.step;
  const dt = GROUND_STEP / flat;
  for (let t = dt; t <= tMax; t += dt) {
    const y = o[1] + d[1] * t;
    if (y > top && d[1] >= 0) {
      return false;
    }
    const x = o[0] + d[0] * t;
    const z = o[2] + d[2] * t;
    if (x < ground.x0 || x > x1 || z < ground.z0 || z > z1) {
      return false;
    }
    if (heightAt(ground, x, z) > y) {
      return true;
    }
  }
  return false;
}
