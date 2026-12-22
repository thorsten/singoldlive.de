/**
 * Umrechnung zwischen Länge/Breite und den Metern der Stadt (scripts/city/FORMAT.md): Nullpunkt 48,1785 N, 10,7625 E,
 * x nach Osten, z nach Süden. Wie im Entwurf und in der Datenaufbereitung, damit Live-Daten (Ladesäulen, Anlagen) genau
 * auf den Kacheln liegen.
 */
export const ORIGIN = { lat: 48.1785, lon: 10.7625 } as const;

const KX = 111_320 * Math.cos((ORIGIN.lat * Math.PI) / 180);
const KZ = 110_574;

export function toCity(lon: number, lat: number): { x: number; z: number } {
  return { x: (lon - ORIGIN.lon) * KX, z: (ORIGIN.lat - lat) * KZ };
}

export function toLonLat(x: number, z: number): { lon: number; lat: number } {
  return { lon: ORIGIN.lon + x / KX, lat: ORIGIN.lat - z / KZ };
}

/** Kachel (i, j) eines Punkts in Metern, 400 m Kantenlänge */
export function tileOf(x: number, z: number): { i: number; j: number } {
  return { i: Math.floor(x / 400), j: Math.floor(z / 400) };
}
