/**
 * „Wann habe ich Sonne?“ für eine Stelle und einen Tag, rein und ohne WebGL: Der Tag in Europe/Berlin (mit Sommer- und
 * Winterzeit) zerfällt in Abschnitte von fünf Minuten; aus der Mitte jedes Abschnitts geht ein Strahl von der Stelle
 * zur Sonne (engine/sun.ts, dieselbe Rechnung wie das Licht der Stadt). Drei Zustände bei Tag: Sonne, hinter Bäumen,
 * Schatten. „Hinter Bäumen“ steht für sich, weil die Kronenbreite geschätzt ist und die Daten nicht sagen, ob ein Baum
 * im Winter Laub trägt. Steht ein Haus oder der Boden im Weg, ist es Schatten, auch wenn davor noch ein Baum steht.
 */
import { ORIGIN } from '../geo';
import { addDays, berlinInstant, type CivilDate } from '../../hours/berlinTime';
import { sunDirection } from '../sun';
import type { Terrain } from '../terrain';
import type { ManifestTile } from '../tilePlan';
import { hitsGround, hitsSolid, hitsTrees, type Vec } from './cast';
import { walk } from './grid';
import type { TileObstacles } from './obstacles';

export const SLOT_MINUTES = 5;
const SLOT_MS = SLOT_MINUTES * 60_000;

/** Zustand eines Abschnitts */
export const NIGHT = 0;
export const SUN = 1;
export const TREES = 2;
export const SHADE = 3;
export type SunState = typeof NIGHT | typeof SUN | typeof TREES | typeof SHADE;

/** Die gewählte Stelle: Punkt auf Boden, Wand oder Dach (Meter der Stadt) und die Richtung, in die die Fläche zeigt */
export interface Spot {
  x: number;
  y: number;
  z: number;
  normal: { x: number; y: number; z: number };
  kind: 'ground' | 'wall' | 'roof';
}

/** So hoch über dem Boden beginnt der Strahl (etwa Sitzhöhe bis Bauch), Meter */
export const ABOVE_GROUND = 1;
/** So weit vor Wand oder Dach beginnt der Strahl, Meter */
export const BEFORE_SURFACE = 0.3;

/**
 * So weit reicht ein Strahl in der Ebene höchstens, Meter: zwei Kacheln. Ein 12 m hohes Haus wirft seinen Schatten erst
 * bei einer Sonne unter 0,9° so weit; was 60 m über die Stelle ragt, unter 4,3°. Weiter entfernte Häuser und Bäume
 * zählen nicht; das Gelände zählt bis an den Rand seines Rasters.
 */
export const REACH = 800;
/**
 * Höher ragt in der Stadt nichts (Meter über der Basis des Geländes): Darüber endet jeder Strahl, steht die Sonne hoch,
 * also schon nach wenigen Metern. Das höchste Dach liegt bei 71,6 m, der höchste Baum bei 40,6 m; geprüft gegen die
 * echten Kacheln (city.test.ts).
 */
export const SCENE_TOP = 80;
/** Kacheln zählen mit, wenn der Strahl ihnen so nahe kommt: Häuser ragen über den Rand ihrer Kachel, Meter */
export const TILE_MARGIN = 60;
/**
 * Rand der Stadt: Verlässt ein freier Strahl die bekannten Kacheln, bevor er so hoch über der Stelle ist (Meter), könnte
 * dahinter ein gewöhnliches Haus oder ein Baum Schatten werfen, den die Seite nicht kennt.
 */
export const EDGE_HEIGHT = 12;
const TILE = 400;

/** Wo der Strahl beginnt */
export function spotOrigin(spot: Spot): Vec {
  if (spot.kind === 'ground') {
    return [spot.x, spot.y + ABOVE_GROUND, spot.z];
  }
  return [spot.x + spot.normal.x * BEFORE_SURFACE, spot.y + spot.normal.y * BEFORE_SURFACE, spot.z + spot.normal.z * BEFORE_SURFACE];
}

/** Beginn des Tags in Berlin (Epoche in ms) und Zahl seiner Abschnitte: 288, am Tag der Zeitumstellung 276 oder 300 */
export function daySlots(date: CivilDate): { start: number; count: number } {
  const start = berlinInstant(date, 0, new Date(0)).getTime();
  const end = berlinInstant(addDays(date, 1), 0, new Date(0)).getTime();
  return { start, count: Math.round((end - start) / SLOT_MS) };
}

/** Mitte des Abschnitts k: Für sie gilt der Zustand des ganzen Abschnitts */
export function slotTime(start: number, k: number): Date {
  return new Date(start + (k + 0.5) * SLOT_MS);
}

/** Richtung zur Sonne (Länge 1) oder null, wenn sie nicht über dem Horizont steht */
export function sunRay(time: Date): Vec | null {
  const d = sunDirection(time, ORIGIN.lat, ORIGIN.lon);
  return d.y > 0 ? [d.x, d.y, d.z] : null;
}

/** Länge des Strahls: bis über alles hinaus, was in der Stadt steht, höchstens REACH in der Ebene */
export function rayLength(origin: Vec, d: Vec): number {
  const flat = Math.hypot(d[0], d[2]);
  return Math.min(flat < 1e-9 ? Infinity : REACH / flat, Math.max(0, SCENE_TOP - origin[1]) / d[1]);
}

export interface Scene {
  ground: Terrain | null;
  tiles: readonly TileObstacles[];
}

/** Zustand der Stelle zu einem Zeitpunkt */
export function sunState(scene: Scene, spot: Spot, time: Date): SunState {
  const d = sunRay(time);
  if (d === null) {
    return NIGHT;
  }
  // Wand und Dach: Die Sonne steht hinter der Fläche
  if (spot.kind !== 'ground' && d[0] * spot.normal.x + d[1] * spot.normal.y + d[2] * spot.normal.z <= 0) {
    return SHADE;
  }
  const origin = spotOrigin(spot);
  const length = rayLength(origin, d);
  if (hitsGround(scene.ground, origin, d, Infinity)) {
    return SHADE;
  }
  for (const tile of scene.tiles) {
    if (tile.solids !== null && hitsSolid(tile.solids, origin, d, length)) {
      return SHADE;
    }
  }
  for (const tile of scene.tiles) {
    if (tile.trees !== null && hitsTrees(tile.trees, origin, d, length)) {
      return TREES;
    }
  }
  return SUN;
}

export interface SunDay {
  /** Beginn des Tags in Berlin, Epoche in ms */
  start: number;
  /** Zustand je Abschnitt von SLOT_MINUTES */
  slots: Uint8Array;
}

/** Alle Abschnitte eines Tags */
export function sunDay(scene: Scene, spot: Spot, date: CivilDate): SunDay {
  const { start, count } = daySlots(date);
  const slots = new Uint8Array(count);
  for (let k = 0; k < count; k++) {
    slots[k] = sunState(scene, spot, slotTime(start, k));
  }
  return { start, slots };
}

/** Alle Strahlen eines Tags: Beginn und Richtung, nur bei Sonne über dem Horizont */
function dayRays(spot: Spot, date: CivilDate): { k: number; origin: Vec; d: Vec; length: number }[] {
  const { start, count } = daySlots(date);
  const origin = spotOrigin(spot);
  const rays: { k: number; origin: Vec; d: Vec; length: number }[] = [];
  for (let k = 0; k < count; k++) {
    const d = sunRay(slotTime(start, k));
    if (d !== null) {
      rays.push({ k, origin, d, length: rayLength(origin, d) });
    }
  }
  return rays;
}

/** Schneidet die Strecke von (ox, oz) in Richtung (dx, dz) bis t das Rechteck? */
function crosses(ox: number, oz: number, dx: number, dz: number, t: number, x0: number, z0: number, x1: number, z1: number): boolean {
  let a = 0;
  let b = t;
  for (const [o, d, low, high] of [
    [ox, dx, x0, x1],
    [oz, dz, z0, z1],
  ] as const) {
    if (d === 0) {
      if (o < low || o > high) {
        return false;
      }
      continue;
    }
    const p = (low - o) / d;
    const q = (high - o) / d;
    a = Math.max(a, Math.min(p, q));
    b = Math.min(b, Math.max(p, q));
  }
  return a <= b;
}

/**
 * Kacheln, deren Häuser und Bäume an diesem Tag im Weg stehen können: alle, denen ein Strahl des Tags näher kommt als
 * TILE_MARGIN, auch wenn sie gerade nicht im Bild sind. Im Winter sind das mehr, die Schatten sind dann lang.
 */
export function neededTiles(spot: Spot, date: CivilDate, tiles: readonly ManifestTile[]): ManifestTile[] {
  const rays = dayRays(spot, date);
  return tiles.filter(({ bounds: [x0, z0, x1, z1] }) =>
    rays.some(({ origin, d, length }) => crosses(origin[0], origin[2], d[0], d[2], length, x0 - TILE_MARGIN, z0 - TILE_MARGIN, x1 + TILE_MARGIN, z1 + TILE_MARGIN)),
  );
}

/**
 * Liegt die Stelle am Rand der gebauten Stadt? Ja, wenn ein Strahl, den nichts Bekanntes aufhält (Sonne oder hinter
 * Bäumen), die Kacheln der Stadt verlässt, solange er noch tiefer als EDGE_HEIGHT über der Stelle liegt.
 */
export function atEdge(spot: Spot, date: CivilDate, day: SunDay, tiles: readonly ManifestTile[]): boolean {
  const known = new Set(tiles.map((tile) => `${tile.i},${tile.j}`));
  // Ein Raster aus Kacheln um die Stelle, weit genug für jeden Strahl
  const reach = Math.ceil(REACH / TILE) + 1;
  const i0 = Math.floor(spot.x / TILE) - reach;
  const j0 = Math.floor(spot.z / TILE) - reach;
  const frame = { x0: i0 * TILE, z0: j0 * TILE, cell: TILE, nx: reach * 2 + 1, nz: reach * 2 + 1 };
  return dayRays(spot, date).some(({ k, origin, d, length }) => {
    const state = day.slots[k];
    if (state !== SUN && state !== TREES) {
      return false;
    }
    const low = Math.min(length, EDGE_HEIGHT / d[1]);
    return walk(frame, origin[0], origin[2], d[0], d[2], low, (cell) => !known.has(`${i0 + (cell % frame.nx)},${j0 + Math.floor(cell / frame.nx)}`));
  });
}
