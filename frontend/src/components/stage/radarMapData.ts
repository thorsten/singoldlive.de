/**
 * Die Radarkarte in der Ansicht „Himmel“ als Rechnung: Flächen je Stufe, Orte auf der Karte und derselbe Inhalt als
 * Satz, damit niemand die Karte sehen muss. Gezeichnet wird in RadarMap.tsx.
 */
import { gridPosition, type RadarField, type RadarFrame } from '../../engine/radar';
import { ORIGIN } from '../../engine/geo';

/**
 * Farben der Stufen 1 bis 7: ein Blauton, von dunkel (schwach) nach hell (stark), auf der dunklen Tafel. Die Stufen
 * unterscheiden sich allein in der Helligkeit und bleiben so auch ohne Farbsehen in ihrer Reihenfolge lesbar.
 */
export const LEVEL_COLORS = ['#1757ac', '#2370cd', '#338ced', '#6aabf1', '#9dc8f7', '#cce3fd', '#f4f9ff'] as const;

/** Orte zur Orientierung: Rathausplatz Augsburg und Hauptplatz Landsberg am Lech, auf einen Kilometer genau */
export const MAP_PLACES = [
  { name: 'Augsburg', lon: 10.898, lat: 48.369 },
  { name: 'Landsberg am Lech', lon: 10.877, lat: 48.05 },
] as const;

/**
 * Je Stufe 1 bis 7 ein SVG-Pfad aus waagerechten Streifen (Zellen gleicher Stufe nebeneinander), in Zellen: 0/0 ist die
 * Ecke Nordwest. Leerer Text, wo eine Stufe nicht vorkommt.
 */
export function levelPaths(levels: Uint8Array, width: number, height: number): string[] {
  const paths = LEVEL_COLORS.map(() => '');
  for (let row = 0; row < height; row++) {
    let start = 0;
    for (let column = 1; column <= width; column++) {
      const level = levels[row * width + start] ?? 0;
      if (column < width && levels[row * width + column] === level) {
        continue;
      }
      if (level >= 1 && level <= LEVEL_COLORS.length) {
        paths[level - 1] += `M${start} ${row}h${column - start}v1h${start - column}z`;
      }
      start = column;
    }
  }
  return paths;
}

/** Ort auf der Karte in Zellen */
export function mapPoint(field: RadarField, lon: number, lat: number): { x: number; y: number } {
  return gridPosition(field.corners, field.width, field.height, lon, lat);
}

const number = (value: number): string => String(value).replace('.', ',');

/** „2,5 bis 5“ für eine Stufe, „über 50“ für die höchste; bounds sind die Untergrenzen der Stufen 1 bis 7 */
export function levelRange(level: number, bounds: readonly number[]): string {
  const from = bounds[level - 1];
  const to = bounds[level];
  if (from === undefined) {
    return '';
  }
  return to === undefined ? `über ${number(from)}` : `${number(from)} bis ${number(to)}`;
}

/**
 * Kürzester Abstand von der Stadtmitte zum Rand der Karte in Kilometern, aus den Ecken. Diese Zahl nennt /methodik:
 * Abgefragt werden 40 km um die Stadtmitte, das Raster dazu reicht bis zum nächsten Rand etwas weniger weit.
 */
export function reachKm(field: RadarField): number {
  const [nw, sw, , ne] = field.corners;
  if (nw === undefined || sw === undefined || ne === undefined) {
    return 0;
  }
  const km = (a: readonly number[], b: readonly number[]): number =>
    Math.hypot(((a[0] ?? 0) - (b[0] ?? 0)) * 111.32 * Math.cos((ORIGIN.lat * Math.PI) / 180), ((a[1] ?? 0) - (b[1] ?? 0)) * 110.574);
  const town = mapPoint(field, ORIGIN.lon, ORIGIN.lat);
  const cellX = km(nw, ne) / field.width;
  const cellY = km(nw, sw) / field.height;
  return Math.round(Math.min(town.x * cellX, (field.width - town.x) * cellX, town.y * cellY, (field.height - town.y) * cellY));
}

/** Wortlaut aus dem Auftrag; 40 km ist der Umkreis der Abfrage bei Bright Sky (app.radar.distance, docs/PLAN.md 3.7) */
export const DRY_SENTENCE = 'Kein Niederschlag im Umkreis von 40 km.';

const DIRECTIONS = ['Osten', 'Südosten', 'Süden', 'Südwesten', 'Westen', 'Nordwesten', 'Norden', 'Nordosten'] as const;

/**
 * Ein Radarbild als Satz: wie viel der Karte nass ist, auf welcher Seite der Stadt vor allem, wie stark höchstens und
 * was über der Stadt selbst steht. Ohne Niederschlag der Satz für den ganzen Umkreis (DRY_SENTENCE).
 */
export function describeFrame(field: RadarField, frame: RadarFrame, bounds: readonly number[]): string {
  const town = mapPoint(field, ORIGIN.lon, ORIGIN.lat);
  let wet = 0;
  let sumX = 0;
  let sumY = 0;
  let strongest = 0;
  frame.levels.forEach((level, index) => {
    if (level > 0) {
      wet += 1;
      sumX += (index % field.width) + 0.5;
      sumY += Math.floor(index / field.width) + 0.5;
      strongest = Math.max(strongest, level);
    }
  });
  if (wet === 0) {
    return DRY_SENTENCE;
  }
  const share = (wet / frame.levels.length) * 100;
  const area = share < 1 ? 'weniger als 1 %' : `${Math.round(share)} %`;
  const dx = sumX / wet - town.x;
  const dy = sumY / wet - town.y;
  // Liegt der Schwerpunkt keine fünf Zellen (knapp 5 km) von der Stadt weg, hat der Niederschlag keine Seite
  const side =
    Math.hypot(dx, dy) < 5 ? 'rund um Schwabmünchen' : `vor allem im ${DIRECTIONS[((Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) % 8) + 8) % 8] ?? 'Westen'} von Schwabmünchen`;
  const here = frame.levels[Math.min(field.height - 1, Math.floor(town.y)) * field.width + Math.min(field.width - 1, Math.floor(town.x))] ?? 0;
  const overTown = here === 0 ? 'Über Schwabmünchen selbst zeigt das Bild nichts.' : `Über Schwabmünchen ${levelRange(here, bounds)} mm je Stunde.`;
  return `Niederschlag auf ${area} der Karte, ${side}, am stärksten ${levelRange(strongest, bounds)} mm je Stunde. ${overTown}`;
}

/** Index des Bilds, das für jetzt steht: das letzte vor der Uhr, sonst das erste */
export function frameIndexAt(field: RadarField, now: number): number {
  let index = 0;
  field.frames.forEach((frame, k) => {
    if (frame.time <= now) {
      index = k;
    }
  });
  return index;
}

/** „jetzt“, „vor 15 Minuten“, „in 20 Minuten“, auf fünf Minuten gerundet */
export function relativeTime(time: number, now: number): string {
  const minutes = Math.round((time - now) / 300_000) * 5;
  return minutes === 0 ? 'jetzt' : minutes < 0 ? `vor ${-minutes} Minuten` : `in ${minutes} Minuten`;
}
