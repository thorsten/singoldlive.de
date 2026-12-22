import { PLACES, type View } from './camera';

/**
 * Ortsschilder in der Stadt wie im Entwurf (starter/stadt.js): Name, Punkt über dem Ort, Flugziel und bis zu welchem
 * Abstand der Kamera das Schild steht. Nur Namen öffentlicher Orte, keine Marken oder Wappen.
 */
export interface Landmark {
  name: string;
  x: number;
  y: number;
  z: number;
  view: View;
  /** Bis zu diesem Abstand der Kamera (Meter) ist das Schild zu sehen */
  reach: number;
}

export const LANDMARKS: readonly Landmark[] = [
  { name: 'St. Michael', x: -326.5, y: 72, z: -13, view: PLACES.sky, reach: 9000 },
  { name: 'Bahnhof', x: 401, y: 17, z: 4, view: PLACES.station, reach: 9000 },
  { name: 'Wasserturm', x: -154, y: 47, z: -175, view: { x: -154, y: 14, z: -175, distance: 190, azimuth: 40, elevation: 24 }, reach: 3200 },
  { name: 'Rathaus', x: -337, y: 18, z: -637, view: { x: -337, y: 5, z: -637, distance: 190, azimuth: 20, elevation: 30 }, reach: 3200 },
  { name: 'Freibad', x: -820, y: 8, z: 680, view: { x: -815, y: 0, z: 690, distance: 260, azimuth: 10, elevation: 38 }, reach: 3200 },
  { name: 'TSV-Sportgelände', x: -1227, y: 10, z: -328, view: { x: -1235, y: 0, z: -380, distance: 430, azimuth: 15, elevation: 36 }, reach: 3200 },
  { name: 'Singold', x: -540, y: 4, z: -8, view: { x: -575, y: 0, z: 10, distance: 290, azimuth: -38, elevation: 32 }, reach: 3200 },
];

/** Steht das Schild bei dieser Kameraposition? */
export function landmarkVisible(landmark: Pick<Landmark, 'x' | 'y' | 'z' | 'reach'>, camera: { x: number; y: number; z: number }): boolean {
  return Math.hypot(camera.x - landmark.x, camera.y - landmark.y, camera.z - landmark.z) <= landmark.reach;
}
