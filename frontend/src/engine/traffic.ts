/**
 * Autos in der Stadt: reine Dekoration (docs/PLAN.md Abschnitt 5, /methodik), keine Verkehrszählung. Gerechnet wird hier,
 * gezeichnet in webgl/Traffic.ts.
 *
 * Woher sie wissen, wo und wie schnell sie fahren dürfen, steht in public/city/osm/roads.bin (scripts/city/roads.py,
 * FORMAT.md „Straßennetz“): nur öffentliche Straßen, Einbahnstraßen in ihrer Richtung, Tempo aus maxspeed (30er-Zonen),
 * Schrittgeschwindigkeit in verkehrsberuhigten Bereichen („Spielstraßen“), zeitweise Tempo 30 aus maxspeed:conditional.
 * Wie viele fahren, folgt einer festen Tageskurve (morgens und abends mehr, am Wochenende ohne Berufsverkehr); keine
 * Messung steht dahinter, und die Menge hängt an keinem Wert aus /api/live.
 */
import { berlinClock, weekdayOf } from '../hours/berlinTime';
import { FormatError, header, Reader } from './decode';
import { WAYS } from './geometry/ground';
import type { HeightAt } from './groundModel';
import type { QualityLevel } from './quality';

export const SECTION_NODES = 21;
export const SECTION_EDGES = 22;

/** Merkmale einer Kante (Bits wie in scripts/city/roads.py) */
export const ROAD = {
  forward: 1 << 0,
  backward: 1 << 1,
  living: 1 << 2,
  conditional: 1 << 3,
} as const;

/** Klassen: 1 Hauptstraße, 2 Kreisstraße, 3 Ortsstraße (auch verkehrsberuhigt) */
export type RoadKind = 1 | 2 | 3;

/**
 * Das Netz in Metern. Kante e läuft von edgeA[e] nach edgeB[e]; ihre Punkte (mit beiden Endknoten) stehen in points ab
 * pointStart[e] bis pointStart[e + 1] (je x, z), along[k] ist der Weg vom Anfang der Kante bis Punkt k. Die Kanten eines
 * Knotens n stehen in adjEdge ab adjStart[n]. Tempo in km/h je Richtung; cond* nur mit Merkmal conditional.
 */
export interface RoadGraph {
  nodeX: Float64Array;
  nodeZ: Float64Array;
  edgeA: Uint32Array;
  edgeB: Uint32Array;
  edgeFlags: Uint8Array;
  edgeKind: Uint8Array;
  speedForward: Uint8Array;
  speedBackward: Uint8Array;
  condSpeed: Uint8Array;
  condDays: Uint8Array;
  condStart: Uint16Array;
  condEnd: Uint16Array;
  edgeLength: Float64Array;
  /** Mitte der Kante (Mittel aus Anfang und Ende), zum Verteilen um den Blickpunkt */
  midX: Float64Array;
  midZ: Float64Array;
  pointStart: Uint32Array;
  points: Float64Array;
  along: Float64Array;
  adjStart: Uint32Array;
  adjEdge: Uint32Array;
}

interface RawEdge {
  a: number;
  b: number;
  flags: number;
  kind: number;
  forward: number;
  backward: number;
  cond: [number, number, number, number] | null;
  inner: Int32Array;
}

export function decodeRoads(buffer: ArrayBuffer): RoadGraph {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  header(view);
  const nodes: number[] = [];
  const edges: RawEdge[] = [];
  const outer = new Reader(bytes, 12, bytes.length);
  while (!outer.atEnd()) {
    const kind = outer.u8();
    const count = outer.uvar();
    const length = outer.uvar();
    const start = outer.position();
    if (start + length > bytes.length) {
      throw new FormatError('section exceeds file');
    }
    const r = new Reader(bytes, start, start + length);
    if (kind === SECTION_NODES) {
      let x = 0;
      let z = 0;
      for (let k = 0; k < count; k++) {
        x += r.svar();
        z += r.svar();
        nodes.push(x, z);
      }
    } else if (kind === SECTION_EDGES) {
      let a = 0;
      for (let k = 0; k < count; k++) {
        a += r.uvar();
        const b = a + r.uvar();
        const flags = r.u8();
        const edgeKind = r.u8();
        const forward = r.u8();
        const backward = r.u8();
        const cond: RawEdge['cond'] = (flags & ROAD.conditional) !== 0 ? [r.u8(), r.u8(), r.uvar(), r.uvar()] : null;
        r.uvar(); // Länge in Dezimetern; gefahren wird auf dem Linienzug, dessen Länge hier neu gerechnet wird
        const inner = r.polyline(nodes[a * 2] ?? 0, nodes[a * 2 + 1] ?? 0);
        if (b * 2 >= nodes.length) {
          throw new FormatError(`edge to unknown node ${b}`);
        }
        edges.push({ a, b, flags, kind: edgeKind, forward, backward, cond, inner });
      }
    }
    outer.skip(start + length);
  }
  return buildGraph(nodes, edges);
}

function buildGraph(nodes: number[], edges: RawEdge[]): RoadGraph {
  const n = nodes.length / 2;
  const m = edges.length;
  const pointCount = edges.reduce((sum, e) => sum + 2 + e.inner.length / 2, 0);
  const graph: RoadGraph = {
    nodeX: new Float64Array(n),
    nodeZ: new Float64Array(n),
    edgeA: new Uint32Array(m),
    edgeB: new Uint32Array(m),
    edgeFlags: new Uint8Array(m),
    edgeKind: new Uint8Array(m),
    speedForward: new Uint8Array(m),
    speedBackward: new Uint8Array(m),
    condSpeed: new Uint8Array(m),
    condDays: new Uint8Array(m),
    condStart: new Uint16Array(m),
    condEnd: new Uint16Array(m),
    edgeLength: new Float64Array(m),
    midX: new Float64Array(m),
    midZ: new Float64Array(m),
    pointStart: new Uint32Array(m + 1),
    points: new Float64Array(pointCount * 2),
    along: new Float64Array(pointCount),
    adjStart: new Uint32Array(n + 1),
    adjEdge: new Uint32Array(m * 2),
  };
  for (let k = 0; k < n; k++) {
    graph.nodeX[k] = (nodes[k * 2] ?? 0) / 10;
    graph.nodeZ[k] = (nodes[k * 2 + 1] ?? 0) / 10;
  }
  let p = 0;
  const degree = new Uint32Array(n);
  edges.forEach((edge, e) => {
    graph.edgeA[e] = edge.a;
    graph.edgeB[e] = edge.b;
    graph.edgeFlags[e] = edge.flags;
    graph.edgeKind[e] = edge.kind;
    graph.speedForward[e] = edge.forward;
    graph.speedBackward[e] = edge.backward;
    if (edge.cond !== null) {
      [graph.condSpeed[e], graph.condDays[e], graph.condStart[e], graph.condEnd[e]] = edge.cond;
    }
    graph.pointStart[e] = p;
    const xs = [graph.nodeX[edge.a] ?? 0];
    const zs = [graph.nodeZ[edge.a] ?? 0];
    for (let k = 0; k < edge.inner.length; k += 2) {
      xs.push((edge.inner[k] ?? 0) / 10);
      zs.push((edge.inner[k + 1] ?? 0) / 10);
    }
    xs.push(graph.nodeX[edge.b] ?? 0);
    zs.push(graph.nodeZ[edge.b] ?? 0);
    let length = 0;
    xs.forEach((x, k) => {
      const z = zs[k] ?? 0;
      if (k > 0) {
        length += Math.hypot(x - (xs[k - 1] ?? 0), z - (zs[k - 1] ?? 0));
      }
      graph.points[p * 2] = x;
      graph.points[p * 2 + 1] = z;
      graph.along[p] = length;
      p += 1;
    });
    graph.edgeLength[e] = Math.max(length, 0.1);
    graph.midX[e] = ((xs[0] ?? 0) + (xs[xs.length - 1] ?? 0)) / 2;
    graph.midZ[e] = ((zs[0] ?? 0) + (zs[zs.length - 1] ?? 0)) / 2;
    degree[edge.a] = (degree[edge.a] ?? 0) + 1;
    degree[edge.b] = (degree[edge.b] ?? 0) + 1;
  });
  graph.pointStart[m] = p;
  for (let k = 0; k < n; k++) {
    graph.adjStart[k + 1] = (graph.adjStart[k] ?? 0) + (degree[k] ?? 0);
  }
  const fill = graph.adjStart.slice(0, n);
  edges.forEach((edge, e) => {
    for (const node of [edge.a, edge.b]) {
      const slot = fill[node] ?? 0;
      graph.adjEdge[slot] = e;
      fill[node] = slot + 1;
    }
  });
  return graph;
}

/** Lädt das Netz nach dem ersten Bild (Engine) */
export async function loadRoads(path: string, base = '/city', fetcher: typeof fetch = fetch): Promise<RoadGraph> {
  const response = await fetcher(`${base}/${path}`);
  if (!response.ok) {
    throw new Error(`${path}: HTTP ${response.status}`);
  }
  return decodeRoads(await response.arrayBuffer());
}

// ---- Uhr und Menge ---------------------------------------------------------------------------------------------

/** Ortszeit in Schwabmünchen: Minute des Tages, Wochentag 0 = Montag */
export interface TrafficClock {
  minute: number;
  weekday: number;
}

export function trafficClock(now: Date): TrafficClock {
  const clock = berlinClock(now);
  return { minute: clock.minute, weekday: weekdayOf(clock.date) };
}

/** Anteil der höchsten Menge über den Tag (Minute, Anteil), dazwischen linear. Gesetzt, nicht gemessen (/methodik). */
const WORKDAY: readonly (readonly [number, number])[] = [
  [0, 0.06],
  [300, 0.06],
  [360, 0.35],
  [435, 1],
  [510, 0.85],
  [570, 0.5],
  [720, 0.6],
  [840, 0.5],
  [960, 0.85],
  [1035, 1],
  [1110, 0.8],
  [1200, 0.35],
  [1320, 0.15],
  [1440, 0.06],
];
const WEEKEND: readonly (readonly [number, number])[] = [
  [0, 0.08],
  [420, 0.08],
  [600, 0.45],
  [780, 0.55],
  [1020, 0.5],
  [1140, 0.35],
  [1320, 0.15],
  [1440, 0.08],
];

/** Wert einer Tageskurve aus Stützstellen (Minute, Anteil) zur Minute des Tages, dazwischen linear */
export function shareAt(curve: readonly (readonly [number, number])[], at: number): number {
  const minute = Math.min(1440, Math.max(0, at));
  for (let k = 1; k < curve.length; k++) {
    const [m1, s1] = curve[k] ?? [1440, 0];
    if (minute <= m1) {
      const [m0, s0] = curve[k - 1] ?? [0, 0];
      return s0 + ((s1 - s0) * (minute - m0)) / (m1 - m0 || 1);
    }
  }
  return curve[curve.length - 1]?.[1] ?? 0;
}

export function trafficShare(clock: TrafficClock): number {
  return shareAt(clock.weekday >= 5 ? WEEKEND : WORKDAY, clock.minute);
}

/** Höchstzahl der Autos um den Blickpunkt je Qualitätsstufe, und wie oft sie je Sekunde weiterrücken */
export const TRAFFIC: Record<QualityLevel, { cars: number; fps: number }> = {
  low: { cars: 50, fps: 15 },
  medium: { cars: 110, fps: 30 },
  high: { cars: 160, fps: 30 },
};

/**
 * Autos je Kilometer Ortsstraße zur Spitzenzeit; Haupt- und Kreisstraßen zählen mehr (roadWeight). So
 * bleibt das Bild beim Zoomen gleich dicht.
 */
export const DENSITY = 14;

/** Zahl der Autos für die Uhr und die gewichteten Straßenkilometer im Umkreis, höchstens die der Qualitätsstufe */
export function carCount(clock: TrafficClock, level: QualityLevel, weightedKm: number): number {
  return Math.min(TRAFFIC[level].cars, Math.round(DENSITY * weightedKm * trafficShare(clock)));
}

export const MIN_RADIUS = 250;
export const MAX_RADIUS = 900;

/** Umkreis um den Blickpunkt, in dem Autos fahren: folgt dem Abstand der Kamera, damit sie im Bild sind */
export function viewRadius(distance: number): number {
  return Math.min(MAX_RADIUS, Math.max(MIN_RADIUS, distance));
}
/** Wer weiter als LEAVE × Umkreis vom Blickpunkt weg ist, taucht neu am Rand auf */
export const LEAVE = 1.4;
/**
 * Weiter weg sind Autos nur wenige Pixel groß: nicht zeichnen und nicht rechnen (Abstand Kamera–Blickpunkt). Der
 * Startblick (rund 1 000 m) liegt darüber, so zeichnet die Seite nach dem Laden nicht ständig neu; mit 1 600 m
 * liefen in der CI (SwiftShader) Klicks und axe in Zeitüberschreitungen.
 */
export const VISIBLE_DISTANCE = 800;

// ---- Fahren ----------------------------------------------------------------------------------------------------

/** Tempo auf einer Kante in Fahrtrichtung (km/h), zeitweise Grenzen eingerechnet */
export function edgeSpeed(graph: RoadGraph, edge: number, forward: boolean, clock: TrafficClock): number {
  let speed = (forward ? graph.speedForward[edge] : graph.speedBackward[edge]) ?? 50;
  if (((graph.edgeFlags[edge] ?? 0) & ROAD.conditional) !== 0 && conditionHolds(graph, edge, clock)) {
    speed = Math.min(speed, graph.condSpeed[edge] ?? speed);
  }
  return speed;
}

function conditionHolds(graph: RoadGraph, edge: number, clock: TrafficClock): boolean {
  if ((((graph.condDays[edge] ?? 0) >> clock.weekday) & 1) === 0) {
    return false;
  }
  const start = graph.condStart[edge] ?? 0;
  const end = graph.condEnd[edge] ?? 0;
  return start <= end ? clock.minute >= start && clock.minute < end : clock.minute >= start || clock.minute < end;
}

export function canDrive(graph: RoadGraph, edge: number, forward: boolean): boolean {
  return ((graph.edgeFlags[edge] ?? 0) & (forward ? ROAD.forward : ROAD.backward)) !== 0;
}

/** Wie gern ein Auto eine Straße nimmt: Hauptstraßen oft, verkehrsberuhigte Bereiche selten (Anlieger im Schritttempo) */
export const LIVING_WEIGHT = 0.3;

export function roadWeight(graph: RoadGraph, edge: number): number {
  if (((graph.edgeFlags[edge] ?? 0) & ROAD.living) !== 0) {
    return LIVING_WEIGHT;
  }
  const kind = graph.edgeKind[edge] ?? 3;
  // Haupt- und Kreisstraßen: 25 % weniger als zuerst (3 und 2), Rückmeldung des Betreibers vom 25.12.2026
  return kind === 1 ? 2.25 : kind === 2 ? 1.5 : 1;
}

export interface Car {
  edge: number;
  /** true: von edgeA nach edgeB */
  forward: boolean;
  /** Weg auf der Kante in Fahrtrichtung (m) */
  s: number;
  /** Tempo (m/s) */
  v: number;
  /** Jeder fährt etwas anders: Anteil des erlaubten Tempos */
  factor: number;
  next: number;
  nextForward: boolean;
  /** Lackfarbe (Index in die Palette von webgl/Traffic.ts) */
  paint: number;
  /** Fahrzeugart (Index in VEHICLES) */
  kind: number;
  /** Wie lange es schon steht (s), für Tests; fehlt: 0 */
  wait?: number;
}

/**
 * Fahrzeugarten mit Maßen in Metern (Länge, Breite; Unterkante und Oberkante von Karosserie und Kabine über der
 * Fahrbahn, Kabine um dx nach vorn verschoben) und ihr Anteil. Gesetzt nach üblichen Maßen, keine Zählung.
 */
export interface Vehicle {
  name: string;
  share: number;
  length: number;
  width: number;
  body: [number, number];
  cabin: { length: number; width: number; y: [number, number]; dx: number };
  /** Höhe der Lichter über der Fahrbahn */
  lamps: number;
}

export const VEHICLES: readonly Vehicle[] = [
  { name: 'Pkw', share: 0.68, length: 4.4, width: 1.8, body: [0.3, 1.05], cabin: { length: 2.3, width: 1.6, y: [1.05, 1.55], dx: -0.25 }, lamps: 0.75 },
  { name: 'SUV', share: 0.22, length: 4.7, width: 1.95, body: [0.4, 1.3], cabin: { length: 2.7, width: 1.8, y: [1.3, 1.9], dx: -0.2 }, lamps: 0.95 },
  // Kastenwagen: ein hoher Kasten, die Scheiben als Band vorn oben, etwas breiter, damit sie auch seitlich zu sehen sind
  { name: 'Transporter', share: 0.1, length: 5.6, width: 2.0, body: [0.35, 2.5], cabin: { length: 1.3, width: 2.04, y: [1.5, 2.2], dx: 2.0 }, lamps: 0.85 },
];

/** Fahrzeugart zu einer Zufallszahl in [0, 1) nach den Anteilen */
export function vehicleKind(random: number): number {
  let rest = random;
  for (let k = 0; k < VEHICLES.length; k++) {
    rest -= VEHICLES[k]?.share ?? 0;
    if (rest < 0) {
      return k;
    }
  }
  return 0;
}

export const ACCELERATE = 2;
export const BRAKE = 2.5;
/** Abstand zum Vordermann auf derselben Kante (m, von Mitte zu Mitte) */
export const GAP = 9;
/** Tempo beim Wenden am Ende einer Sackgasse (m/s) */
const TURN = 2;
export const PAINTS = 7;
/**
 * Steht ein Auto länger (s, je Auto etwas verschieden), verschwindet es und taucht am Rand des Umkreises neu auf. Sonst
 * verklemmt sich ein voller Kreisverkehr: Jedes Auto wartet auf das vor ihm, keines fährt an, und die Zufahrten stauen
 * sich zurück. Gewöhnlich fließt der Verkehr; das greift nur, wo nichts mehr geht.
 */
export const STUCK = 8;

/** Richtung, mit der eine Kante einen Knoten verlässt (Einheitsvektor) */
function leaving(graph: RoadGraph, edge: number, fromA: boolean): [number, number] {
  const start = graph.pointStart[edge] ?? 0;
  const end = (graph.pointStart[edge + 1] ?? 0) - 1;
  const [p, q] = fromA ? [start, start + 1] : [end, end - 1];
  const dx = (graph.points[q * 2] ?? 0) - (graph.points[p * 2] ?? 0);
  const dz = (graph.points[q * 2 + 1] ?? 0) - (graph.points[p * 2 + 1] ?? 0);
  const length = Math.hypot(dx, dz) || 1;
  return [dx / length, dz / length];
}

/**
 * Nächste Kante am Ende von (edge, forward): zufällig nach Straßengewicht, geradeaus lieber als abbiegen, nie gegen eine
 * Einbahnstraße. Wenden nur, wo es nicht weitergeht.
 */
export function chooseNext(graph: RoadGraph, edge: number, forward: boolean, random: () => number): { edge: number; forward: boolean } {
  const node = forward ? (graph.edgeB[edge] ?? 0) : (graph.edgeA[edge] ?? 0);
  const [hx, hz] = leaving(graph, edge, !forward);
  const options: { edge: number; forward: boolean; weight: number }[] = [];
  let total = 0;
  for (let k = graph.adjStart[node] ?? 0; k < (graph.adjStart[node + 1] ?? 0); k++) {
    const other = graph.adjEdge[k] ?? 0;
    // Eine Schleife hängt mit beiden Enden am Knoten; jedes Ende ist eine eigene Möglichkeit
    for (const fromA of [true, false]) {
      if ((fromA ? graph.edgeA[other] : graph.edgeB[other]) !== node || (other === edge && fromA !== forward)) {
        continue;
      }
      if (!canDrive(graph, other, fromA)) {
        continue;
      }
      const [dx, dz] = leaving(graph, other, fromA);
      // hx, hz zeigt rückwärts (vom Knoten in die Kante hinein, aus der das Auto kommt): geradeaus heißt entgegengesetzt
      const straight = -(dx * hx + dz * hz);
      const weight = roadWeight(graph, other) * (0.25 + Math.max(0, straight));
      options.push({ edge: other, forward: fromA, weight });
      total += weight;
    }
  }
  if (options.length === 0) {
    return { edge, forward: !forward };
  }
  let pick = random() * total;
  for (const option of options) {
    pick -= option.weight;
    if (pick <= 0) {
      return { edge: option.edge, forward: option.forward };
    }
  }
  const last = options[options.length - 1] ?? { edge, forward: !forward };
  return { edge: last.edge, forward: last.forward };
}

/** Kleiner, fester Zufall (mulberry32), damit Tests und Standbilder gleich ausfallen */
export function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Lage eines Autos: Mitte auf der rechten Fahrspur, Boden aus height, Drehung um die Hochachse (Auto längs x) */
export interface CarPlace {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

/**
 * Abstand der Fahrspurmitte von der Straßenmitte (m). Auf Ortsstraßen (6 m breit) näher an der Mitte: Am Rand gehen
 * die Menschen (people.ts, walkOffset), und ein Kastenwagen reicht so bis 2,3 m. In verkehrsberuhigten Bereichen fahren
 * alle noch mittiger.
 */
export const LANE = 1.6;
export const LANE_STREET = 1.3;
const LANE_LIVING = 0.9;

export function laneOffset(graph: RoadGraph, edge: number): number {
  if (((graph.edgeFlags[edge] ?? 0) & ROAD.living) !== 0) {
    return LANE_LIVING;
  }
  return (graph.edgeKind[edge] ?? 3) >= 3 ? LANE_STREET : LANE;
}

/** Höhe der gezeichneten Fahrbahn über dem Boden je Straßenklasse */
export function roadSurface(kind: number): number {
  return WAYS[kind]?.y ?? WAYS[3]?.y ?? 0;
}

/** Punkt auf der rechten Fahrspur nach s Metern in Fahrtrichtung und die Fahrtrichtung dort (Einheitsvektor) */
function lanePoint(graph: RoadGraph, edge: number, forward: boolean, s: number): { x: number; z: number; ux: number; uz: number } {
  const length = graph.edgeLength[edge] ?? 1;
  const at = Math.min(length, Math.max(0, forward ? s : length - s));
  const start = graph.pointStart[edge] ?? 0;
  const end = (graph.pointStart[edge + 1] ?? 1) - 1;
  let k = start;
  while (k < end - 1 && (graph.along[k + 1] ?? 0) < at) {
    k += 1;
  }
  const x0 = graph.points[k * 2] ?? 0;
  const z0 = graph.points[k * 2 + 1] ?? 0;
  const x1 = graph.points[(k + 1) * 2] ?? x0;
  const z1 = graph.points[(k + 1) * 2 + 1] ?? z0;
  const segment = (graph.along[k + 1] ?? 0) - (graph.along[k] ?? 0) || 1;
  const t = (at - (graph.along[k] ?? 0)) / segment;
  let ux = (x1 - x0) / segment;
  let uz = (z1 - z0) / segment;
  if (!forward) {
    ux = -ux;
    uz = -uz;
  }
  const lane = laneOffset(graph, edge);
  // Rechtsverkehr: rechts der Fahrtrichtung liegt (−uz, ux) (x nach Osten, z nach Süden)
  return { x: x0 + (x1 - x0) * t - uz * lane, z: z0 + (z1 - z0) * t + ux * lane, ux, uz };
}

export function carPlace(graph: RoadGraph, car: Car, height: HeightAt): CarPlace {
  const { x, z, ux, uz } = lanePoint(graph, car.edge, car.forward, car.s);
  // Die Fahrbahn liegt je nach Straßenart etwas über dem Boden (geometry/ground.ts, WAYS); Klassen 1–3 = Wegarten S, T, R
  return { x, y: height(x, z) + roadSurface(graph.edgeKind[car.edge] ?? 3), z, yaw: -Math.atan2(uz, ux) };
}

/** Ein Auto, wie die Menschen es sehen (people.ts): Mitte, Fahrtrichtung, Maße und Tempo (m/s) */
export interface CarBody {
  x: number;
  z: number;
  ux: number;
  uz: number;
  length: number;
  width: number;
  v: number;
}

export function carBody(graph: RoadGraph, car: Car): CarBody {
  const vehicle = VEHICLES[car.kind] ?? VEHICLES[0];
  return { ...lanePoint(graph, car.edge, car.forward, car.s), length: vehicle?.length ?? 4.4, width: vehicle?.width ?? 1.8, v: car.v };
}

/** Ein Mensch im Bild (people.ts), für die Autos nur ein Punkt am Boden */
export interface Walker {
  x: number;
  z: number;
}

/** Halbe Breite einer Figur (webgl/People.ts, 60 cm am Boden) */
export const WALKER = 0.3;
/** So weit vor einem Menschen hält ein Auto (m, von der Stoßstange) */
export const STOP = 1.5;
/** Abstand der Punkte, an denen ein Auto seinen Fahrweg voraus prüft (m) */
const PROBE = 1;

/**
 * Die Autos um den Blickpunkt. step() lässt sie fahren, fill() passt ihre Zahl an. Rein: kein three.js, Zufall von
 * außen, damit sich alles in Tests nachrechnen lässt.
 */
export class TrafficModel {
  readonly cars: Car[] = [];
  /** Blickpunkt und Umkreis des letzten fill(); dort tauchen Autos aus einem Stau neu auf */
  private around: { x: number; z: number; radius: number } | null = null;
  /** Kanten, die vorwärts oder rückwärts befahrbar sind; nur auf ihnen tauchen Autos auf */
  private readonly drivable: number[] = [];

  constructor(
    readonly graph: RoadGraph,
    private readonly random: () => number = seeded(1),
  ) {
    for (let e = 0; e < graph.edgeA.length; e++) {
      if (canDrive(graph, e, true) || canDrive(graph, e, false)) {
        this.drivable.push(e);
      }
    }
  }

  /**
   * Zahl der Autos auf count bringen: neue im Umkreis um (cx, cz), zu viele fallen weg (die am weitesten entfernten
   * zuerst). Wer weiter als LEAVE × radius weg ist, taucht im Ring zwischen radius/2 und radius neu auf; ring false:
   * überall im Umkreis (beim ersten Mal und nach einem Sprung des Blickpunkts).
   */
  fill(count: number, cx: number, cz: number, clock: TrafficClock, ring = true, radius = MAX_RADIUS): void {
    this.around = { x: cx, z: cz, radius };
    for (const car of this.cars) {
      const place = this.middle(car);
      if (Math.hypot(place.x - cx, place.z - cz) > LEAVE * radius) {
        this.spawn(car, cx, cz, clock, ring, radius);
      }
    }
    if (this.cars.length > count) {
      const distance = (car: Car) => {
        const place = this.middle(car);
        return Math.hypot(place.x - cx, place.z - cz);
      };
      this.cars.sort((a, b) => distance(a) - distance(b));
      this.cars.length = Math.max(0, count);
    }
    while (this.cars.length < count) {
      const car: Car = { edge: 0, forward: true, s: 0, v: 0, factor: 0.88 + 0.12 * this.random(), next: 0, nextForward: true, paint: Math.floor(this.random() * PAINTS), kind: vehicleKind(this.random()) };
      if (!this.spawn(car, cx, cz, clock, ring, radius)) {
        return;
      }
      this.cars.push(car);
    }
  }

  /** Straßenkilometer im Umkreis, gewichtet wie beim Verteilen (Haupt- und Kreisstraßen mehr) */
  weightedKm(cx: number, cz: number, radius: number): number {
    const g = this.graph;
    let metres = 0;
    for (const e of this.drivable) {
      if (Math.hypot((g.midX[e] ?? 0) - cx, (g.midZ[e] ?? 0) - cz) <= radius) {
        metres += (g.edgeLength[e] ?? 0) * roadWeight(g, e);
      }
    }
    return metres / 1000;
  }

  private middle(car: Car): { x: number; z: number } {
    return { x: this.graph.midX[car.edge] ?? 0, z: this.graph.midZ[car.edge] ?? 0 };
  }

  /** Setzt car auf eine zufällige Kante im Umkreis, gewichtet nach Länge und Straßengewicht; false: keine da */
  private spawn(car: Car, cx: number, cz: number, clock: TrafficClock, ring: boolean, radius: number): boolean {
    const g = this.graph;
    const pick = (inner: number): number | null => {
      let total = 0;
      const candidates: number[] = [];
      for (const e of this.drivable) {
        const d = Math.hypot((g.midX[e] ?? 0) - cx, (g.midZ[e] ?? 0) - cz);
        if (d <= radius && d >= inner) {
          candidates.push(e);
          total += (g.edgeLength[e] ?? 0) * roadWeight(g, e);
        }
      }
      let r = this.random() * total;
      for (const e of candidates) {
        r -= (g.edgeLength[e] ?? 0) * roadWeight(g, e);
        if (r <= 0) {
          return e;
        }
      }
      return candidates[candidates.length - 1] ?? null;
    };
    // Nicht auf ein anderes Auto setzen: ein paar Versuche, sonst bleibt es weg
    for (let attempt = 0; attempt < 6; attempt++) {
      const edge = (ring ? pick(radius / 2) : null) ?? pick(0);
      if (edge === null) {
        return false;
      }
      const both = canDrive(g, edge, true) && canDrive(g, edge, false);
      const forward = both ? this.random() < 0.5 : canDrive(g, edge, true);
      const s = this.random() * (g.edgeLength[edge] ?? 0);
      if (this.cars.some((other) => other !== car && other.edge === edge && other.forward === forward && Math.abs(other.s - s) < GAP)) {
        continue;
      }
      this.place(car, edge, forward, s, clock);
      return true;
    }
    return false;
  }

  private place(car: Car, edge: number, forward: boolean, s: number, clock: TrafficClock): void {
    const g = this.graph;
    car.edge = edge;
    car.forward = forward;
    car.s = s;
    car.v = (edgeSpeed(g, edge, car.forward, clock) / 3.6) * car.factor;
    const next = chooseNext(g, edge, car.forward, this.random);
    car.next = next.edge;
    car.nextForward = next.forward;
  }

  /**
   * Freier Weg bis STOP vor dem nächsten Menschen im Fahrweg (m ab der Stoßstange), Infinity ohne. Der Fahrweg ist die
   * eigene Spur bis zum Ende der Kante und die der nächsten, so breit wie das Fahrzeug und die Figur; geprüft wird so
   * weit, wie das Auto zum Bremsen braucht. Wer am Rand der Straße geht, liegt daneben.
   */
  private freeWay(car: Car, walkers: readonly Walker[]): number {
    if (walkers.length === 0) {
      return Infinity;
    }
    const g = this.graph;
    const vehicle = VEHICLES[car.kind] ?? VEHICLES[0];
    const half = (vehicle?.length ?? 4.4) / 2;
    const reach = (vehicle?.width ?? 1.8) / 2 + WALKER;
    const look = half + STOP + (car.v * car.v) / (2 * BRAKE) + 2;
    const here = lanePoint(g, car.edge, car.forward, car.s);
    const span = look + reach;
    const near = walkers.filter((w) => Math.abs(w.x - here.x) < span && Math.abs(w.z - here.z) < span);
    if (near.length === 0) {
      return Infinity;
    }
    const length = g.edgeLength[car.edge] ?? 1;
    for (let d = half; d <= look; d += PROBE) {
      const s = car.s + d;
      const onNext = s > length;
      if (onNext && s - length > (g.edgeLength[car.next] ?? 0)) {
        break;
      }
      const p = onNext ? lanePoint(g, car.next, car.nextForward, s - length) : lanePoint(g, car.edge, car.forward, s);
      let first = Infinity;
      for (const w of near) {
        if (Math.hypot(w.x - p.x, w.z - p.z) < reach) {
          // Längs der Fahrtrichtung gemessen, nicht in Schritten von PROBE: sonst bremst das Auto ruckweise
          first = Math.min(first, d + (w.x - p.x) * p.ux + (w.z - p.z) * p.uz);
        }
      }
      if (first < Infinity) {
        return first - half - STOP;
      }
    }
    return Infinity;
  }

  /** Autos je Kante und Fahrtrichtung, nach Weg sortiert (vorne zuletzt) */
  private lanes(): Map<number, Car[]> {
    const lanes = new Map<number, Car[]>();
    for (const car of this.cars) {
      const key = laneKey(car.edge, car.forward);
      const lane = lanes.get(key);
      if (lane === undefined) {
        lanes.set(key, [car]);
      } else {
        lane.push(car);
      }
    }
    for (const lane of lanes.values()) {
      lane.sort((a, b) => a.s - b.s);
    }
    return lanes;
  }

  /**
   * Alle Autos um dt Sekunden weiter. Auf derselben Kante hält jedes GAP Abstand zum Vordermann. Ist die nächste Kante
   * an ihrem Anfang besetzt, bremst es bis auf CREEP und ordnet sich ein (siehe dort). Vor einem Menschen im Fahrweg
   * (walkers) bremst es und hält STOP davor, bis der Weg frei ist.
   */
  step(dt: number, clock: TrafficClock, walkers: readonly Walker[] = []): void {
    const g = this.graph;
    const lanes = this.lanes();
    for (const car of this.cars) {
      const length = g.edgeLength[car.edge] ?? 1;
      let target = (edgeSpeed(g, car.edge, car.forward, clock) / 3.6) * car.factor;
      // Vor einer langsameren Straße (oder dem Wenden) rechtzeitig bremsen
      const uTurn = car.next === car.edge && car.nextForward !== car.forward;
      const nextSpeed = uTurn ? TURN : (edgeSpeed(g, car.next, car.nextForward, clock) / 3.6) * car.factor;
      const rest = Math.max(0, length - car.s);
      if (nextSpeed < target) {
        target = Math.min(target, Math.sqrt(nextSpeed * nextSpeed + 2 * BRAKE * rest));
      }
      // Vordermann: auf derselben Kante das nächste Auto davor, sonst das hinterste auf der nächsten Kante
      const lane = lanes.get(laneKey(car.edge, car.forward)) ?? [];
      const own = lane.indexOf(car);
      const leader = lane[own + 1];
      let ahead = leader;
      let room = leader === undefined ? Infinity : leader.s - car.s - GAP;
      if (ahead === undefined) {
        const across = lanes.get(laneKey(car.next, car.nextForward))?.[0];
        if (across !== undefined && across !== car) {
          ahead = across;
          room = rest + across.s - GAP;
        }
      }
      if (ahead !== undefined) {
        target = Math.min(target, Math.max(0, Math.min(ahead.v + room * 0.5, Math.sqrt(Math.max(0, 2 * BRAKE * room)) + ahead.v)));
      }
      const free = this.freeWay(car, walkers);
      if (free < Infinity) {
        target = Math.min(target, Math.sqrt(2 * BRAKE * Math.max(0, free)));
      }
      car.v = target > car.v ? Math.min(target, car.v + ACCELERATE * dt) : Math.max(target, car.v - 2 * BRAKE * dt);
      car.wait = car.v < 0.3 ? (car.wait ?? 0) + dt : 0;
      const before = car.s;
      car.s += car.v * dt;
      const limit = Math.min(room, free);
      if (limit < Infinity) {
        // Nie auf den Vordermann oder einen Menschen auffahren, aber auch nicht rückwärts
        car.s = Math.max(before, Math.min(car.s, before + Math.max(0, limit)));
      }
      let guard = 0;
      while (car.s >= (g.edgeLength[car.edge] ?? 1) && guard++ < 8) {
        car.s -= g.edgeLength[car.edge] ?? 1;
        const left = lanes.get(laneKey(car.edge, car.forward)) ?? [];
        left.splice(left.indexOf(car), 1);
        car.edge = car.next;
        car.forward = car.nextForward;
        // Der Bremsweg ist je Bild gerechnet; was am Knoten noch zu schnell ist (Bruchteile von km/h), fällt hier weg
        car.v = Math.min(car.v, (edgeSpeed(g, car.edge, car.forward, clock) / 3.6) * car.factor);
        const entered = lanes.get(laneKey(car.edge, car.forward));
        if (entered === undefined) {
          lanes.set(laneKey(car.edge, car.forward), [car]);
        } else {
          entered.unshift(car);
        }
        const next = chooseNext(g, car.edge, car.forward, this.random);
        car.next = next.edge;
        car.nextForward = next.forward;
      }
    }
    const around = this.around;
    for (const car of this.cars) {
      if ((car.wait ?? 0) > STUCK * (2 - car.factor) && around !== null) {
        this.spawn(car, around.x, around.z, clock, true, around.radius);
        car.wait = 0;
      }
    }
  }
}

function laneKey(edge: number, forward: boolean): number {
  return edge * 2 + (forward ? 1 : 0);
}
