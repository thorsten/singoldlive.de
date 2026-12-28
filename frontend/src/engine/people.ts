/**
 * Menschen als Dekoration: Wo sie gehen, wie schnell und wie viele, rein gerechnet. Sie gehen auf dem Wegenetz der
 * Routenplanung (osm/paths.bin, route/graph.ts), nie auf privaten Wegen und nicht durch Unterführungen. Die Menge folgt
 * einer festen Tageskurve und hängt an keinem Wert der Seite (/methodik, docs/DECISIONS.md). Gezeichnet werden sie in
 * webgl/People.ts.
 */
import { WAYS } from './geometry/ground';
import type { HeightAt } from './groundModel';
import type { QualityLevel } from './quality';
import { FLAG, KIND, type PathGraph } from './route/graph';
import { LEAVE, seeded, shareAt, WALKER, type CarBody, type TrafficClock } from './traffic';

// ---- Menge -----------------------------------------------------------------------------------------------------

/** Anteil der höchsten Menge über den Tag (Minute, Anteil), dazwischen linear. Gesetzt, nicht gemessen (/methodik). */
const WORKDAY: readonly (readonly [number, number])[] = [
  [0, 0.03],
  [300, 0.03],
  [390, 0.3],
  [450, 0.7],
  [540, 0.55],
  [720, 0.8],
  [840, 0.65],
  [990, 1],
  [1110, 0.75],
  [1200, 0.35],
  [1320, 0.12],
  [1440, 0.03],
];
const WEEKEND: readonly (readonly [number, number])[] = [
  [0, 0.05],
  [420, 0.05],
  [600, 0.6],
  [840, 0.9],
  [1020, 0.7],
  [1200, 0.3],
  [1320, 0.12],
  [1440, 0.05],
];

export function peopleShare(clock: TrafficClock): number {
  return shareAt(clock.weekday >= 5 ? WEEKEND : WORKDAY, clock.minute);
}

/** Höchstzahl der Menschen um den Blickpunkt je Qualitätsstufe, und wie oft sie je Sekunde weiterrücken */
export const PEOPLE: Record<QualityLevel, { people: number; fps: number }> = {
  low: { people: 40, fps: 15 },
  medium: { people: 90, fps: 30 },
  high: { people: 140, fps: 30 },
};

/** Menschen je Kilometer Ortsstraße zur Spitzenzeit; Fußgängerzone und Fußwege zählen mehr (walkWeight) */
export const PEOPLE_DENSITY = 10;

/** Zahl der Menschen für die Uhr und die gewichteten Wegkilometer im Umkreis, höchstens die der Qualitätsstufe */
export function peopleCount(clock: TrafficClock, level: QualityLevel, weightedKm: number): number {
  return Math.min(PEOPLE[level].people, Math.round(PEOPLE_DENSITY * weightedKm * peopleShare(clock)));
}

/**
 * Weiter weg (Abstand Kamera–Blickpunkt) ist eine Figur nur wenige Pixel groß: nicht zeichnen und nicht rechnen. Der
 * Startblick liegt am Desktop darüber, so zeichnet die Seite nach dem Laden nicht ständig neu.
 */
export const PEOPLE_DISTANCE = 400;
export const PEOPLE_MIN_RADIUS = 150;

/** Umkreis um den Blickpunkt, in dem Menschen gehen: folgt dem Abstand der Kamera */
export function peopleRadius(distance: number): number {
  return Math.min(PEOPLE_DISTANCE, Math.max(PEOPLE_MIN_RADIUS, distance));
}

// ---- Wege ------------------------------------------------------------------------------------------------------

/** Zu Fuß erlaubt, nicht privat, keine Unterführung (dort lägen die Figuren unter Gleis oder Straße) */
export function canWalk(graph: PathGraph, edge: number): boolean {
  const flags = graph.edgeFlags[edge] ?? 0;
  return (flags & FLAG.foot) !== 0 && (flags & (FLAG.footPrivate | FLAG.tunnel)) === 0;
}

/** Wie gern jemand einen Weg nimmt: Fußgängerzone und Fußwege oft, Zufahrten, Feld- und Reitwege selten. Gesetzt. */
const WEIGHT: Record<number, number> = {
  [KIND.main]: 1.5,
  [KIND.district]: 1.2,
  [KIND.street]: 1,
  [KIND.pedestrian]: 3,
  [KIND.service]: 0.3,
  [KIND.track]: 0.15,
  [KIND.footway]: 1.5,
  [KIND.path]: 0.6,
  [KIND.cycleway]: 0.8,
  [KIND.steps]: 1,
  [KIND.bridleway]: 0.1,
  [KIND.other]: 0.3,
};

export function walkWeight(graph: PathGraph, edge: number): number {
  return WEIGHT[graph.edgeKind[edge] ?? KIND.other] ?? 0.3;
}

/**
 * Abstand vom Fahrbahnrand nach innen (m): An Straßen gehen sie am Rand, wo der Gehweg wäre. So bleibt die Figur
 * (60 cm breit) neben den Autos, die auf einer Ortsstraße bis 2,3 m neben der Mitte reichen (traffic.ts, LANE_STREET).
 */
export const KERB = 0.3;
/** Abstand von der Wegmitte auf Fußwegen und in der Fußgängerzone (m), damit Entgegenkommende aneinander vorbeigehen */
const BESIDE = 0.4;
const BESIDE_ZONE = 1.2;

/** Abstand von der Wegmitte (m) je Klasse des Wegs: an Straßen am Rand, sonst fast mittig */
export function walkOffset(kind: number): number {
  if (kind === KIND.main || kind === KIND.district || kind === KIND.street) {
    return (WAYS[kind]?.width ?? 6) / 2 - KERB;
  }
  return kind === KIND.pedestrian ? BESIDE_ZONE : BESIDE;
}

/** Höhe des gezeichneten Wegs über dem Boden: Straßen wie die Autos (WAYS 1–3), sonst die der Fußwege (WAYS 6) */
export function walkSurface(kind: number): number {
  if (kind === KIND.main || kind === KIND.district || kind === KIND.street) {
    return WAYS[kind]?.y ?? 0;
  }
  return WAYS[kind === KIND.pedestrian ? 3 : 6]?.y ?? 0;
}

/** Gehtempo wie in der Routenplanung (4,8 km/h), in m/s; auf Treppen halb so schnell */
export const WALK = 4.8 / 3.6;
const STEPS = 0.5;
/** Wie schnell jemand die Seite des Wegs wechselt (m/s), damit er an einer Kreuzung nicht springt */
const SIDESTEP = 1.2;
export const CLOTHES = 8;
export const SKINS = 4;

export interface Person {
  edge: number;
  /** true: von edgeA nach edgeB */
  forward: boolean;
  /** Weg auf der Kante in Gehrichtung (m) */
  s: number;
  /** Jeder geht etwas anders: Anteil von WALK */
  factor: number;
  /** Seite des Wegs: 1 rechts der Gehrichtung, −1 links */
  side: 1 | -1;
  /** Abstand von der Wegmitte nach rechts der Gehrichtung (m); nähert sich dem der Kante */
  lateral: number;
  next: number;
  nextForward: boolean;
  /** Farbe der Kleidung und des Kopfs (Index in die Paletten von webgl/People.ts) */
  clothes: number;
  skin: number;
  /** Körpergröße als Anteil der gezeichneten Figur */
  size: number;
}

/** Wegenetz mit dem, was die Menschen je Bild brauchen: begehbare Kanten, ihre Mitte und der Weg entlang der Punkte */
export interface WalkNet {
  graph: PathGraph;
  walkable: number[];
  midX: Float64Array;
  midZ: Float64Array;
  /** Weg vom Anfang der Kante bis zu jedem ihrer Punkte (m), gleich lang wie graph.points / 2 */
  along: Float64Array;
  /** Länge des Linienzugs je Kante (m); die Länge im Netz ist auf Dezimeter gerundet */
  length: Float64Array;
}

export function walkNet(graph: PathGraph): WalkNet {
  const edges = graph.edgeA.length;
  const net: WalkNet = { graph, walkable: [], midX: new Float64Array(edges), midZ: new Float64Array(edges), along: new Float64Array(graph.points.length / 2), length: new Float64Array(edges) };
  for (let e = 0; e < edges; e++) {
    const start = graph.pointStart[e] ?? 0;
    const end = (graph.pointStart[e + 1] ?? start + 1) - 1;
    let sum = 0;
    for (let k = start + 1; k <= end; k++) {
      sum += Math.hypot((graph.points[k * 2] ?? 0) - (graph.points[(k - 1) * 2] ?? 0), (graph.points[k * 2 + 1] ?? 0) - (graph.points[(k - 1) * 2 + 1] ?? 0));
      net.along[k] = sum;
    }
    net.length[e] = sum;
    net.midX[e] = ((graph.points[start * 2] ?? 0) + (graph.points[end * 2] ?? 0)) / 2;
    net.midZ[e] = ((graph.points[start * 2 + 1] ?? 0) + (graph.points[end * 2 + 1] ?? 0)) / 2;
    if (canWalk(graph, e) && sum > 0) {
      net.walkable.push(e);
    }
  }
  return net;
}

/** Richtung, mit der eine Kante einen Knoten verlässt (Einheitsvektor) */
function leaving(graph: PathGraph, edge: number, fromA: boolean): [number, number] {
  const start = graph.pointStart[edge] ?? 0;
  const end = (graph.pointStart[edge + 1] ?? 0) - 1;
  const [p, q] = fromA ? [start, start + 1] : [end, end - 1];
  const dx = (graph.points[q * 2] ?? 0) - (graph.points[p * 2] ?? 0);
  const dz = (graph.points[q * 2 + 1] ?? 0) - (graph.points[p * 2 + 1] ?? 0);
  const length = Math.hypot(dx, dz) || 1;
  return [dx / length, dz / length];
}

/** Nächste Kante am Ende von (edge, forward): zufällig nach Gewicht, geradeaus lieber; umkehren nur am Ende */
export function chooseWalk(graph: PathGraph, edge: number, forward: boolean, random: () => number): { edge: number; forward: boolean } {
  const node = forward ? (graph.edgeB[edge] ?? 0) : (graph.edgeA[edge] ?? 0);
  const [hx, hz] = leaving(graph, edge, !forward);
  const options: { edge: number; forward: boolean; weight: number }[] = [];
  let total = 0;
  for (let k = graph.adjStart[node] ?? 0; k < (graph.adjStart[node + 1] ?? 0); k++) {
    const other = graph.adjEdge[k] ?? 0;
    if (!canWalk(graph, other)) {
      continue;
    }
    // Eine Schleife hängt mit beiden Enden am Knoten; jedes Ende ist eine eigene Möglichkeit
    for (const fromA of [true, false]) {
      if ((fromA ? graph.edgeA[other] : graph.edgeB[other]) !== node || (other === edge && fromA !== forward)) {
        continue;
      }
      const [dx, dz] = leaving(graph, other, fromA);
      // hx, hz zeigt in die Kante zurück, aus der die Figur kommt: geradeaus heißt entgegengesetzt
      const weight = walkWeight(graph, other) * (0.35 + Math.max(0, -(dx * hx + dz * hz)));
      options.push({ edge: other, forward: fromA, weight });
      total += weight;
    }
  }
  let pick = random() * total;
  for (const option of options) {
    pick -= option.weight;
    if (pick <= 0) {
      return { edge: option.edge, forward: option.forward };
    }
  }
  const last = options[options.length - 1];
  return last === undefined ? { edge, forward: !forward } : { edge: last.edge, forward: last.forward };
}

/** Lage einer Figur: Füße auf dem Weg, Drehung um die Hochachse (Blick längs x) */
export interface PersonPlace {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

/** Punkt am Boden, an dem eine Figur steht, und ihre Gehrichtung (Einheitsvektor) */
function personSpot(net: WalkNet, person: Person): { x: number; z: number; ux: number; uz: number } {
  const g = net.graph;
  const e = person.edge;
  const length = net.length[e] ?? 1;
  const at = Math.min(length, Math.max(0, person.forward ? person.s : length - person.s));
  const start = g.pointStart[e] ?? 0;
  const end = (g.pointStart[e + 1] ?? 1) - 1;
  let k = start;
  while (k < end - 1 && (net.along[k + 1] ?? 0) < at) {
    k += 1;
  }
  const x0 = g.points[k * 2] ?? 0;
  const z0 = g.points[k * 2 + 1] ?? 0;
  const x1 = g.points[(k + 1) * 2] ?? x0;
  const z1 = g.points[(k + 1) * 2 + 1] ?? z0;
  const segment = (net.along[k + 1] ?? 0) - (net.along[k] ?? 0) || 1;
  const t = (at - (net.along[k] ?? 0)) / segment;
  let ux = (x1 - x0) / segment;
  let uz = (z1 - z0) / segment;
  if (!person.forward) {
    ux = -ux;
    uz = -uz;
  }
  // Rechts der Gehrichtung liegt (−uz, ux) (x nach Osten, z nach Süden)
  return { x: x0 + (x1 - x0) * t - uz * person.lateral, z: z0 + (z1 - z0) * t + ux * person.lateral, ux, uz };
}

export function personPlace(net: WalkNet, person: Person, height: HeightAt): PersonPlace {
  const { x, z, ux, uz } = personSpot(net, person);
  return { x, y: height(x, z) + walkSurface(net.graph.edgeKind[person.edge] ?? KIND.other), z, yaw: -Math.atan2(uz, ux) };
}

/** Luft zwischen Figur und Auto (m); mehr als die Autos für sich rechnen (traffic.ts), sonst warten beide aufeinander */
const CLEAR = WALKER + 0.1;
/** So viele Sekunden Fahrt vor einem Auto betritt niemand */
const AHEAD = 1;
/** Autos, die weiter weg sind (m, dazu ihre Fahrt in AHEAD), prüft eine Figur nicht */
const REACH = 12;

/** Liegt der Punkt im Auto oder dort, wo es gleich ist? */
function inWay(body: CarBody, x: number, z: number): boolean {
  const dx = x - body.x;
  const dz = z - body.z;
  const along = dx * body.ux + dz * body.uz;
  const across = dz * body.ux - dx * body.uz;
  return Math.abs(across) < body.width / 2 + CLEAR && along > -body.length / 2 - CLEAR && along < body.length / 2 + CLEAR + body.v * AHEAD;
}

/**
 * Die Menschen um den Blickpunkt. step() lässt sie gehen, fill() passt ihre Zahl an. Rein: kein three.js, Zufall von
 * außen, damit sich alles in Tests nachrechnen lässt. Sie weichen niemandem aus und warten nur, wo sie sonst in ein
 * Auto oder dicht davor liefen (/methodik).
 */
export class PeopleModel {
  readonly people: Person[] = [];
  readonly net: WalkNet;

  constructor(
    graph: PathGraph,
    private readonly random: () => number = seeded(2),
  ) {
    this.net = walkNet(graph);
  }

  /** Begehbare Kanten, deren Mitte zwischen inner und radius um (cx, cz) liegt */
  private around(cx: number, cz: number, inner: number, radius: number): number[] {
    const net = this.net;
    return net.walkable.filter((e) => {
      const d = Math.hypot((net.midX[e] ?? 0) - cx, (net.midZ[e] ?? 0) - cz);
      return d <= radius && d >= inner;
    });
  }

  /** Wegkilometer im Umkreis, gewichtet wie beim Verteilen */
  weightedKm(cx: number, cz: number, radius: number): number {
    const net = this.net;
    return this.around(cx, cz, 0, radius).reduce((sum, e) => sum + (net.length[e] ?? 0) * walkWeight(net.graph, e), 0) / 1000;
  }

  /**
   * Zahl der Menschen auf count bringen: neue im Umkreis um (cx, cz), zu viele fallen weg (die am weitesten entfernten
   * zuerst). Wer weiter als LEAVE × radius weg ist, taucht im Ring zwischen radius/2 und radius neu auf; ring false:
   * überall im Umkreis (beim ersten Mal und nach einem Sprung des Blickpunkts).
   */
  fill(count: number, cx: number, cz: number, ring = true, radius = PEOPLE_DISTANCE): void {
    const net = this.net;
    const distance = (person: Person) => Math.hypot((net.midX[person.edge] ?? 0) - cx, (net.midZ[person.edge] ?? 0) - cz);
    const all = this.around(cx, cz, 0, radius);
    const outer = ring ? this.around(cx, cz, radius / 2, radius) : [];
    const candidates = outer.length > 0 ? outer : all;
    if (candidates.length === 0) {
      this.people.length = 0;
      return;
    }
    for (const person of this.people) {
      if (distance(person) > LEAVE * radius) {
        this.spawn(person, candidates);
      }
    }
    if (this.people.length > count) {
      this.people.sort((a, b) => distance(a) - distance(b));
      this.people.length = Math.max(0, count);
    }
    while (this.people.length < count) {
      const person: Person = {
        edge: 0,
        forward: true,
        s: 0,
        factor: 0.8 + 0.35 * this.random(),
        side: this.random() < 0.5 ? 1 : -1,
        lateral: 0,
        next: 0,
        nextForward: true,
        clothes: Math.floor(this.random() * CLOTHES),
        skin: Math.floor(this.random() * SKINS),
        size: 0.9 + 0.15 * this.random(),
      };
      this.spawn(person, candidates);
      this.people.push(person);
    }
  }

  /** Setzt person auf eine zufällige der Kanten, gewichtet nach Länge und Gewicht des Wegs */
  private spawn(person: Person, candidates: readonly number[]): void {
    const g = this.net.graph;
    const weight = (e: number) => (this.net.length[e] ?? 0) * walkWeight(g, e);
    let r = this.random() * candidates.reduce((sum, e) => sum + weight(e), 0);
    let edge = candidates[candidates.length - 1] ?? 0;
    for (const e of candidates) {
      r -= weight(e);
      if (r <= 0) {
        edge = e;
        break;
      }
    }
    person.edge = edge;
    person.forward = this.random() < 0.5;
    person.s = this.random() * (this.net.length[edge] ?? 0);
    person.lateral = person.side * walkOffset(g.edgeKind[edge] ?? KIND.other);
    const next = chooseWalk(g, edge, person.forward, this.random);
    person.next = next.edge;
    person.nextForward = next.forward;
  }

  /**
   * Alle um dt Sekunden weiter. Wer mit dem Schritt in ein Auto (cars) oder dicht davor geriete, bleibt stehen, bis es
   * vorbei ist; wer schon in seinem Weg ist, geht weiter, das Auto bremst (traffic.ts).
   */
  step(dt: number, cars: readonly CarBody[] = []): void {
    for (const person of this.people) {
      if (cars.length === 0) {
        this.walk(person, dt);
        continue;
      }
      const from = personSpot(this.net, person);
      const near = cars.filter((car) => Math.abs(car.x - from.x) < REACH + car.v * AHEAD && Math.abs(car.z - from.z) < REACH + car.v * AHEAD);
      if (near.length === 0) {
        this.walk(person, dt);
        continue;
      }
      const before = { ...person };
      this.walk(person, dt);
      const to = personSpot(this.net, person);
      if (near.some((car) => inWay(car, to.x, to.z) && !inWay(car, from.x, from.z))) {
        Object.assign(person, before);
      }
    }
  }

  private walk(person: Person, dt: number): void {
    const g = this.net.graph;
    const slow = ((g.edgeFlags[person.edge] ?? 0) & FLAG.steps) !== 0 ? STEPS : 1;
    person.s += WALK * person.factor * slow * dt;
    let guard = 0;
    while (person.s >= (this.net.length[person.edge] ?? 1) && guard++ < 8) {
      person.s -= this.net.length[person.edge] ?? 1;
      person.edge = person.next;
      person.forward = person.nextForward;
      const next = chooseWalk(g, person.edge, person.forward, this.random);
      person.next = next.edge;
      person.nextForward = next.forward;
    }
    const wanted = person.side * walkOffset(g.edgeKind[person.edge] ?? KIND.other);
    const move = Math.min(Math.abs(wanted - person.lateral), SIDESTEP * dt);
    person.lateral += Math.sign(wanted - person.lateral) * move;
  }
}
