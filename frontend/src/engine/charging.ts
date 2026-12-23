import { toCity } from './geo';

/**
 * Ladesäulen nach docs/PLAN.md 5.4, rein und ohne WebGL: Grün mindestens ein Punkt frei, Rot alle belegt, Grau kein
 * Status. Sind die Daten veraltet (5.1), sind alle grau. Zur Farbe kommt ein Wort oder eine Form, damit sie nie das
 * einzige Merkmal ist.
 */

/** Was die Engine von einem Standort braucht (Teil von ChargingSite aus /api/live) */
export interface ChargingInput {
  id: string;
  /** Name des Standorts (Straße), für das Zeichen in der Übersicht */
  name?: string | null;
  lon: number;
  lat: number;
  state: 'free' | 'occupied' | 'unknown';
}

export type ChargingState = ChargingInput['state'];

export interface ChargingMarker {
  id: string;
  /** „Ladesäule Musterstraße 1: frei“, ohne Namen „Ladesäule: frei“ */
  title: string;
  x: number;
  /** Boden am Standort (groundModel.ts); Säule, Auto und Schild stehen darauf */
  y: number;
  z: number;
  state: ChargingState;
  /** Farbe des Kopfes (sRGB) */
  color: string;
  /** Wort auf dem Schild */
  word: string;
  /** Form des Zeichens in der Übersicht, damit die Farbe nicht das einzige Merkmal ist */
  shape: ChargingShape;
  /** Ein Auto steht davor (Punkt belegt) */
  car: boolean;
}

/** Wie in der Textfassung (components/live/ChargingList.tsx): Kreis frei, Quadrat belegt, Ring kein Status */
export type ChargingShape = 'circle' | 'square' | 'ring';

export const CHARGING_LOOK: Record<ChargingState, { color: string; word: string; shape: ChargingShape }> = {
  free: { color: '#3BA55C', word: 'frei', shape: 'circle' },
  occupied: { color: '#C93A32', word: 'belegt', shape: 'square' },
  unknown: { color: '#9AA0AC', word: 'kein Status', shape: 'ring' },
};

export function chargingMarkers(sites: readonly ChargingInput[], stale: boolean, height: (x: number, z: number) => number = () => 0): ChargingMarker[] {
  return sites
    .filter((site) => Number.isFinite(site.lon) && Number.isFinite(site.lat))
    .map((site) => {
      const state: ChargingState = stale ? 'unknown' : site.state;
      const { x, z } = toCity(site.lon, site.lat);
      const look = CHARGING_LOOK[state];
      const title = site.name == null || site.name === '' ? `Ladesäule: ${look.word}` : `Ladesäule ${site.name}: ${look.word}`;
      return { id: site.id, title, x, y: height(x, z), z, state, ...look, car: state === 'occupied' };
    })
    .sort((a, b) => a.id.localeCompare(b.id));
}

/** Schild und Zeichen über dem Boden der Säule (Meter) */
export const LABEL_LIFT = 7.5;
export const DOT_LIFT = 6;

/** Bis zu diesem Abstand der Kamera steht das Wort an der Säule, darüber ein kleines Zeichen */
export const LABEL_DISTANCE = 450;

/**
 * Was über einer Ladesäule steht: in der Nähe das Schild mit dem Wort, aus der Ferne ein kleines Zeichen in der Farbe
 * des Kopfes. Beide sind gleich groß, egal wie weit die Kamera weg ist, und beide lassen sich anklicken. Die Säule
 * selbst (1 × 4 m) ist in der Übersicht nicht zu sehen.
 */
export function chargingSign(distance: number): 'label' | 'dot' {
  return distance < LABEL_DISTANCE ? 'label' : 'dot';
}
