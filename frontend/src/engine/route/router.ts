/**
 * Wege zu Fuß und mit dem Rad im Browser (A*), rein und ohne Netz: Adressen und Routen verlassen das Gerät nie.
 * Start und Ziel hängen am nächsten Punkt einer Kante, nicht am nächsten Knoten; von dort geht es gerade zum Haus.
 *
 * Private Zufahrten (FLAG.footPrivate, FLAG.bikePrivate) dürfen nur Anfang oder Ende einer Route sein. Dafür kennt die
 * Suche drei Phasen: 0 bisher nur privat, 1 öffentlich, 2 nach dem öffentlichen Teil wieder privat. Aus Phase 2 führt
 * keine Kante zurück ins Öffentliche, also wird eine private Zufahrt nie zur Abkürzung.
 */
import { ROUTE_CONFIG, type Mode } from './config';
import { FLAG, KIND, LEVEL_CROSSING, type PathGraph } from './graph';

export type Metric = 'length' | 'time' | 'preferred';

/** Ein Punkt auf einer Kante: Kante, Strecke ab Knoten a in Metern, Lage und Abstand zum gesuchten Punkt */
export interface Snap {
  edge: number;
  offset: number;
  x: number;
  z: number;
  distance: number;
}

/** Ein Stück der Route auf einer Kante, von Strecke from bis to (ab Knoten a; to < from heißt gegen die Kante) */
export interface Leg {
  edge: number;
  from: number;
  to: number;
}

export interface RoutePoint {
  x: number;
  z: number;
  /** Das Stück bis zum nächsten Punkt liegt in einer Unterführung */
  tunnel: boolean;
}

export interface Direction {
  text: string;
  length: number;
}

export interface Route {
  mode: Mode;
  /** Meter, mit den geraden Stücken zwischen Haus und Weg */
  length: number;
  /** Sekunden */
  duration: number;
  points: RoutePoint[];
  legs: Leg[];
  levelCrossings: number;
  directions: Direction[];
}

export type RouteResult =
  | { status: 'ok'; route: Route }
  | { status: 'same' }
  | { status: 'none'; reason: 'outside' | 'unreachable' };

const edgePrivate = (flags: number, mode: Mode) => (flags & (mode === 'foot' ? FLAG.footPrivate : FLAG.bikePrivate)) !== 0;

/** Darf die Art die Kante in dieser Richtung nehmen? */
export function allowed(flags: number, mode: Mode, forward: boolean): boolean {
  if (mode === 'foot') {
    return (flags & FLAG.foot) !== 0;
  }
  if ((flags & FLAG.steps) !== 0) {
    return false;
  }
  return (flags & (forward ? FLAG.bikeForward : FLAG.bikeBackward)) !== 0;
}

/** Sekunden je Meter auf einer Kante */
export function secondsPerMetre(flags: number, mode: Mode): number {
  const walk = 3.6 / ROUTE_CONFIG.walkKmh;
  if (mode === 'foot') {
    return (flags & FLAG.steps) !== 0 ? walk * ROUTE_CONFIG.stepsFactor : walk;
  }
  return (flags & FLAG.dismount) !== 0 ? walk : 3.6 / ROUTE_CONFIG.bikeKmh;
}

/** Aufschlag der leichten Vorliebe für beleuchtete und befestigte Wege (Faktor ≥ 1) */
export function preference(flags: number, mode: Mode): number {
  let factor = 1;
  if ((flags & FLAG.unlit) !== 0) {
    factor += ROUTE_CONFIG.unlit;
  } else if ((flags & FLAG.lit) === 0) {
    factor += ROUTE_CONFIG.unknownLight;
  }
  if ((flags & FLAG.unpaved) !== 0) {
    factor += ROUTE_CONFIG.unpaved[mode];
  } else if ((flags & FLAG.paved) === 0) {
    factor += ROUTE_CONFIG.unknownSurface;
  }
  return factor;
}

function costPerMetre(flags: number, mode: Mode, metric: Metric): number {
  if (metric === 'length') {
    return 1;
  }
  const time = secondsPerMetre(flags, mode);
  return metric === 'time' ? time : time * preference(flags, mode);
}

/** Nächster Punkt auf einer Kante, die die Art nehmen darf (private eingeschlossen); null ohne Netz */
export function snap(graph: PathGraph, mode: Mode, x: number, z: number): Snap | null {
  let best: Snap | null = null;
  const count = graph.edgeA.length;
  for (let e = 0; e < count; e++) {
    const flags = graph.edgeFlags[e] ?? 0;
    if (!allowed(flags, mode, true) && !allowed(flags, mode, false)) {
      continue;
    }
    const first = graph.pointStart[e] ?? 0;
    const last = graph.pointStart[e + 1] ?? 0;
    let along = 0;
    for (let p = first; p < last - 1; p++) {
      const ax = graph.points[p * 2] ?? 0;
      const az = graph.points[p * 2 + 1] ?? 0;
      const dx = (graph.points[p * 2 + 2] ?? 0) - ax;
      const dz = (graph.points[p * 2 + 3] ?? 0) - az;
      const segment = Math.hypot(dx, dz);
      const t = segment === 0 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (segment * segment)));
      const px = ax + dx * t;
      const pz = az + dz * t;
      const distance = Math.hypot(x - px, z - pz);
      if (best === null || distance < best.distance) {
        best = { edge: e, offset: along + segment * t, x: px, z: pz, distance };
      }
      along += segment;
    }
  }
  if (best === null) {
    return null;
  }
  // Die Längen im Netz sind auf Dezimeter gerundet: Strecke auf die gespeicherte Länge umrechnen
  const geometric = edgeGeometryLength(graph, best.edge);
  const stored = graph.edgeLength[best.edge] ?? 0;
  return { ...best, offset: geometric === 0 ? 0 : (best.offset * stored) / geometric };
}

function edgeGeometryLength(graph: PathGraph, e: number): number {
  let length = 0;
  for (let p = graph.pointStart[e] ?? 0; p < (graph.pointStart[e + 1] ?? 0) - 1; p++) {
    length += Math.hypot((graph.points[p * 2 + 2] ?? 0) - (graph.points[p * 2] ?? 0), (graph.points[p * 2 + 3] ?? 0) - (graph.points[p * 2 + 1] ?? 0));
  }
  return length;
}

/** Punkte einer Kante zwischen zwei Strecken (in gespeicherten Metern ab Knoten a); to < from läuft rückwärts */
export function slice(graph: PathGraph, e: number, from: number, to: number): { x: number; z: number }[] {
  const first = graph.pointStart[e] ?? 0;
  const last = graph.pointStart[e + 1] ?? 0;
  const geometric = edgeGeometryLength(graph, e);
  const stored = graph.edgeLength[e] ?? 0;
  const scale = stored === 0 ? 0 : geometric / stored;
  const lo = Math.min(from, to) * scale;
  const hi = Math.max(from, to) * scale;
  const out: { x: number; z: number }[] = [];
  const at = (p: number, t: number) => ({
    x: (graph.points[p * 2] ?? 0) + ((graph.points[p * 2 + 2] ?? 0) - (graph.points[p * 2] ?? 0)) * t,
    z: (graph.points[p * 2 + 1] ?? 0) + ((graph.points[p * 2 + 3] ?? 0) - (graph.points[p * 2 + 1] ?? 0)) * t,
  });
  let along = 0;
  for (let p = first; p < last - 1; p++) {
    const segment = Math.hypot((graph.points[p * 2 + 2] ?? 0) - (graph.points[p * 2] ?? 0), (graph.points[p * 2 + 3] ?? 0) - (graph.points[p * 2 + 1] ?? 0));
    const end = along + segment;
    if (end >= lo && along <= hi) {
      if (out.length === 0) {
        out.push(at(p, segment === 0 ? 0 : (lo - along) / segment));
      }
      if (end <= hi) {
        out.push(at(p + 1, 0));
      } else {
        out.push(at(p, segment === 0 ? 1 : (hi - along) / segment));
        break;
      }
    }
    along = end;
  }
  if (out.length === 0) {
    out.push(at(first, 0));
  }
  return from <= to ? out : out.reverse();
}

/** Binärer Heap über (Kosten, Zustand) */
class Heap {
  private readonly keys: number[] = [];
  private readonly values: number[] = [];

  get size(): number {
    return this.keys.length;
  }

  push(key: number, value: number): void {
    let k = this.keys.length;
    this.keys.push(key);
    this.values.push(value);
    while (k > 0) {
      const parent = (k - 1) >> 1;
      if ((this.keys[parent] ?? 0) <= key) {
        break;
      }
      this.keys[k] = this.keys[parent] ?? 0;
      this.values[k] = this.values[parent] ?? 0;
      k = parent;
    }
    this.keys[k] = key;
    this.values[k] = value;
  }

  pop(): number {
    const top = this.values[0] ?? 0;
    const lastKey = this.keys.pop() ?? 0;
    const lastValue = this.values.pop() ?? 0;
    const n = this.keys.length;
    if (n > 0) {
      let k = 0;
      for (;;) {
        let child = k * 2 + 1;
        if (child >= n) {
          break;
        }
        if (child + 1 < n && (this.keys[child + 1] ?? 0) < (this.keys[child] ?? 0)) {
          child++;
        }
        if ((this.keys[child] ?? 0) >= lastKey) {
          break;
        }
        this.keys[k] = this.keys[child] ?? 0;
        this.values[k] = this.values[child] ?? 0;
        k = child;
      }
      this.keys[k] = lastKey;
      this.values[k] = lastValue;
    }
    return top;
  }
}

/** Phase nach einer Kante; -1: verboten (nach privatem Ende wieder öffentlich) */
function nextPhase(phase: number, isPrivate: boolean): number {
  if (isPrivate) {
    return phase === 0 ? 0 : 2;
  }
  return phase === 2 ? -1 : 1;
}

interface Search {
  legs: Leg[];
  cost: number;
}

/** Kürzester Weg zwischen zwei Punkten auf Kanten nach dem Maß metric; null ohne Weg */
export function search(graph: PathGraph, mode: Mode, start: Snap, end: Snap, metric: Metric): Search | null {
  const nodeCount = graph.nodeX.length;
  const TARGET = nodeCount * 3;
  const best = new Float64Array(TARGET + 1).fill(Infinity);
  const previous = new Int32Array(TARGET + 1).fill(-1);
  const via = new Int32Array(TARGET + 1).fill(-1);
  const viaForward = new Uint8Array(TARGET + 1);
  const done = new Uint8Array(TARGET + 1);
  // Untere Schranke der Kosten je Meter Luftlinie, damit A* den kürzesten Weg findet
  const fastest = metric === 'length' ? 1 : 3.6 / (mode === 'foot' ? ROUTE_CONFIG.walkKmh : ROUTE_CONFIG.bikeKmh);
  const heuristic = (n: number) => Math.hypot((graph.nodeX[n] ?? 0) - end.x, (graph.nodeZ[n] ?? 0) - end.z) * fastest;
  const crossing = (n: number) => (metric !== 'length' && ((graph.nodeFlags[n] ?? 0) & LEVEL_CROSSING) !== 0 ? ROUTE_CONFIG.levelCrossingSeconds : 0);
  const heap = new Heap();
  const endFlags = graph.edgeFlags[end.edge] ?? 0;
  const endPrivate = edgePrivate(endFlags, mode);
  const endCost = costPerMetre(endFlags, mode, metric);
  let startLeg: Leg | null = null;

  const startFlags = graph.edgeFlags[start.edge] ?? 0;
  const startPhase = edgePrivate(startFlags, mode) ? 0 : 1;
  const startCost = costPerMetre(startFlags, mode, metric);
  const startLength = graph.edgeLength[start.edge] ?? 0;

  // Start und Ziel auf derselben Kante: direkt entlang, wenn die Richtung erlaubt ist
  if (start.edge === end.edge && allowed(startFlags, mode, end.offset >= start.offset)) {
    best[TARGET] = Math.abs(end.offset - start.offset) * startCost;
    startLeg = { edge: start.edge, from: start.offset, to: end.offset };
    heap.push(best[TARGET] ?? 0, TARGET);
  }

  const relax = (state: number, cost: number, from: number, edge: number, node: number, forward: boolean) => {
    if (cost < (best[state] ?? Infinity)) {
      best[state] = cost;
      previous[state] = from;
      via[state] = edge;
      viaForward[state] = forward ? 1 : 0;
      heap.push(cost + (state === TARGET ? 0 : heuristic(node)), state);
    }
  };
  const a0 = graph.edgeA[start.edge] ?? 0;
  const b0 = graph.edgeB[start.edge] ?? 0;
  if (allowed(startFlags, mode, false)) {
    relax(a0 * 3 + startPhase, start.offset * startCost + crossing(a0), -2, start.edge, a0, false);
  }
  if (allowed(startFlags, mode, true)) {
    relax(b0 * 3 + startPhase, (startLength - start.offset) * startCost + crossing(b0), -2, start.edge, b0, true);
  }

  const endA = graph.edgeA[end.edge] ?? 0;
  const endB = graph.edgeB[end.edge] ?? 0;
  const endLength = graph.edgeLength[end.edge] ?? 0;
  while (heap.size > 0) {
    const state = heap.pop();
    if (done[state] === 1) {
      continue;
    }
    done[state] = 1;
    if (state === TARGET) {
      break;
    }
    const node = Math.floor(state / 3);
    const phase = state % 3;
    const here = best[state] ?? Infinity;
    // Ins Ziel über die Kante des Ziels
    const endPhase = nextPhase(phase, endPrivate);
    if (endPhase >= 0) {
      if (node === endA && allowed(endFlags, mode, true)) {
        relax(TARGET, here + end.offset * endCost, state, end.edge, node, true);
      }
      if (node === endB && allowed(endFlags, mode, false)) {
        relax(TARGET, here + (endLength - end.offset) * endCost, state, end.edge, node, false);
      }
    }
    for (let k = graph.adjStart[node] ?? 0; k < (graph.adjStart[node + 1] ?? 0); k++) {
      const e = graph.adjEdge[k] ?? 0;
      const flags = graph.edgeFlags[e] ?? 0;
      const forward = (graph.edgeA[e] ?? 0) === node;
      if (!allowed(flags, mode, forward)) {
        continue;
      }
      const phaseAfter = nextPhase(phase, edgePrivate(flags, mode));
      if (phaseAfter < 0) {
        continue;
      }
      const other = forward ? (graph.edgeB[e] ?? 0) : (graph.edgeA[e] ?? 0);
      const cost = here + (graph.edgeLength[e] ?? 0) * costPerMetre(flags, mode, metric) + crossing(other);
      relax(other * 3 + phaseAfter, cost, state, e, other, forward);
    }
  }
  if (!Number.isFinite(best[TARGET] ?? Infinity)) {
    return null;
  }
  const legs: Leg[] = [];
  let state = previous[TARGET] ?? -1;
  if (state === -1 && startLeg !== null) {
    return { legs: [startLeg], cost: best[TARGET] ?? 0 };
  }
  legs.push({ edge: end.edge, from: viaForward[TARGET] === 1 ? 0 : endLength, to: end.offset });
  while (state >= 0) {
    const edge = via[state] ?? 0;
    const forward = viaForward[state] === 1;
    const before = previous[state] ?? -1;
    const length = graph.edgeLength[edge] ?? 0;
    if (before === -2) {
      legs.push({ edge, from: start.offset, to: forward ? length : 0 });
      break;
    }
    legs.push(forward ? { edge, from: 0, to: length } : { edge, from: length, to: 0 });
    state = before;
  }
  legs.reverse();
  return { legs, cost: best[TARGET] ?? 0 };
}

/** Meter, in denen weitere Knoten mit Bahnübergang zum selben Übergang gehören */
const SAME_CROSSING = 30;

const legLength = (leg: Leg) => Math.abs(leg.to - leg.from);

/** Name für die Wegbeschreibung: Straßenname, sonst die Art des Weges */
export function wayName(graph: PathGraph, e: number): string {
  const name = graph.edgeName[e] ?? 0;
  if (name > 0) {
    return graph.names[name - 1] ?? 'Weg';
  }
  const flags = graph.edgeFlags[e] ?? 0;
  if ((flags & FLAG.tunnel) !== 0) {
    return 'Unterführung';
  }
  if ((flags & FLAG.steps) !== 0) {
    return 'Treppe';
  }
  if ((flags & FLAG.bridge) !== 0) {
    return 'Brücke';
  }
  const kind = graph.edgeKind[e] ?? KIND.other;
  const names: Partial<Record<number, string>> = {
    [KIND.footway]: 'Fußweg',
    [KIND.pedestrian]: 'Fußgängerzone',
    [KIND.service]: 'Zufahrt',
    [KIND.track]: 'Feldweg',
    [KIND.cycleway]: 'Radweg',
  };
  return names[kind] ?? 'Weg';
}

/** Kurze Wegbeschreibung: gleiche Namen hintereinander zusammen, kurze namenlose Stücke fallen weg */
export function describe(graph: PathGraph, legs: readonly Leg[], crossings: readonly number[]): Direction[] {
  const raw: Direction[] = [];
  legs.forEach((leg, k) => {
    const text = wayName(graph, leg.edge);
    const last = raw.at(-1);
    if (last !== undefined && last.text === text) {
      last.length += legLength(leg);
    } else {
      raw.push({ text, length: legLength(leg) });
    }
    if (crossings.includes(k)) {
      raw.push({ text: 'über den Bahnübergang, Schranke möglich', length: 0 });
    }
  });
  const keep = (d: Direction, k: number) =>
    d.length >= 15 || d.length === 0 || d.text === 'Treppe' || d.text === 'Unterführung' || k === 0 || k === raw.length - 1 || graph.names.includes(d.text);
  const kept = raw.filter(keep);
  const merged: Direction[] = [];
  for (const d of kept) {
    const last = merged.at(-1);
    if (last !== undefined && last.text === d.text) {
      last.length += d.length;
    } else {
      merged.push({ ...d });
    }
  }
  return merged.map((d) => ({ text: d.text, length: Math.round(d.length) }));
}

function assemble(graph: PathGraph, mode: Mode, from: { x: number; z: number }, start: Snap, to: { x: number; z: number }, end: Snap, legs: Leg[]): Route {
  const points: RoutePoint[] = [{ x: from.x, z: from.z, tunnel: false }];
  let length = start.distance + end.distance;
  const walk = 3.6 / ROUTE_CONFIG.walkKmh;
  let duration = (start.distance + end.distance) * (mode === 'foot' ? walk : 3.6 / ROUTE_CONFIG.bikeKmh);
  const crossings: number[] = [];
  let lastCrossing = -Infinity;
  legs.forEach((leg, k) => {
    const flags = graph.edgeFlags[leg.edge] ?? 0;
    const tunnel = (flags & FLAG.tunnel) !== 0;
    const part = slice(graph, leg.edge, leg.from, leg.to);
    for (const p of part) {
      points.push({ x: p.x, z: p.z, tunnel });
    }
    length += legLength(leg);
    duration += legLength(leg) * secondsPerMetre(flags, mode);
    // Knoten am Ende des Stücks: Bahnübergang?
    const length0 = graph.edgeLength[leg.edge] ?? 0;
    const node = leg.to === length0 && leg.to !== leg.from ? graph.edgeB[leg.edge] : leg.to === 0 && leg.from !== 0 ? graph.edgeA[leg.edge] : undefined;
    // Ein Übergang über mehrere Gleise steht in OSM oft als ein Knoten je Gleis: näher als 30 m ist es derselbe
    if (k < legs.length - 1 && node !== undefined && ((graph.nodeFlags[node] ?? 0) & LEVEL_CROSSING) !== 0) {
      if (length - lastCrossing > SAME_CROSSING) {
        crossings.push(k);
        duration += ROUTE_CONFIG.levelCrossingSeconds;
      }
      lastCrossing = length;
    }
  });
  const lastPoint = points.at(-1);
  if (lastPoint !== undefined) {
    lastPoint.tunnel = false;
  }
  points.push({ x: to.x, z: to.z, tunnel: false });
  return { mode, length, duration, points, legs, levelCrossings: crossings.length, directions: describe(graph, legs, crossings) };
}

/**
 * Route zwischen zwei Punkten der Stadt (Meter). metric 'preferred' nimmt beleuchtete und befestigte Wege leicht lieber,
 * aber nie mehr als ROUTE_CONFIG.maxDetour länger als der schnellste Weg.
 */
export function planRoute(
  graph: PathGraph,
  mode: Mode,
  from: { x: number; z: number },
  to: { x: number; z: number },
  metric: Metric = 'preferred',
): RouteResult {
  if (Math.hypot(from.x - to.x, from.z - to.z) < 1) {
    return { status: 'same' };
  }
  const start = snap(graph, mode, from.x, from.z);
  const end = snap(graph, mode, to.x, to.z);
  if (start === null || end === null || start.distance > ROUTE_CONFIG.maxSnap || end.distance > ROUTE_CONFIG.maxSnap) {
    return { status: 'none', reason: 'outside' };
  }
  let found = search(graph, mode, start, end, metric === 'preferred' ? 'time' : metric);
  if (found === null) {
    return { status: 'none', reason: 'unreachable' };
  }
  if (metric === 'preferred') {
    const preferred = search(graph, mode, start, end, 'preferred');
    const shortest = found.legs.reduce((sum, leg) => sum + legLength(leg), 0);
    if (preferred !== null && preferred.legs.reduce((sum, leg) => sum + legLength(leg), 0) <= shortest * (1 + ROUTE_CONFIG.maxDetour)) {
      found = preferred;
    }
  }
  // Stücke der Länge 0 (Start oder Ziel genau auf einem Knoten) tragen nichts zum Weg bei
  const legs = found.legs.filter((leg) => legLength(leg) > 0.05);
  const route = assemble(graph, mode, from, start, to, end, legs);
  if (route.length < 1) {
    return { status: 'same' };
  }
  return { status: 'ok', route };
}

/** Nächster Netzknoten zu einem Punkt (für Prüfrouten von Knoten zu Knoten) */
export function nearestNode(graph: PathGraph, x: number, z: number): number {
  let best = 0;
  let distance = Infinity;
  for (let n = 0; n < graph.nodeX.length; n++) {
    const d = Math.hypot((graph.nodeX[n] ?? 0) - x, (graph.nodeZ[n] ?? 0) - z);
    if (d < distance) {
      distance = d;
      best = n;
    }
  }
  return best;
}

/** Punkt genau auf einem Netzknoten, auf einer seiner Kanten */
export function snapToNode(graph: PathGraph, node: number): Snap {
  const edge = graph.adjEdge[graph.adjStart[node] ?? 0] ?? 0;
  const atA = (graph.edgeA[edge] ?? 0) === node;
  return { edge, offset: atA ? 0 : (graph.edgeLength[edge] ?? 0), x: graph.nodeX[node] ?? 0, z: graph.nodeZ[node] ?? 0, distance: 0 };
}
