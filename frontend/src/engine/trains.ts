/**
 * Züge nach docs/PLAN.md 5.2, rein und ohne WebGL: welche Abfahrt gerade einen Zug ins Bild bringt, wo er auf seinem
 * Gleis steht und was an ihm steht. Die Zeit am Bahnsteig stammt aus den Daten, die Fahrt davor und danach ist
 * gezeichnet (steht so auf /methodik).
 */

/** Was die Engine von einer Abfahrt braucht (Teil von Departure aus /api/live) */
export interface TrainDeparture {
  planned: string;
  expected: string | null;
  delayMin: number;
  canceled: boolean;
  type: string;
  destination: string;
  track: 'east' | 'west';
}

export type Track = 'east' | 'west';

/** Sekunden vor der Abfahrt, ab denen der Zug im Bild ist; davon fährt er ARRIVE Sekunden ein, dann steht er */
export const APPEAR = 90;
export const ARRIVE = 45;
/** Sekunden, die er nach der Abfahrt braucht, um aus dem Bild zu fahren */
export const LEAVE = 40;
/** Bahnhof Schwabmünchen, Mitte der Bahnsteige (Meter, wie im Entwurf) */
export const STATION = { x: 494, z: -112 } as const;

/** Linienzug in Metern mit Länge und Punkt nach Strecke */
export class Route {
  readonly length: number;
  private readonly at: number[];

  constructor(readonly points: readonly (readonly [number, number])[]) {
    this.at = [0];
    for (let k = 1; k < points.length; k++) {
      const [a, b] = points[k - 1] as readonly [number, number];
      const [c, d] = points[k] as readonly [number, number];
      this.at.push((this.at[k - 1] ?? 0) + Math.hypot(c - a, d - b));
    }
    this.length = this.at.at(-1) ?? 0;
  }

  /** Punkt bei Strecke s (geklemmt) und Fahrtrichtung als Winkel in der Ebene (atan2 von dz, dx) */
  pointAt(s: number): { x: number; z: number; angle: number } {
    const target = Math.max(0, Math.min(this.length, s));
    let k = 1;
    while (k < this.points.length - 1 && target > (this.at[k] ?? 0)) {
      k++;
    }
    const [a, b] = this.points[k - 1] as readonly [number, number];
    const [c, d] = this.points[k] as readonly [number, number];
    const from = this.at[k - 1] ?? 0;
    const t = (target - from) / ((this.at[k] ?? 0) - from || 1);
    return { x: a + (c - a) * t, z: b + (d - b) * t, angle: Math.atan2(d - b, c - a) };
  }

  /** Strecke des Punkts auf der Linie, der (x, z) am nächsten liegt */
  nearest(x: number, z: number): number {
    let best = Infinity;
    let result = 0;
    for (let k = 1; k < this.points.length; k++) {
      const [a, b] = this.points[k - 1] as readonly [number, number];
      const [c, d] = this.points[k] as readonly [number, number];
      const dx = c - a;
      const dz = d - b;
      const t = Math.max(0, Math.min(1, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz || 1)));
      const distance = Math.hypot(a + dx * t - x, b + dz * t - z);
      if (distance < best) {
        best = distance;
        result = (this.at[k - 1] ?? 0) + t * Math.hypot(dx, dz);
      }
    }
    return result;
  }
}

/**
 * Die zwei Zugwege aus osm/trains.bin (Dezimeter) den Gleisen zuordnen und in Fahrtrichtung legen. Rechtsverkehr: Das
 * östliche Gleis fährt nach Norden (Augsburg, z wird kleiner), das westliche nach Süden. Östlich ist der Weg, der am
 * Bahnhof weiter im Osten liegt.
 */
export function trackRoutes(lines: readonly Int32Array[] | readonly number[][]): Record<Track, Route> | null {
  if (lines.length < 2) {
    return null;
  }
  const routes = lines.slice(0, 2).map((line) => {
    const points: [number, number][] = [];
    for (let k = 0; k + 1 < line.length; k += 2) {
      points.push([(line[k] ?? 0) / 10, (line[k + 1] ?? 0) / 10]);
    }
    return new Route(points);
  });
  const xAtStation = routes.map((route) => route.pointAt(route.nearest(STATION.x, STATION.z)).x);
  const [first, second] = routes as [Route, Route];
  const [east, west] = (xAtStation[0] ?? 0) > (xAtStation[1] ?? 0) ? [first, second] : [second, first];
  const heading = (route: Route, north: boolean) => {
    const start = route.points[0]?.[1] ?? 0;
    const end = route.points.at(-1)?.[1] ?? 0;
    return (end < start) === north ? route : new Route([...route.points].reverse());
  };
  return { east: heading(east, true), west: heading(west, false) };
}

/** Text am Zug: Zugart und Ziel, keine Betreiberfirma (docs/PLAN.md 5.2) */
export function trainLabel(departure: TrainDeparture): { title: string; delay: string } {
  const delay = departure.canceled ? 'fällt aus' : departure.delayMin > 0 ? `+${departure.delayMin} min` : 'pünktlich';
  return { title: `${departure.type} ${departure.destination}`.trim(), delay };
}

export interface TrainState {
  track: Track;
  departure: TrainDeparture;
  /** Ausgefallen: kein Zug, nur ein Schild am Bahnsteig */
  canceled: boolean;
  phase: 'arriving' | 'standing' | 'leaving';
  /** 0 bis 1 innerhalb der Phase */
  progress: number;
}

/**
 * Höchstens ein Zug je Gleis: die Abfahrt, deren Zeit (expected, sonst planned) am nächsten liegt und deren Zug gerade
 * im Bild ist. Bei veralteten Daten keine Züge (docs/PLAN.md 5.1).
 */
export function trainStates(departures: readonly TrainDeparture[], now: Date, stale: boolean): TrainState[] {
  if (stale) {
    return [];
  }
  const states = new Map<Track, TrainState & { seconds: number }>();
  for (const departure of departures) {
    const time = Date.parse(departure.expected ?? departure.planned);
    if (Number.isNaN(time)) {
      continue;
    }
    // Sekunden bis zur Abfahrt; negativ: schon abgefahren
    const seconds = (time - now.getTime()) / 1000;
    if (seconds > APPEAR || seconds < -(departure.canceled ? 0 : LEAVE)) {
      continue;
    }
    const phase: TrainState['phase'] = seconds > APPEAR - ARRIVE ? 'arriving' : seconds > 0 ? 'standing' : 'leaving';
    const progress =
      phase === 'arriving' ? (APPEAR - seconds) / ARRIVE : phase === 'standing' ? (APPEAR - ARRIVE - seconds) / (APPEAR - ARRIVE) : -seconds / LEAVE;
    const current = states.get(departure.track);
    if (current === undefined || Math.abs(seconds) < Math.abs(current.seconds)) {
      states.set(departure.track, { track: departure.track, departure, canceled: departure.canceled, phase, progress, seconds });
    }
  }
  return [...states.values()]
    .map(({ seconds: _seconds, ...state }) => state)
    .sort((a, b) => a.track.localeCompare(b.track));
}

/**
 * Wo die Spitze des Zugs steht (Strecke auf dem Gleis) oder null, wenn er nicht zu sehen ist. Einfahrt gebremst bis
 * zum Halt, Ausfahrt beschleunigt bis hinter das Ende. Mit reduzierter Bewegung springt der Zug: Er steht nur am
 * Bahnsteig, ohne Fahrt davor und danach.
 */
export function trainPosition(state: TrainState, halt: number, length: number, reducedMotion: boolean): number | null {
  if (state.canceled) {
    return null;
  }
  if (reducedMotion) {
    return state.phase === 'leaving' ? null : halt;
  }
  if (state.phase === 'arriving') {
    return halt * (1 - (1 - state.progress) ** 2);
  }
  if (state.phase === 'standing') {
    return halt;
  }
  return halt + (length - halt + 120) * state.progress ** 2;
}

/** Wagen: so viele je Zug, so lang (Meter); Achsen 7 m vor und hinter der Mitte */
export const CARS = 4;
export const CAR = 19.2;
export const AXLE = 7;
/** Unterkante des Wagens über der Gleishöhe, wie in der flachen Stadt */
export const CAR_LIFT = 0.2;
/** Schilder über der Gleishöhe: Zugart am zweiten Wagen, „fällt aus“ am Bahnsteig */
export const LABEL_LIFT = 9;
export const SIGN_LIFT = 7;

/**
 * Lage eines Wagens, dessen Mitte bei Strecke middle steht: Mitte zwischen den Achsen, Höhe aus height (Gleishöhe,
 * groundModel.ts) an beiden Achsen, Drehung um die Hochachse (yaw) und Neigung entlang der Fahrt (pitch, Bogenmaß).
 */
export function carPlacement(route: Route, middle: number, height: (x: number, z: number) => number = () => 0): { x: number; y: number; z: number; yaw: number; pitch: number } {
  const a = route.pointAt(middle + AXLE);
  const b = route.pointAt(middle - AXLE);
  const ya = height(a.x, a.z);
  const yb = height(b.x, b.z);
  const length = Math.hypot(a.x - b.x, a.z - b.z) || 1;
  return {
    x: (a.x + b.x) / 2,
    y: (ya + yb) / 2 + CAR_LIFT,
    z: (a.z + b.z) / 2,
    yaw: -Math.atan2(a.z - b.z, a.x - b.x),
    pitch: Math.atan2(ya - yb, length),
  };
}
