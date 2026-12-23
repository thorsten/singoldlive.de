/**
 * Regenradar aus /api/radar (docs/PLAN.md 3.7 und 5.8): wo im Umland und über der Stadt gerade etwas fällt. Hier wird
 * nur gerechnet; gezeichnet wird in webgl/Sky.ts und in der Radarkarte. Das Radar ist gemessen, die Bilder nach dem
 * jüngsten Lauf sind gerechnet (Vorhersage), Tropfen, Schleier und Wolken im Bild sind gezeichnet (docs/PLAN.md 5.7).
 */
import { BOUNDS } from './camera';
import { toLonLat } from './geo';

/** GET /api/radar, wie App\Live\View\RadarView es ausliefert */
export interface RadarResponse {
  updatedAt: string | null;
  stale: boolean;
  source: string;
  /** Untergrenzen der Stufen 1 bis 7 in mm je Stunde */
  levelsMmH: number[];
  run: string | null;
  width: number;
  height: number;
  /** [Länge, Breite]: Nordwest, Südwest, Südost, Nordost */
  corners: number[][];
  town: { x: number; y: number } | null;
  stepMinutes: number;
  /** levels: je Zelle ein Byte (Stufe 0 bis 7) in Base64, zeilenweise ab Nordwesten */
  frames: { time: string; forecast: boolean; levels: string }[];
}

export interface RadarFrame {
  /** Millisekunden seit 1970 */
  time: number;
  /** Nach dem jüngsten Lauf: gerechnet, nicht gemessen */
  forecast: boolean;
  levels: Uint8Array;
}

export interface RadarField {
  width: number;
  height: number;
  corners: [number, number][];
  /** Aufsteigend nach Zeit */
  frames: RadarFrame[];
  /** Meter der Stadt (x Osten, z Süden) nach Spalte und Zeile: col = c + cx·x + cz·z, row = r + rx·x + rz·z */
  grid: { c: number; cx: number; cz: number; r: number; rx: number; rz: number };
}

type Point = [number, number];

/** Polarstereografische Ebene um den Nordpol: Darin ist das Raster des DWD gerade (wie App\Live\Radar\RadarGrid) */
function plane(lon: number, lat: number): Point {
  const radius = Math.tan(Math.PI / 4 - (lat * Math.PI) / 360);
  return [radius * Math.sin((lon * Math.PI) / 180), -radius * Math.cos((lon * Math.PI) / 180)];
}

const mix = (from: Point, to: Point, share: number): Point => [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share];

/**
 * Spalte und Zeile eines Orts im Raster, bilinear aus den vier Ecken in der Ebene der Projektion: 0/0 an der Ecke
 * Nordwest, width/height an der Ecke Südost. Eine Zelle ist hier etwa 0,935 km breit, nicht 1 km, und das Raster ist
 * leicht gegen Norden gedreht.
 */
export function gridPosition(corners: readonly (readonly number[])[], width: number, height: number, lon: number, lat: number): { x: number; y: number } {
  const [nw, sw, se, ne] = corners.map((corner) => plane(corner[0] ?? 0, corner[1] ?? 0)) as [Point, Point, Point, Point];
  const target = plane(lon, lat);
  let u = 0.5;
  let v = 0.5;
  for (let step = 0; step < 8; step++) {
    const west = mix(nw, sw, v);
    const east = mix(ne, se, v);
    const north = mix(nw, ne, u);
    const south = mix(sw, se, u);
    const point = mix(west, east, u);
    const du: Point = [east[0] - west[0], east[1] - west[1]];
    const dv: Point = [south[0] - north[0], south[1] - north[1]];
    const det = du[0] * dv[1] - dv[0] * du[1];
    const rx = target[0] - point[0];
    const ry = target[1] - point[1];
    u += (rx * dv[1] - dv[0] * ry) / det;
    v += (du[0] * ry - du[1] * rx) / det;
  }
  return { x: u * width, y: v * height };
}

function bytes(base64: string): Uint8Array | null {
  try {
    return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  } catch {
    return null;
  }
}

/**
 * Die Antwort als Feld zum Rechnen. null, wenn sie veraltet ist, keine Bilder trägt oder das Raster nicht stimmt:
 * Dann gilt für das Bild wieder allein der Block „rain“ oder das Wetter aus /api/live.
 */
export function decodeRadar(response: RadarResponse | null | undefined): RadarField | null {
  if (response === null || response === undefined || response.stale || !Array.isArray(response.frames) || !Array.isArray(response.corners)) {
    return null;
  }
  const { width, height } = response;
  const corners = response.corners.filter((corner) => Array.isArray(corner) && typeof corner[0] === 'number' && typeof corner[1] === 'number') as [number, number][];
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 2 || height < 2 || corners.length !== 4) {
    return null;
  }
  const frames: RadarFrame[] = [];
  for (const frame of response.frames) {
    const time = Date.parse(frame.time);
    const levels = typeof frame.levels === 'string' ? bytes(frame.levels) : null;
    if (Number.isFinite(time) && levels !== null && levels.length === width * height) {
      frames.push({ time, forecast: frame.forecast === true, levels });
    }
  }
  if (frames.length === 0) {
    return null;
  }
  frames.sort((a, b) => a.time - b.time);
  // Über die Stadt und ihr Umland ist das Raster praktisch gerade: drei Punkte reichen für die Umrechnung
  const at = (x: number, z: number) => {
    const { lon, lat } = toLonLat(x, z);
    return gridPosition(corners, width, height, lon, lat);
  };
  const origin = at(0, 0);
  const east = at(1000, 0);
  const south = at(0, 1000);
  return {
    width,
    height,
    corners,
    frames,
    grid: {
      c: origin.x,
      cx: (east.x - origin.x) / 1000,
      cz: (south.x - origin.x) / 1000,
      r: origin.y,
      rx: (east.y - origin.y) / 1000,
      rz: (south.y - origin.y) / 1000,
    },
  };
}

/** Das Bild für jetzt darf so alt sein; bei einer längeren Lücke sagt das Radar nichts (wie RainOutlook im Backend) */
export const MAX_GAP_MS = 10 * 60_000;

export interface Blend {
  from: RadarFrame;
  to: RadarFrame;
  /** Anteil von to, 0 bis 1 */
  share: number;
}

/**
 * Die Uhr entscheidet über das Bild: das letzte Bild vor jetzt und das nächste danach, weich überblendet. Notfalls
 * stammen beide aus der Vorhersage. null, wenn für jetzt kein Bild da ist.
 */
export function blendAt(field: RadarField | null, now: number): Blend | null {
  if (field === null) {
    return null;
  }
  let index = -1;
  field.frames.forEach((frame, k) => {
    if (frame.time <= now) {
      index = k;
    }
  });
  const from = field.frames[index];
  if (from === undefined) {
    return null;
  }
  const to = field.frames[index + 1];
  if (to === undefined) {
    return now - from.time > MAX_GAP_MS ? null : { from, to: from, share: 0 };
  }
  return { from, to, share: (now - from.time) / (to.time - from.time) };
}

/**
 * Wie nass eine Stufe im Bild ist, 0 bis 1 (gezeichnet): Schon die schwächste Stufe ist zu sehen, die stärkste füllt
 * das Bild.
 */
export const WETNESS = [0, 0.3, 0.45, 0.6, 0.72, 0.84, 0.93, 1] as const;

const clamp = (value: number, low: number, high: number): number => Math.max(low, Math.min(high, value));

/** Nässe an einer Stelle des Rasters, zwischen den Mitten der Nachbarzellen weich überblendet */
function sample(field: RadarField, levels: Uint8Array, column: number, row: number): number {
  const x = clamp(column - 0.5, 0, field.width - 1);
  const y = clamp(row - 0.5, 0, field.height - 1);
  const i = Math.min(field.width - 2, Math.floor(x));
  const j = Math.min(field.height - 2, Math.floor(y));
  const fx = x - i;
  const fy = y - j;
  const wet = (di: number, dj: number): number => WETNESS[levels[(j + dj) * field.width + i + di] ?? 0] ?? 1;
  return (wet(0, 0) * (1 - fx) + wet(1, 0) * fx) * (1 - fy) + (wet(0, 1) * (1 - fx) + wet(1, 1) * fx) * fy;
}

/** Nässe 0 bis 1 an einem Ort der Stadt (Meter, x Osten, z Süden) */
export function wetnessAt(field: RadarField, blend: Blend, x: number, z: number): number {
  const { c, cx, cz, r, rx, rz } = field.grid;
  const column = c + cx * x + cz * z;
  const row = r + rx * x + rz * z;
  const from = sample(field, blend.from.levels, column, row);
  return blend.share === 0 ? from : from + (sample(field, blend.to.levels, column, row) - from) * blend.share;
}

/** So weit außerhalb der Stadt stehen noch Wolken und Regenschleier; weiter außen ist keine Karte */
export const VEIL_MARGIN = 2000;
/** Fläche, über der das Radar ins Bild kommt: die Stadt und der Rand für die Schleier */
export const RAIN_AREA = {
  x0: BOUNDS.x0 - VEIL_MARGIN,
  z0: BOUNDS.z0 - VEIL_MARGIN,
  width: BOUNDS.x1 - BOUNDS.x0 + 2 * VEIL_MARGIN,
  depth: BOUNDS.z1 - BOUNDS.z0 + 2 * VEIL_MARGIN,
} as const;
/** Kantenlänge der Textur, aus der Tropfen und Flocken ihre Dichte lesen: Punkte alle rund 500 m */
export const WET_SIZE = 16;

/**
 * Nässe über RAIN_AREA als Bytes (0 bis 255), zeilenweise ab Nordwesten, für eine Textur mit linearer Filterung: So
 * fällt Regen nur dort, wo das Radar etwas zeigt, ohne Kanten zwischen den Zellen. into wird wiederverwendet.
 */
export function wetGrid(field: RadarField, blend: Blend, into: Uint8Array = new Uint8Array(WET_SIZE * WET_SIZE)): Uint8Array {
  for (let j = 0; j < WET_SIZE; j++) {
    for (let i = 0; i < WET_SIZE; i++) {
      const x = RAIN_AREA.x0 + ((i + 0.5) / WET_SIZE) * RAIN_AREA.width;
      const z = RAIN_AREA.z0 + ((j + 0.5) / WET_SIZE) * RAIN_AREA.depth;
      into[j * WET_SIZE + i] = Math.round(wetnessAt(field, blend, x, z) * 255);
    }
  }
  return into;
}

export interface TownRain {
  /** Mittlere Nässe der westlichen und der östlichen Hälfte der Stadt, 0 bis 1 */
  west: number;
  east: number;
  /** Stärkste Nässe über RAIN_AREA: danach richtet sich die Zahl der Tropfen */
  max: number;
}

/** Wie nass die Stadt gerade ist; für die Zahl der Tropfen und als Kurzfassung für Tests (data-radar am Canvas) */
export function townRain(field: RadarField, blend: Blend): TownRain {
  const steps = 8;
  let west = 0;
  let east = 0;
  for (let j = 0; j < steps; j++) {
    for (let i = 0; i < steps; i++) {
      const x = BOUNDS.x0 + ((i + 0.5) / steps) * (BOUNDS.x1 - BOUNDS.x0);
      const z = BOUNDS.z0 + ((j + 0.5) / steps) * (BOUNDS.z1 - BOUNDS.z0);
      const wet = wetnessAt(field, blend, x, z);
      if (i < steps / 2) {
        west += wet;
      } else {
        east += wet;
      }
    }
  }
  let max = 0;
  for (const value of wetGrid(field, blend)) {
    max = Math.max(max, value / 255);
  }
  const half = (steps * steps) / 2;
  return { west: west / half, east: east / half, max };
}

export function radarLabel(rain: TownRain | null): string {
  return rain === null ? 'none' : `west:${rain.west.toFixed(2)} east:${rain.east.toFixed(2)}`;
}

export interface VeilPost {
  x: number;
  z: number;
  /** Richtung der Fläche in der Ebene, als Einheitsvektor entlang des Stadtrands */
  along: { x: number; z: number };
}

/** Abstand der Schleier vom Stadtrand: zwei Reihen, die äußere knapp vor dem Ende der Karte */
const VEIL_RINGS = [700, 1500] as const;
const VEIL_SPACING = 600;

/**
 * Feste Plätze für Regenschleier und dunkle Wolken rund um die Stadt, bis VEIL_MARGIN außerhalb. Gezeichnet wird ein
 * Schleier nur, wo das Radar dort Niederschlag zeigt: So steht er auf der Seite, von der es kommt.
 */
export function veilPosts(): VeilPost[] {
  const posts: VeilPost[] = [];
  for (const out of VEIL_RINGS) {
    const x0 = BOUNDS.x0 - out;
    const x1 = BOUNDS.x1 + out;
    const z0 = BOUNDS.z0 - out;
    const z1 = BOUNDS.z1 + out;
    const across = Math.round((x1 - x0) / VEIL_SPACING);
    const down = Math.round((z1 - z0) / VEIL_SPACING);
    for (let k = 0; k < across; k++) {
      const x = x0 + ((k + 0.5) / across) * (x1 - x0);
      posts.push({ x, z: z0, along: { x: 1, z: 0 } }, { x, z: z1, along: { x: 1, z: 0 } });
    }
    for (let k = 0; k < down; k++) {
      const z = z0 + ((k + 0.5) / down) * (z1 - z0);
      posts.push({ x: x0, z, along: { x: 0, z: 1 } }, { x: x1, z, along: { x: 0, z: 1 } });
    }
  }
  return posts;
}
