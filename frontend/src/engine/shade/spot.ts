/**
 * Aus einem Treffer in der Stadt (Punkt, Richtung der Fläche, Blickrichtung) wird die Stelle für „Wann habe ich
 * Sonne?“. Rein; die Engine liefert nur den Treffer.
 */
import type { Spot } from './day';

type Vector = { x: number; y: number; z: number };

/** Flächen, die steiler stehen (Anteil der Normalen nach oben kleiner), sind Wände */
export const WALL_BELOW = 0.3;

/**
 * building: Der Treffer liegt auf Wand oder Dach eines Gebäudes; sonst auf dem Boden (auch Bahnsteige zählen als
 * Boden, auf ihnen steht man). Die Richtung der Fläche zeigt immer zum Betrachter, auf die Seite, die angetippt wurde.
 */
export function spotFromHit(point: Vector, normal: Vector, view: Vector, building: boolean): Spot {
  const round = (value: number) => Math.round(value * 100) / 100;
  const at = { x: round(point.x), y: round(point.y), z: round(point.z) };
  if (!building) {
    return { ...at, normal: { x: 0, y: 1, z: 0 }, kind: 'ground' };
  }
  const length = Math.hypot(normal.x, normal.y, normal.z) || 1;
  const facing = normal.x * view.x + normal.y * view.y + normal.z * view.z > 0 ? -1 / length : 1 / length;
  const n = { x: normal.x * facing, y: normal.y * facing, z: normal.z * facing };
  return { ...at, normal: n, kind: n.y < WALL_BELOW ? 'wall' : 'roof' };
}

/** „an einer Wand“, „auf einem Dach“, „am Boden“ für die Karte */
export const SPOT_LABEL: Record<Spot['kind'], string> = { ground: 'am Boden', wall: 'an einer Wand', roof: 'auf einem Dach' };
