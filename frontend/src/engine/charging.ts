import { toCity } from './geo';

/**
 * Ladesäulen nach docs/PLAN.md 5.4, rein und ohne WebGL: Grün mindestens ein Punkt frei, Rot alle belegt, Grau kein
 * Status. Sind die Daten veraltet (5.1), sind alle grau. Zur Farbe kommt ein Wort, damit sie nie das einzige Merkmal ist.
 */

/** Was die Engine von einem Standort braucht (Teil von ChargingSite aus /api/live) */
export interface ChargingInput {
  id: string;
  lon: number;
  lat: number;
  state: 'free' | 'occupied' | 'unknown';
}

export type ChargingState = ChargingInput['state'];

export interface ChargingMarker {
  id: string;
  x: number;
  z: number;
  state: ChargingState;
  /** Farbe des Kopfes (sRGB) */
  color: string;
  /** Wort auf dem Schild */
  word: string;
  /** Ein Auto steht davor (Punkt belegt) */
  car: boolean;
}

export const CHARGING_LOOK: Record<ChargingState, { color: string; word: string }> = {
  free: { color: '#3BA55C', word: 'frei' },
  occupied: { color: '#C93A32', word: 'belegt' },
  unknown: { color: '#9AA0AC', word: 'kein Status' },
};

export function chargingMarkers(sites: readonly ChargingInput[], stale: boolean): ChargingMarker[] {
  return sites
    .filter((site) => Number.isFinite(site.lon) && Number.isFinite(site.lat))
    .map((site) => {
      const state: ChargingState = stale ? 'unknown' : site.state;
      const { x, z } = toCity(site.lon, site.lat);
      return { id: site.id, x, z, state, ...CHARGING_LOOK[state], car: state === 'occupied' };
    })
    .sort((a, b) => a.id.localeCompare(b.id));
}

/**
 * Größe der Stecknadel über einer Ladesäule: In der Übersicht ist die Säule (1 × 4 m) nicht zu sehen, deshalb wächst
 * mit dem Abstand der Kamera eine Nadel mit farbigem Kopf darüber. 0 in der Nähe (bis 300 m, dort stehen Säule und
 * Schild), höchstens 6 (ab 1 800 m).
 */
export function pinScale(distance: number): number {
  return Math.max(0, Math.min(6, (distance - 300) / 250));
}
