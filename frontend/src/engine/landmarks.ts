import { houseView, PLACES, type View } from './camera';
import { RANK } from './signLayout';

/**
 * Ortsschilder in der Stadt wie im Entwurf (starter/stadt.js): Name, Punkt über dem Ort, Flugziel und bis zu welchem
 * Abstand der Kamera das Schild steht. Keine Logos oder Wappen. Dazu kommen benannte Orte aus OpenStreetMap
 * (places-osm.json: Supermärkte, Schulen, Bäder, Sporthallen, Spielplätze) mit ihrem Namen als Text, siehe placeLandmarks().
 */
export interface Landmark {
  name: string;
  x: number;
  /** Höhe des Schilds über dem Boden; in der Szene steht es bei onGround() */
  y: number;
  z: number;
  view: View;
  /** Bis zu diesem Abstand der Kamera (Meter) ist das Schild zu sehen */
  reach: number;
  /** Rang beim Setzen der Schilder (signLayout.ts, RANK): Was keinen Platz hat, weicht dem höheren Rang */
  rank: number;
  /** Nur Orte aus places-osm.json: Nummer des Eintrags (ab 0), auf die pois-osm.json im Feld place zeigt */
  place?: number;
}

export const LANDMARKS: readonly Landmark[] = [
  { name: 'St. Michael', x: -326.5, y: 72, z: -13, view: PLACES.sky, reach: 9000, rank: RANK.centre },
  { name: 'Bahnhof', x: 401, y: 17, z: 4, view: PLACES.station, reach: 9000, rank: RANK.centre },
  { name: 'Wasserturm', x: -154, y: 47, z: -175, view: { x: -154, y: 14, z: -175, distance: 190, azimuth: 40, elevation: 24 }, reach: 3200, rank: RANK.town },
  { name: 'Rathaus', x: -337, y: 18, z: -637, view: { x: -337, y: 5, z: -637, distance: 190, azimuth: 20, elevation: 30 }, reach: 3200, rank: RANK.town },
  { name: 'TSV-Sportgelände', x: -1227, y: 10, z: -328, view: { x: -1235, y: 0, z: -380, distance: 430, azimuth: 15, elevation: 36 }, reach: 3200, rank: RANK.town },
  { name: 'Singold', x: -540, y: 4, z: -8, view: { x: -575, y: 0, z: 10, distance: 290, azimuth: -38, elevation: 32 }, reach: 3200, rank: RANK.town },
];

/** Höhe des Schilds „Mein Haus“ über dem Boden */
export const HOME_HEIGHT = 16;

/** Punkt des Schilds in der Szene: y über dem Boden am Ort (height, groundModel.ts) */
export function signPosition(landmark: Pick<Landmark, 'x' | 'y' | 'z'>, height: (x: number, z: number) => number): { x: number; y: number; z: number } {
  return { x: landmark.x, y: landmark.y + height(landmark.x, landmark.z), z: landmark.z };
}

/** Steht das Schild bei dieser Kameraposition? */
export function landmarkVisible(landmark: Pick<Landmark, 'x' | 'y' | 'z' | 'reach'>, camera: { x: number; y: number; z: number }): boolean {
  return Math.hypot(camera.x - landmark.x, camera.y - landmark.y, camera.z - landmark.z) <= landmark.reach;
}

/** places-osm.json, wie scripts/city/FORMAT.md sie beschreibt */
export interface PlacesFile {
  entries?: unknown;
}

/** Bis zu diesem Abstand der Kamera stehen die Schilder der Orte aus OpenStreetMap: nah genug, dass die Übersicht frei bleibt */
export const PLACE_REACH = 1600;
/** Höhe des Schilds über dem Boden; die Höhe des Gebäudes steht nicht in der Datei */
const PLACE_HEIGHT = 16;
/** Bäder liegen flach und sind groß: Schild tiefer, Blick von weiter weg (wie das Freibad im Entwurf) */
const POOL = { height: 8, distance: 260 } as const;
/** Spielplätze sind klein und viele: Schild tief und erst aus der Nähe, damit das Viertel nicht zugeschildert ist */
export const PLAYGROUND = { height: 8, reach: 800, name: 'Spielplatz' } as const;

/**
 * Schilder aus places-osm.json: Name unverändert, Lage aus der Datei (Dezimeter), Flugziel wie bei einem Haus. Einträge,
 * die nicht der Form [Art, Name, x, z] entsprechen, fallen weg; ein Ort, dessen Name schon auf einem festen Schild steht,
 * ebenso. Ein Spielplatz ohne Namen in OpenStreetMap trägt die Art als Aufschrift: „Spielplatz“.
 */
export function placeLandmarks(file: PlacesFile | null | undefined): Landmark[] {
  const taken = new Set(LANDMARKS.map((landmark) => landmark.name));
  const result: Landmark[] = [];
  const list = Array.isArray(file?.entries) ? (file.entries as unknown[]) : [];
  for (const [index, entry] of list.entries()) {
    if (!Array.isArray(entry)) {
      continue;
    }
    const [kind, mapped, x, z] = entry as unknown[];
    const playground = kind === 'playground';
    const name = playground && mapped === '' ? PLAYGROUND.name : mapped;
    if (typeof kind !== 'string' || typeof name !== 'string' || name === '' || typeof x !== 'number' || typeof z !== 'number' || taken.has(name)) {
      continue;
    }
    const pool = kind === 'pool';
    const view = houseView(x / 10, z / 10);
    result.push({
      name,
      x: x / 10,
      y: pool ? POOL.height : playground ? PLAYGROUND.height : PLACE_HEIGHT,
      z: z / 10,
      view: pool ? { ...view, distance: POOL.distance } : view,
      reach: playground ? PLAYGROUND.reach : PLACE_REACH,
      rank: playground ? RANK.playground : kind === 'supermarket' ? RANK.supermarket : RANK.public,
      place: index,
    });
  }
  return result;
}
