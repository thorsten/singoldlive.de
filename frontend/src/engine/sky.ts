/**
 * Himmel aus dem Wetter von /api/live (docs/PLAN.md 3.3 und Phase 5): Wolken, Regen, Schneefall, Nebel, Wind und
 * Schneedecke. Hier wird nur gerechnet; gezeichnet wird in webgl/Sky.ts. Das Wetter ist ein Modellwert und damit
 * geschätzt; wie viele Wolken, Tropfen und Flocken im Bild sind, ist gezeichnet (docs/PLAN.md 5.7).
 */
import { BOUNDS } from './camera';
import { seeded } from './geometry/meshBuilder';
import type { QualityLevel } from './quality';

/** Der Wetterblock aus /api/live, soweit der Himmel ihn braucht */
export interface SkyInput {
  stale: boolean;
  weatherCode: number | null;
  /** Bedeckung in Prozent */
  cloudCover: number | null;
  /** Niederschlag im letzten Intervall, mm */
  precipitation: number | null;
  snowing: boolean | null;
  /** Schneehöhe in Metern */
  snowDepth: number | null;
  /** km/h */
  windSpeed: number | null;
  /** Grad, woher der Wind kommt (0 Norden, 90 Osten) */
  windDirection: number | null;
  /** Sichtweite in Metern */
  visibility: number | null;
  /**
   * Der Block „rain“ aus /api/live: Ist das Radar frisch (state nicht null), bestimmt es, ob und wie stark es fällt;
   * sonst das Wetter oben. Die Art (Regen oder Schnee) nennt das Backend aus dem Wetter, das Radar kennt sie nicht.
   */
  rain?: RainInput | null;
}

export interface RainInput {
  stale: boolean;
  state: 'dry' | 'falling' | 'coming' | null;
  kind: 'rain' | 'snow' | 'unknown' | null;
  /** mm je Stunde um die Stadtmitte, jetzt */
  mmH: number | null;
}

export interface SkyState {
  /** Anteil der gezeichneten Wolken, 0 bis 1 */
  clouds: number;
  precipitation: 'none' | 'rain' | 'snow';
  /** Was fällt oder fallen würde: Zeigt das Radar nur am Stadtrand etwas, fällt dort diese Art */
  kind: 'rain' | 'snow';
  /** Dichte von Regen oder Schneefall, 0 bis 1 */
  intensity: number;
  /** Dächer und Wiesen weiß */
  snowCover: boolean;
  /** Sichtweite in Metern, wenn Nebel oder Dunst gezeichnet wird, sonst null */
  fog: number | null;
  /** Wohin der Wind weht (x Osten, z Süden, Länge 1 oder 0) und wie schnell, in m/s */
  wind: { x: number; z: number; speed: number };
}

/** Klarer Himmel nach Sonnenstand: ohne Wetterdaten und bei veralteten (docs/PLAN.md 5.1) */
export const CLEAR: SkyState = { clouds: 0, precipitation: 'none', kind: 'rain', intensity: 0, snowCover: false, fog: null, wind: { x: 0, z: 0, speed: 0 } };

/** Ab dieser Schneehöhe (1 cm) sind Dächer und Wiesen weiß */
export const SNOW_COVER_DEPTH = 0.01;
/** Unter dieser Sichtweite wird Nebel gezeichnet; darüber ist auch am Rand der Stadt nichts davon zu sehen */
export const FOG_BELOW = 10_000;
/** Nebel laut Wettercode (WMO 45, 48) ohne gemeldete Sichtweite: Nebel heißt Sicht unter einem Kilometer */
const FOG_CODE_VISIBILITY = 1000;
const FOG_CODES = [45, 48];
/** WMO: Niesel, Regen, gefrierender Regen, Schauer, Gewitter */
const RAIN_CODES = [51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99];

const clamp = (value: number, low: number, high: number): number => Math.max(low, Math.min(high, value));

function fogOf(input: SkyInput): number | null {
  if (input.visibility !== null) {
    return input.visibility < FOG_BELOW ? Math.max(200, input.visibility) : null;
  }
  return input.weatherCode !== null && FOG_CODES.includes(input.weatherCode) ? FOG_CODE_VISIBILITY : null;
}

/** Dichte im Bild aus mm je Stunde: schon schwacher Niederschlag ist zu sehen, ab 6 mm je Stunde ist das Bild voll */
const intensityOf = (mmH: number): number => clamp(0.25 + mmH / 8, 0.25, 1);

/**
 * Was am Himmel zu zeichnen ist; ohne Wetter oder mit veraltetem klarer Himmel. Ob und wie stark es fällt, sagt das
 * Radar, solange es frisch ist (input.rain), sonst das Wetter: dieselbe Regel wie im Backend, damit Bild und Text sich
 * nie widersprechen.
 */
export function skyState(input: SkyInput | null): SkyState {
  if (input === null) {
    return CLEAR;
  }
  const radar = input.rain !== null && input.rain !== undefined && !input.rain.stale && input.rain.state !== null ? input.rain : null;
  const weather = input.stale ? null : input;
  if (weather === null && radar === null) {
    return CLEAR;
  }
  const snowing = weather?.snowing === true;
  const raining = weather !== null && !snowing && ((weather.weatherCode !== null && RAIN_CODES.includes(weather.weatherCode)) || (weather.precipitation ?? 0) > 0);
  // Ohne frisches Wetter kennt niemand die Art: Dann wird Regen gezeichnet
  const kind = radar === null ? (snowing ? 'snow' : 'rain') : radar.kind === 'snow' ? 'snow' : 'rain';
  const falling = radar === null ? snowing || raining : radar.state === 'falling';
  const direction = ((weather?.windDirection ?? 0) * Math.PI) / 180;
  const speed = weather === null || weather.windDirection === null ? 0 : Math.max(0, weather.windSpeed ?? 0) / 3.6;
  return {
    clouds: clamp((weather?.cloudCover ?? 0) / 100, 0, 1),
    precipitation: falling ? kind : 'none',
    kind,
    // Open-Meteo nennt mm in der letzten Viertelstunde, das Radar mm je Stunde
    intensity: falling ? intensityOf(radar === null ? (weather?.precipitation ?? 0) * 4 : (radar.mmH ?? 0)) : 0,
    // Ohne gemeldete Schneehöhe bleibt nur der Schneefall selbst als Hinweis
    snowCover: weather === null ? false : weather.snowDepth === null ? snowing : weather.snowDepth >= SNOW_COVER_DEPTH,
    fog: weather === null ? null : fogOf(weather),
    // Der Wind kommt aus der gemeldeten Richtung und weht in die Gegenrichtung; Norden ist −z
    wind: speed === 0 ? CLEAR.wind : { x: -Math.sin(direction), z: Math.cos(direction), speed },
  };
}

/** Kurzfassung für Tests und Fehlersuche (data-sky am Canvas) */
export function skyLabel(state: SkyState): string {
  const parts = [
    ...(state.clouds > 0 ? [`clouds:${Math.round(state.clouds * CLOUDS)}`] : []),
    ...(state.precipitation === 'none' ? [] : [state.precipitation]),
    ...(state.fog === null ? [] : [`fog:${Math.round(state.fog)}`]),
    ...(state.snowCover ? ['cover'] : []),
  ];
  return parts.length === 0 ? 'clear' : parts.join(' ');
}

/** So viele Wolken stehen bei bedecktem Himmel über der Stadt */
export const CLOUDS = 96;
/** Rand um die Stadt, über den die Wolken ziehen, bevor sie auf der anderen Seite wiederkommen */
const CLOUD_MARGIN = 400;
export const CLOUD_AREA = {
  x0: BOUNDS.x0 - CLOUD_MARGIN,
  z0: BOUNDS.z0 - CLOUD_MARGIN,
  width: BOUNDS.x1 - BOUNDS.x0 + 2 * CLOUD_MARGIN,
  depth: BOUNDS.z1 - BOUNDS.z0 + 2 * CLOUD_MARGIN,
} as const;

export interface Cloud {
  x: number;
  y: number;
  z: number;
  scale: number;
}

/** Feste Plätze der Wolken, bei jedem Besuch dieselben; die ersten n sind bei n Wolken zu sehen */
export function cloudField(): Cloud[] {
  const random = seeded(96, 5);
  return Array.from({ length: CLOUDS }, () => ({
    x: CLOUD_AREA.x0 + random() * CLOUD_AREA.width,
    y: 190 + random() * 60,
    z: CLOUD_AREA.z0 + random() * CLOUD_AREA.depth,
    scale: 1.2 + random() * 1.4,
  }));
}

export function visibleClouds(share: number): number {
  return Math.round(clamp(share, 0, 1) * CLOUDS);
}

const wrap = (value: number, size: number): number => ((value % size) + size) % size;

/** Ort einer Wolke nach einigen Sekunden Wind; am Rand kommt sie gegenüber wieder herein */
export function driftedCloud(cloud: Cloud, wind: SkyState['wind'], seconds: number): { x: number; z: number } {
  return {
    x: CLOUD_AREA.x0 + wrap(cloud.x - CLOUD_AREA.x0 + wind.x * wind.speed * seconds, CLOUD_AREA.width),
    z: CLOUD_AREA.z0 + wrap(cloud.z - CLOUD_AREA.z0 + wind.z * wind.speed * seconds, CLOUD_AREA.depth),
  };
}

export interface Fall {
  /** Tropfen oder Flocken */
  count: number;
  /** Fallgeschwindigkeit im Bild, m/s bei nahem Blick (gezeichnet, schneller als echt, damit die Miniatur lebt) */
  speed: number;
  /** Meter zur Seite je Meter Fall, in Windrichtung */
  slant: { x: number; z: number };
  /** Höchstens so viele Bilder je Sekunde nur für den Niederschlag */
  fps: number;
}

const PARTICLES: Record<QualityLevel, { count: number; fps: number }> = {
  low: { count: 1200, fps: 10 },
  medium: { count: 2500, fps: 30 },
  high: { count: 5000, fps: 30 },
};
/** Echte Fallgeschwindigkeit in m/s: daraus die Schräge im Wind */
const REAL_FALL = { rain: 9, snow: 1.5 } as const;
const DRAWN_FALL = { rain: 110, snow: 18 } as const;
const MAX_SLANT = 1.2;

/** Regen oder Schneefall für die Qualitätsstufe; null, wenn nichts fällt oder Bewegung unerwünscht ist */
export function fall(state: SkyState, level: QualityLevel, reducedMotion: boolean): Fall | null {
  if (state.precipitation === 'none' || reducedMotion) {
    return null;
  }
  const slant = Math.min(MAX_SLANT, state.wind.speed / REAL_FALL[state.precipitation]);
  return {
    count: Math.round(PARTICLES[level].count * state.intensity),
    speed: DRAWN_FALL[state.precipitation],
    slant: { x: state.wind.x * slant, z: state.wind.z * slant },
    fps: PARTICLES[level].fps,
  };
}

/**
 * Zufällige Punkte im Einheitsquader (x und z von −0,5 bis 0,5, y von 0 bis 1), immer dieselben. Mit length > 0 je
 * Punkt ein senkrechter Strich dieser Länge (zwei Ecken) für Regen, sonst ein Punkt für Schnee.
 */
export function scatter(count: number, length = 0): Float32Array {
  const random = seeded(7, 11);
  const perDrop = length > 0 ? 2 : 1;
  const out = new Float32Array(count * perDrop * 3);
  for (let k = 0; k < count; k++) {
    const x = random() - 0.5;
    const y = random();
    const z = random() - 0.5;
    out.set([x, y, z], k * perDrop * 3);
    if (length > 0) {
      out.set([x, y + length, z], k * perDrop * 3 + 3);
    }
  }
  return out;
}

/**
 * Nebel im Bild: dicht nach der Sichtweite, aber nie so dicht, dass die Stadt verschwindet. Am Blickpunkt (Abstand
 * distance) bleibt mindestens gut die Hälfte zu sehen; echte 300 m Sicht aus 1000 m Abstand ergäben ein leeres Bild.
 * near und far sind die Grenzen des linearen Nebels in Metern von der Kamera.
 */
export function fogRange(visibility: number, distance: number): { near: number; far: number } {
  const far = Math.max(visibility, distance * 1.8);
  return { near: far * 0.3, far };
}

/** Tageslicht unter Wolken: bedeckt bleibt gut die Hälfte des direkten Lichts (gezeichnet) */
export function daylight(clouds: number): number {
  return 1 - 0.55 * clamp(clouds, 0, 1);
}

/** So oft ziehen die Wolken ein Stück weiter (Millisekunden); jedes Mal wird die Stadt neu gezeichnet */
export const CLOUD_STEP: Record<QualityLevel, number> = { low: 1000, medium: 250, high: 250 };
