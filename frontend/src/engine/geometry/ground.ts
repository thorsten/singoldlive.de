import type { Tile } from '../decode';
import { MeshBuilder, pick, rgb, seeded, type Rgb } from './meshBuilder';
import { metres, signedArea, triangulate, type Point2 } from './polygon';
import { outsideCircles, waterLevel, type Ground } from '../groundModel';
import { heightAt, highestUnder, waterBand, type Terrain } from '../terrain';

/** Flächenarten in Zeichenreihenfolge (scripts/city/FORMAT.md) mit Farben aus dem Entwurf */
const AREA_COLORS: readonly (readonly Rgb[])[] = [
  ['#D6C88C', '#C7C07C', '#B4BD74', '#CBB680', '#BFC985'], // Acker
  ['#93BE66', '#9CC46E'], // Wiese
  ['#C6C9BE'], // bebaut
  ['#8FBC63'], // Grün
  ['#B4B7BF'], // Parkplatz
  ['#5F8C42'], // Wald
  ['#7FA955'], // Gebüsch
  ['#E3D3A4'], // Sand
  ['#7FA7A0'], // Sportplatz
  ['#6FB04A'], // Rasenplatz
  ['#C97B52'], // Hartplatz
  ['#4FA3D1'], // Wasser
  ['#3FC1E8'], // Becken
].map((list) => list.map(rgb));
const WATER = new Set([11, 12]);

/** Wegarten (FORMAT.md): Breite, Höhe über Grund, Farbe, Schnee */
export const WAYS: Record<number, { width: number; y: number; color: Rgb; snow: number }> = {
  1: { width: 10, y: 1.4, color: rgb('#9FA3AF'), snow: 0.3 },
  2: { width: 9, y: 1.35, color: rgb('#A6A9B4'), snow: 0.35 },
  3: { width: 6, y: 1.25, color: rgb('#CFCDC8'), snow: 0.5 },
  4: { width: 3.6, y: 1.15, color: rgb('#D2D0CA'), snow: 0.7 },
  5: { width: 2.8, y: 1.1, color: rgb('#C9B58E'), snow: 0.8 },
  6: { width: 1.7, y: 1.05, color: rgb('#E3DCCB'), snow: 0.8 },
  7: { width: 5.4, y: 1.3, color: rgb('#9C9184'), snow: 0.5 },
  8: { width: 2.6, y: 0.98, color: rgb('#4FA3D1'), snow: 0.05 },
};

export const RAIL = 7;

/** Ebene Fläche in Höhe y, Vorderseite oben */
export function flat(builder: MeshBuilder, rings: readonly (readonly Point2[])[], y: number, color: Rgb, snow: number): void {
  const [outer, ...holes] = rings;
  if (outer === undefined || outer.length < 3) {
    return;
  }
  const { points, triangles } = triangulate(outer, holes);
  for (const [i, j, k] of triangles) {
    const a = points[i ?? 0] as Point2;
    const b = points[j ?? 0] as Point2;
    const c = points[k ?? 0] as Point2;
    builder.triUp([a[0], y, a[1]], [b[0], y, b[1]], [c[0], y, c[1]], color, snow);
  }
}

/** Band entlang eines Linienzugs mit runden Gelenken (Straßen, Bäche), wie band() im Entwurf */
export function band(builder: MeshBuilder, points: readonly Point2[], width: number, y: number, color: Rgb, snow: number): void {
  const r = width / 2;
  const segments = width > 5 ? 10 : 6;
  points.forEach(([x, z], index) => {
    if (width > 1) {
      for (let k = 0; k < segments; k++) {
        const a = (k / segments) * Math.PI * 2;
        const b = ((k + 1) / segments) * Math.PI * 2;
        builder.triUp([x, y, z], [x + Math.cos(b) * r, y, z + Math.sin(b) * r], [x + Math.cos(a) * r, y, z + Math.sin(a) * r], color, snow);
      }
    }
    if (index === 0) {
      return;
    }
    const [u, w] = points[index - 1] as Point2;
    const length = Math.hypot(x - u, z - w) || 1;
    const nx = (-(z - w) / length) * r;
    const nz = ((x - u) / length) * r;
    builder.quadUp([u + nx, y, w + nz], [x + nx, y, z + nz], [x - nx, y, z - nz], [u - nx, y, w - nz], color, snow);
  });
}

/** Zwei Schienen je Gleis, seitlich versetzt */
export function rails(builder: MeshBuilder, points: readonly Point2[]): void {
  const steel = rgb('#596073');
  for (const side of [-0.75, 0.75]) {
    const shifted = points.map(([x, z], k): Point2 => {
      const [a, b] = points[Math.max(0, k - 1)] as Point2;
      const [c, d] = points[Math.min(points.length - 1, k + 1)] as Point2;
      const length = Math.hypot(c - a, d - b) || 1;
      return [x - ((d - b) / length) * side, z + ((c - a) / length) * side];
    });
    band(builder, shifted, 0.3, 1.55, steel, 0.1);
  }
}

/** Höchster Punkt des Bodens unter einer Fläche: Ein Teich liegt waagerecht dort, nie unter dem Ufer */
function highestUnderArea(terrain: Terrain, rings: readonly (readonly Point2[])[]): number {
  const [outer, ...holes] = rings;
  if (outer === undefined || outer.length < 3) {
    return 0;
  }
  const { points, triangles } = triangulate(outer, holes);
  let high = -Infinity;
  for (const [i, j, k] of triangles) {
    high = Math.max(high, highestUnder(terrain, points[i ?? 0] as Point2, points[j ?? 0] as Point2, points[k ?? 0] as Point2));
  }
  return Number.isFinite(high) ? high : 0;
}

/** Spiegel der Wasserläufe aus dem geformten Gelände (groundModel.ts); ohne Läufe immer null */
function courseLevel(terrain: Terrain): (x: number, z: number) => number | null {
  const water = (terrain as Partial<Ground>).water ?? [];
  return water.length === 0 ? () => null : (x, z) => waterLevel({ water }, x, z, 3);
}

/**
 * Wasserfläche an einem Lauf (Fluss mit Ufern als Fläche): jede Ecke auf dem Spiegel des Laufs, so fällt sie mit ihm.
 * Liegt keine Ecke an einem Lauf (Teich, Becken), bleibt sie waagerecht über dem höchsten Boden darunter.
 */
function waterArea(builder: MeshBuilder, terrain: Terrain, rings: readonly (readonly Point2[])[], lift: number, color: Rgb, snow: number): void {
  const level = courseLevel(terrain);
  const [outer, ...holes] = rings;
  if (outer === undefined || outer.length < 3) {
    return;
  }
  if (!outer.some(([x, z]) => level(x, z) !== null)) {
    flat(builder, rings, highestUnderArea(terrain, rings) + lift, color, snow);
    return;
  }
  const { points, triangles } = triangulate(outer, holes);
  const at = (p: Point2): [number, number, number] => [p[0], (level(p[0], p[1]) ?? heightAt(terrain, p[0], p[1])) + lift, p[1]];
  for (const [i, j, k] of triangles) {
    builder.triUp(at(points[i ?? 0] as Point2), at(points[j ?? 0] as Point2), at(points[k ?? 0] as Point2), color, snow);
  }
}

/**
 * Flächen, Wege und Schienen einer Kachel. Mit terrain sind ground und steel DrapedBuilder, die alles auf den Boden
 * legen; Wasser kommt hier eigens: Teiche waagerecht, Flüsse und Bäche auf dem Spiegel ihres Laufs, nie bergauf.
 */
export function buildGround(tile: Tile, ground: MeshBuilder, water: MeshBuilder, steel: MeshBuilder, terrain: Terrain | null = null): void {
  for (const area of tile.areas) {
    const rings = area.rings.map(metres);
    const first = rings[0]?.[0] ?? [0, 0];
    const random = seeded(first[0], first[1]);
    const colors = AREA_COLORS[area.kind] ?? AREA_COLORS[2] ?? [];
    const wet = WATER.has(area.kind);
    // Gleiche Lage wie im Entwurf: jede Art ein paar Zentimeter über der vorigen, damit nichts flimmert
    const lift = 0.12 + area.kind * 0.06;
    const color = pick(random, colors);
    if (wet && terrain !== null) {
      waterArea(water, terrain, rings, lift, color, 0.1);
      continue;
    }
    flat(wet ? water : ground, rings, lift, color, wet ? 0.1 : area.kind === 4 ? 0.7 : 0.93);
  }
  // Über Unterführungen steht die Brücke (webgl/Bridges.ts): Gleisbett und Schienen der Kachel fehlen dort
  const bridges = terrain !== null && 'underpasses' in terrain ? (terrain as Ground).underpasses.map((u) => ({ x: u.x, z: u.z, r: u.span })) : [];
  for (const way of tile.ways) {
    const style = WAYS[way.kind];
    if (style === undefined) {
      continue;
    }
    const points = metres(way.line);
    const width = way.width > 0 ? way.width / 10 : style.width;
    if (way.kind === 8 && terrain !== null) {
      waterBand(water, terrain, points, width, style.y, style.color, style.snow, 5, courseLevel(terrain));
      continue;
    }
    if (way.kind === RAIL) {
      for (const part of outsideCircles(points, bridges)) {
        band(ground, part, width, style.y, style.color, style.snow);
        rails(steel, part);
      }
      continue;
    }
    band(way.kind === 8 ? water : ground, points, width, style.y, style.color, style.snow);
  }
}

/** Fläche eines Rings, für Tests und Auswahl */
export function ringArea(points: readonly Point2[]): number {
  return Math.abs(signedArea(points));
}
