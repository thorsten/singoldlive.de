import { rgb, type MeshBuilder, type Rgb, type Vec3 } from './meshBuilder';
import type { Point2 } from './polygon';

/**
 * Fenster als Reihen kleiner Flächen vor der Wand, wie fensterReihe() im Entwurf. Gezeichnet, nicht gemessen (siehe
 * /methodik). Ein Teil der Fenster ist nachts hell; welche, hängt fest am Ort.
 */
export interface WindowParts {
  /** Bleiben nachts dunkel */
  dark: MeshBuilder;
  /** Leuchten nachts */
  lit: MeshBuilder;
}

const GLASS: Rgb = rgb('#6C8CB0');
const WIDTH = 1.3;
const HEIGHT = 1.5;
const SPACING = 3.4;
const STOREY = 2.9;
/** Abstand vor der Wand, damit nichts flimmert */
const OFFSET = 0.1;
/** Anteil der Fenster, die fehlen (Wand, Tür, Treppenhaus) */
const GAPS = 0.12;
/** Anteil der übrigen Fenster, die nachts leuchten */
export const LIT_SHARE = 0.45;

/**
 * Eine Reihe von Fenstern auf der Strecke a–b, Stockwerk für Stockwerk von y0 bis y0 + height. outward ist die
 * waagrechte Richtung aus der Wand heraus (Länge 1).
 */
export function windowRow(
  parts: WindowParts,
  a: Point2,
  b: Point2,
  outward: Point2,
  y0: number,
  height: number,
  random: () => number,
): number {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const count = Math.min(60, Math.floor((length - 1.5) / SPACING));
  if (count < 1) {
    return 0;
  }
  const ux = (b[0] - a[0]) / length;
  const uz = (b[1] - a[1]) / length;
  const half = WIDTH / 2;
  let drawn = 0;
  for (let y = y0 + 1.3; y + 1.6 < y0 + height; y += STOREY) {
    for (let k = 0; k < count; k++) {
      if (random() < GAPS) {
        continue;
      }
      const m = ((k + 0.5) * length) / count;
      const px = a[0] + ux * m + outward[0] * OFFSET;
      const pz = a[1] + uz * m + outward[1] * OFFSET;
      const inside: Vec3 = [px - outward[0], y + HEIGHT / 2, pz - outward[1]];
      const builder = random() < LIT_SHARE ? parts.lit : parts.dark;
      builder.quadOut(
        [px - ux * half, y, pz - uz * half],
        [px + ux * half, y, pz + uz * half],
        [px + ux * half, y + HEIGHT, pz + uz * half],
        [px - ux * half, y + HEIGHT, pz - uz * half],
        inside,
        GLASS,
      );
      drawn += 1;
    }
  }
  return drawn;
}

/**
 * Fenster auf einer amtlichen Wandfläche (LoD2): eine Reihe bis zur Traufe, bei hohen Giebeln eine kurze Reihe darin.
 * n ist die Normale der Wand nach außen.
 */
export function lod2WallWindows(parts: WindowParts, points: readonly Vec3[], n: Vec3, area: number, random: () => number): void {
  if (area < 8) {
    return;
  }
  const horizontal = Math.hypot(n[0], n[2]);
  if (horizontal < 0.5) {
    return;
  }
  const outward: Point2 = [n[0] / horizontal, n[2] / horizontal];
  const ys = points.map((p) => p[1]);
  const y0 = Math.min(...ys);
  const y1 = Math.max(...ys);
  const eave = Math.min(...ys.filter((y) => y > y0 + 1));
  // Entlang der Wand, so dass außen rechts liegt
  const along: Point2 = [-outward[1], outward[0]];
  const bottom = points
    .filter((p) => p[1] < y0 + 0.3)
    .map((p) => ({ s: p[0] * along[0] + p[2] * along[1], p: [p[0], p[2]] as Point2 }))
    .sort((x, y) => x.s - y.s);
  const first = bottom[0];
  const last = bottom.at(-1);
  if (first === undefined || last === undefined || !Number.isFinite(eave)) {
    return;
  }
  const a = first.p;
  const b = last.p;
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (length < 2.6) {
    return;
  }
  if (eave - y0 > 2.3) {
    windowRow(parts, a, b, outward, y0, eave - y0 + 0.4, random);
  }
  if (y1 - eave > 2.9 && length > 6) {
    const mx = (a[0] + b[0]) / 2;
    const mz = (a[1] + b[1]) / 2;
    const ex = ((b[0] - a[0]) / length) * 2.6;
    const ez = ((b[1] - a[1]) / length) * 2.6;
    windowRow(parts, [mx - ex, mz - ez], [mx + ex, mz + ez], outward, eave - 0.9, 3.1, random);
  }
}
