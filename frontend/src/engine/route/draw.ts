/**
 * Was die Engine für eine Route zeichnet, rein gerechnet: das helle Band knapp über den Wegen (in Unterführungen
 * gestrichelt), der Blick, in dem die ganze Route liegt, und wo die kleine Figur gerade läuft.
 */
import type { View } from '../camera';
import { Route as Line } from '../trains';
import type { RoutePoint } from './router';

/**
 * Breite des Bands in Metern und Höhe über dem Boden. Die Höhe liegt über der höchsten Straße (Hauptstraße 1,4 m, WAYS in
 * geometry/ground.ts): Darunter verdeckte die Fahrbahn das Band aus der Nähe, und es blieb nur der Rand daneben sichtbar.
 */
export const BAND_WIDTH = 6;
export const BAND_LIFT = 1.6;
/** Strich und Lücke in Unterführungen (Meter) */
export const DASH = 4;
export const GAP = 3;

export type HeightAt = (x: number, z: number) => number;

/** Dreiecke (je 3 Ecken x, y, z) des Bands, getrennt in durchgehend und gestrichelt */
export interface Band {
  solid: Float32Array;
  dashed: Float32Array;
}

function quad(out: number[], ax: number, az: number, bx: number, bz: number, height: HeightAt): void {
  const length = Math.hypot(bx - ax, bz - az);
  if (length < 1e-6) {
    return;
  }
  const nx = (-(bz - az) / length) * (BAND_WIDTH / 2);
  const nz = ((bx - ax) / length) * (BAND_WIDTH / 2);
  const ya = height(ax, az) + BAND_LIFT;
  const yb = height(bx, bz) + BAND_LIFT;
  // Zwei Dreiecke mit der Normale nach oben (y), sonst lässt three.js die Rückseite weg
  out.push(ax - nx, ya, az - nz, bx + nx, yb, bz + nz, bx - nx, yb, bz - nz);
  out.push(ax - nx, ya, az - nz, ax + nx, ya, az + nz, bx + nx, yb, bz + nz);
}

/**
 * Band entlang der Punkte; lange Stücke werden alle 8 m unterteilt, damit es dem Gelände folgt. Ohne Gelände liegt
 * der Boden bei 0.
 */
export function routeBand(points: readonly RoutePoint[], height: HeightAt = () => 0, step = 8): Band {
  const solid: number[] = [];
  const dashed: number[] = [];
  for (let k = 0; k < points.length - 1; k++) {
    const a = points[k] as RoutePoint;
    const b = points[k + 1] as RoutePoint;
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    if (a.tunnel) {
      for (let s = 0; s < length; s += DASH + GAP) {
        const t0 = s / length;
        const t1 = Math.min(1, (s + DASH) / length);
        quad(dashed, a.x + (b.x - a.x) * t0, a.z + (b.z - a.z) * t0, a.x + (b.x - a.x) * t1, a.z + (b.z - a.z) * t1, height);
      }
      continue;
    }
    const parts = Math.max(1, Math.ceil(length / step));
    for (let p = 0; p < parts; p++) {
      const t0 = p / parts;
      const t1 = (p + 1) / parts;
      quad(solid, a.x + (b.x - a.x) * t0, a.z + (b.z - a.z) * t0, a.x + (b.x - a.x) * t1, a.z + (b.z - a.z) * t1, height);
    }
  }
  return { solid: Float32Array.from(solid), dashed: Float32Array.from(dashed) };
}

/** Senkrechter Öffnungswinkel der Kamera in Grad (Engine.ts) */
const FOV = 30;

/**
 * Blick, in dem die ganze Route liegt: von Süden, schräg von oben, mit Rand. panel: wo die Tafel das Bild verdeckt
 * (am Rechner links etwa ein Drittel, am Telefon oben etwa zwei Fünftel); die Route rückt in den freien Teil.
 */
export function routeView(points: readonly { x: number; z: number }[], aspect: number, panel: 'left' | 'top' | null = null): View {
  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  for (const p of points) {
    x0 = Math.min(x0, p.x);
    x1 = Math.max(x1, p.x);
    z0 = Math.min(z0, p.z);
    z1 = Math.max(z1, p.z);
  }
  if (!Number.isFinite(x0)) {
    return { x: 0, y: 0, z: 0, distance: 1000, azimuth: 14, elevation: 50 };
  }
  const elevation = 52;
  const half = Math.tan(((FOV / 2) * Math.PI) / 180);
  // Höhe des Bilds deckt die Tiefe (verkürzt durch den Blickwinkel), die Breite die Ost-West-Ausdehnung. Schmale
  // Fenster rückt flyTo selbst weiter weg (camera.ts, fitDistance)
  const depth = (z1 - z0) * Math.sin((elevation * Math.PI) / 180) + 40;
  const width = x1 - x0 + 40;
  const covered = panel === 'left' ? 0.34 : panel === 'top' ? 0.4 : 0;
  const fit = Math.max(depth, width / Math.max(1, aspect)) * 1.25;
  const distance = Math.max(120, fit / (1 - covered) / (2 * half));
  // Sichtbare Breite und Tiefe am Blickpunkt; der Blickpunkt rückt um die halbe verdeckte Fläche zur Tafel hin
  const spanX = 2 * distance * half * Math.max(1, aspect);
  const spanZ = (2 * distance * half) / Math.sin((elevation * Math.PI) / 180);
  const x = (x0 + x1) / 2 - (panel === 'left' ? (spanX * covered) / 2 : 0);
  const z = (z0 + z1) / 2 - (panel === 'top' ? (spanZ * covered) / 2 : 0);
  return { x, y: 0, z, distance, azimuth: 0, elevation };
}

/** Sekunden, die die Figur für die ganze Strecke braucht: zügig, aber zu sehen */
export function walkerSeconds(length: number): number {
  return Math.min(9, Math.max(3, length / 250));
}

/** Lage der Figur nach t Sekunden; null, wenn sie angekommen ist (danach ruht das Bild) */
export function walkerAt(points: readonly { x: number; z: number }[], t: number, height: HeightAt = () => 0): { x: number; y: number; z: number; angle: number } | null {
  const line = new Line(points.map((p) => [p.x, p.z] as const));
  const seconds = walkerSeconds(line.length);
  if (t > seconds || line.length === 0) {
    return null;
  }
  const at = line.pointAt((Math.max(0, t) / seconds) * line.length);
  return { x: at.x, y: height(at.x, at.z), z: at.z, angle: at.angle };
}
