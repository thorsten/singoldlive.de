/**
 * Das Gelände, wie die Stadt es zeichnet (docs/PLAN.md 5.7): das Höhenraster aus den Bodenhöhen der LoD2-Gebäude
 * (terrain.ts), einmal geformt nach Gleisen und Wasserläufen aus OpenStreetMap. Rein, ohne WebGL.
 *
 * Der Hauptthread formt das Raster einmal und gibt dasselbe Ergebnis dem Worker der Kacheln. Danach fragen alle nur
 * noch groundAt(): Boden, Wege, Gebäude und Bäume im Worker, Züge, Bahnsteige, Ladesäulen, Schilder, Route und
 * Kamera im Hauptthread. Ohne Raster ist der Boden überall 0 (die flache Stadt).
 *
 * - Gleise: Die Höhe entlang des Zugwegs ist stark geglättet und steigt höchstens 1 %; in einem Streifen um die Gleise
 *   liegt das Raster genau auf dieser Höhe, daneben geht es weich ins Gelände über.
 * - Wasser: Entlang des Laufs (OpenStreetMap zeichnet Wasserläufe in Fließrichtung) steigt der Spiegel nie; quer ist
 *   er waagerecht. Das Bett liegt im Raster unter dem Spiegel.
 * Die Rasterdatei selbst bleibt reines LoD2; die Formung entsteht erst im Browser.
 */
import { decodeTile } from './decode';
import { metres, type Point2 } from './geometry/polygon';
import { decodeTerrain, heightAt, simplify, type Terrain } from './terrain';
import { trackRoutes } from './trains';

export type HeightAt = (x: number, z: number) => number;

/** Die flache Stadt */
export const FLAT: HeightAt = () => 0;

/** Gleise: Steigung höchstens grade; Raster bis core Meter neben einem Gleis auf der Gleishöhe, bis outer übergehend */
export const TRACK = { grade: 0.01, core: 14, outer: 45, sample: 10, window: 200 } as const;
/** Wasser: Stützpunkte alle sample Meter; das Bett reicht margin Meter über das Ufer, bis outer Meter übergehend */
export const WATER = { sample: 5, margin: 2, outer: 14, depth: 0.2 } as const;

/** Ein Wasserlauf mit seinem Spiegel: Stützpunkte in Fließrichtung, Spiegel je Stützpunkt (Meter, relativ zur Basis) */
export interface WaterCourse {
  width: number;
  points: Point2[];
  levels: number[];
}

/**
 * Unterführungen unter Bahnbrücken (scripts/city/underpass.py): Das Gleisbett liegt bed Meter über dem Boden
 * (geometry/ground.ts, WAYS[7]), die Brücke ist deck Meter dick; darunter bleibt die lichte Höhe frei, und die Fahrbahn
 * liegt roadLift über dem Boden. Entlang der Straße fällt der Boden höchstens um grade je Meter zur Brücke ab und bleibt
 * flat Meter vor und hinter der Kreuzung eben; bis core Meter neben der Straße genau so tief, bis core + blend
 * übergehend. Entlang des Gleises fehlen Gleisbett und Schienen der Kacheln, soweit der Einschnitt reicht (span, bei
 * schräger Kreuzung länger, mindestens cut); dort steht die Brücke.
 */
export const BRIDGE = { bed: 1.3, rail: 1.55, deck: 1.2, roadLift: 1.4, grade: 0.07, flat: 12, core: 6, blend: 10, cut: 13 } as const;

/** Eine Unterführung, wie das Gelände sie geformt hat: Kreuzung, Straße, Gleishöhe und Boden unter der Brücke */
export interface UnderpassGround {
  x: number;
  z: number;
  clearance: number;
  points: Point2[];
  /** Gleishöhe (Boden unter dem Gleisbett) an der Kreuzung */
  track: number;
  /** Boden unter der Brücke */
  floor: number;
  /** So weit reicht der Einschnitt entlang des Gleises von der Kreuzung aus (halbe Länge der Brücke) */
  span: number;
}

/** Raster mit Formung, dazu Gleishöhe und Wasserspiegel, aus denen es geformt ist */
export interface Ground extends Terrain {
  /** Gleishöhe entlang des Bezugsgleises; null ohne Zugwege */
  track: { points: Point2[]; levels: number[] } | null;
  water: WaterCourse[];
  underpasses: UnderpassGround[];
}

/**
 * Höhe der Gleise: im Raster genau der gezeichnete Boden (dort ist er nach der Gleishöhe geformt, die Wagen stehen nie
 * darunter); jenseits davon (die Zugwege reichen über die Stadt hinaus, das Raster wiederholt dort seinen Rand) die
 * Gleishöhe am nächsten Punkt des Bezugsgleises, damit die Fahrt glatt bleibt. Ohne Gleishöhe: der Boden.
 */
export function trackHeight(ground: Terrain | null): HeightAt {
  const track = ground !== null && 'track' in ground ? (ground as Ground).track : null;
  if (ground === null || track === null) {
    return groundAt(ground);
  }
  const x1 = ground.x0 + (ground.columns - 1) * ground.step;
  const z1 = ground.z0 + (ground.rows - 1) * ground.step;
  // Das Höhere aus Boden und Gleishöhe: Über einer Unterführung fährt der Zug auf der Brücke, nicht im Einschnitt
  // darunter; sonst liegt der Boden am Gleis auf der Gleishöhe (bis auf die Vereinfachung) und der Zug nie darunter
  return (x, z) => {
    const level = nearestValue(track.points, track.levels, x, z).value;
    return x >= ground.x0 && x <= x1 && z >= ground.z0 && z <= z1 ? Math.max(heightAt(ground, x, z), level) : level;
  };
}

/** Teile eines Linienzugs außerhalb der Kreise (alle step Meter geprüft): Gleise ohne die Stücke über Unterführungen */
export function outsideCircles(points: readonly Point2[], circles: readonly { x: number; z: number; r: number }[], step = 1): Point2[][] {
  if (circles.length === 0) {
    return points.length > 1 ? [points.slice()] : [];
  }
  const inside = ([x, z]: Point2) => circles.some((c) => Math.hypot(c.x - x, c.z - z) < c.r);
  const parts: Point2[][] = [];
  let current: Point2[] = [];
  for (const point of resample(points, step)) {
    if (inside(point)) {
      if (current.length > 1) {
        parts.push(current);
      }
      current = [];
    } else {
      current.push(point);
    }
  }
  if (current.length > 1) {
    parts.push(current);
  }
  return parts;
}

/** Höhe des Bodens; ohne Raster 0 */
export function groundAt(terrain: Terrain | null): HeightAt {
  return terrain === null ? FLAT : (x, z) => heightAt(terrain, x, z);
}

/** Linienzug in gleich lange Stücke von höchstens step Metern; die Ecken bleiben erhalten */
export function resample(points: readonly Point2[], step: number): Point2[] {
  const result: Point2[] = [];
  points.forEach(([x, z], index) => {
    if (index > 0) {
      const [u, w] = points[index - 1] as Point2;
      const pieces = Math.ceil(Math.hypot(x - u, z - w) / step);
      for (let k = 1; k < pieces; k++) {
        result.push([u + ((x - u) * k) / pieces, w + ((z - w) * k) / pieces]);
      }
    }
    result.push([x, z]);
  });
  return result;
}

/** Richtung (Einheitsvektor) eines Linienzugs am Stützpunkt, der (x, z) am nächsten liegt */
function directionNear(points: readonly Point2[], x: number, z: number): Point2 {
  const k = nearestIndex(points, x, z);
  const [a, b] = points[Math.max(0, k - 1)] as Point2;
  const [c, d] = points[Math.min(points.length - 1, k + 1)] as Point2;
  const length = Math.hypot(c - a, d - b) || 1;
  return [(c - a) / length, (d - b) / length];
}

/**
 * Halbe Länge der Brücke entlang des Gleises: so weit, wie der Einschnitt (core + blend neben der Straße) das Gleis
 * berührt. Kreuzt die Straße schräg, reicht er weiter; mindestens BRIDGE.cut, höchstens 60 m.
 */
export function bridgeSpan(road: readonly Point2[], track: readonly Point2[], x: number, z: number): number {
  const [rx, rz] = directionNear(road, x, z);
  const [tx, tz] = directionNear(track, x, z);
  const sine = Math.abs(rx * tz - rz * tx);
  return Math.min(60, Math.max(BRIDGE.cut, (BRIDGE.core + BRIDGE.blend) / Math.max(sine, 0.25) + 2));
}

/** Index des Stützpunkts, der (x, z) am nächsten liegt */
function nearestIndex(points: readonly Point2[], x: number, z: number): number {
  let best = 0;
  points.forEach(([px, pz], k) => {
    const [bx, bz] = points[best] as Point2;
    if (Math.hypot(px - x, pz - z) < Math.hypot(bx - x, bz - z)) {
      best = k;
    }
  });
  return best;
}

function lengths(points: readonly Point2[]): number[] {
  const at = [0];
  for (let k = 1; k < points.length; k++) {
    const [a, b] = points[k - 1] as Point2;
    const [c, d] = points[k] as Point2;
    at.push((at[k - 1] ?? 0) + Math.hypot(c - a, d - b));
  }
  return at;
}

/**
 * Begrenzt die Steigung einer Höhenfolge (Abstände at, Meter): untere und obere Hülle mit höchstens grade, dann deren
 * Mittel. Das Mittel zweier Folgen mit begrenzter Steigung ist wieder begrenzt und liegt nicht systematisch tiefer.
 */
export function limitGrade(values: readonly number[], at: readonly number[], grade: number): number[] {
  const low = [...values];
  const high = [...values];
  for (let k = 1; k < values.length; k++) {
    const step = grade * ((at[k] ?? 0) - (at[k - 1] ?? 0));
    low[k] = Math.min(low[k] as number, (low[k - 1] as number) + step);
    high[k] = Math.max(high[k] as number, (high[k - 1] as number) - step);
  }
  for (let k = values.length - 2; k >= 0; k--) {
    const step = grade * ((at[k + 1] ?? 0) - (at[k] ?? 0));
    low[k] = Math.min(low[k] as number, (low[k + 1] as number) + step);
    high[k] = Math.max(high[k] as number, (high[k + 1] as number) - step);
  }
  return low.map((value, k) => (value + (high[k] as number)) / 2);
}

/** Gleitendes Mittel über window Meter (halbe Breite) entlang der Strecke */
function smooth(values: readonly number[], at: readonly number[], window: number): number[] {
  return values.map((_, k) => {
    let sum = 0;
    let count = 0;
    for (let n = k; n >= 0 && (at[k] ?? 0) - (at[n] ?? 0) <= window; n--) {
      sum += values[n] as number;
      count += 1;
    }
    for (let n = k + 1; n < values.length && (at[n] ?? 0) - (at[k] ?? 0) <= window; n++) {
      sum += values[n] as number;
      count += 1;
    }
    return sum / count;
  });
}

/** Gleishöhe entlang eines Zugwegs: Stützpunkte alle TRACK.sample Meter, geglättet und auf TRACK.grade begrenzt */
export function trackProfile(points: readonly Point2[], raw: HeightAt): { points: Point2[]; levels: number[] } {
  const samples = resample(points, TRACK.sample);
  const at = lengths(samples);
  const levels = limitGrade(
    smooth(
      samples.map(([x, z]) => raw(x, z)),
      at,
      TRACK.window,
    ),
    at,
    TRACK.grade,
  );
  return { points: samples, levels };
}

/** Wasserspiegel entlang eines Laufs: an jedem Stützpunkt der tiefste Boden quer zum Lauf, nie höher als davor */
export function waterCourse(points: readonly Point2[], width: number, raw: HeightAt, start = Number.POSITIVE_INFINITY): WaterCourse {
  const samples = resample(points, WATER.sample);
  const r = width / 2;
  let previous = start;
  const levels = samples.map(([x, z], k) => {
    const [a, b] = samples[Math.max(0, k - 1)] as Point2;
    const [c, d] = samples[Math.min(samples.length - 1, k + 1)] as Point2;
    const length = Math.hypot(c - a, d - b) || 1;
    const nx = (-(d - b) / length) * r;
    const nz = ((c - a) / length) * r;
    const level = Math.min(previous, raw(x, z), raw(x + nx, z + nz), raw(x - nx, z - nz));
    previous = level;
    return level;
  });
  return { width, points: samples, levels };
}

/** Nächster Punkt eines Linienzugs mit Wert: Abstand und Wert dort (linear zwischen den Stützpunkten) */
export function nearestValue(points: readonly Point2[], values: readonly number[], x: number, z: number): { distance: number; value: number } {
  let best = { distance: Number.POSITIVE_INFINITY, value: values[0] ?? 0 };
  for (let k = 1; k < points.length; k++) {
    const [a, b] = points[k - 1] as Point2;
    const [c, d] = points[k] as Point2;
    const dx = c - a;
    const dz = d - b;
    const t = Math.max(0, Math.min(1, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz || 1)));
    const distance = Math.hypot(a + dx * t - x, b + dz * t - z);
    if (distance < best.distance) {
      best = { distance, value: (values[k - 1] as number) + ((values[k] as number) - (values[k - 1] as number)) * t };
    }
  }
  return best;
}

/** Spiegel des nächsten Wasserlaufs, wenn (x, z) höchstens reach Meter neben seinem Ufer liegt; sonst null */
export function waterLevel(ground: Pick<Ground, 'water'>, x: number, z: number, reach = 1): number | null {
  let best: { distance: number; value: number } | null = null;
  for (const course of ground.water) {
    const near = nearestValue(course.points, course.levels, x, z);
    if (near.distance <= course.width / 2 + reach && (best === null || near.distance < best.distance)) {
      best = near;
    }
  }
  return best === null ? null : best.value;
}

/** Weicher Übergang: 1 bis core, 0 ab outer */
function weight(distance: number, core: number, outer: number): number {
  if (distance <= core) {
    return 1;
  }
  if (distance >= outer) {
    return 0;
  }
  const t = (outer - distance) / (outer - core);
  return t * t * (3 - 2 * t);
}

/**
 * Legt das Raster in Streifen um Linienzüge auf deren Werte: Je Knoten gilt der nächste Linienzug; bis core (je Linie)
 * genau der Wert, bis core + blend übergehend. mode 'below' senkt nur (Bett), 'level' hebt und senkt (Gleise).
 */
function corridor(
  terrain: Terrain,
  heights: Float64Array,
  lines: readonly { points: Point2[]; levels: number[]; core: number }[],
  blend: number,
  mode: 'below' | 'level',
): void {
  const { x0, z0, step, columns, rows } = terrain;
  const best = new Float64Array(heights.length).fill(Number.POSITIVE_INFINITY);
  const target = new Float64Array(heights.length);
  const cores = new Float64Array(heights.length);
  for (const line of lines) {
    const reach = line.core + blend;
    for (let k = 1; k < line.points.length; k++) {
      const [a, b] = line.points[k - 1] as Point2;
      const [c, d] = line.points[k] as Point2;
      const dx = c - a;
      const dz = d - b;
      const c0 = Math.max(0, Math.floor((Math.min(a, c) - reach - x0) / step));
      const c1 = Math.min(columns - 1, Math.ceil((Math.max(a, c) + reach - x0) / step));
      const r0 = Math.max(0, Math.floor((Math.min(b, d) - reach - z0) / step));
      const r1 = Math.min(rows - 1, Math.ceil((Math.max(b, d) + reach - z0) / step));
      for (let r = r0; r <= r1; r++) {
        for (let col = c0; col <= c1; col++) {
          const x = x0 + col * step;
          const z = z0 + r * step;
          const t = Math.max(0, Math.min(1, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz || 1)));
          const distance = Math.hypot(a + dx * t - x, b + dz * t - z);
          const node = r * columns + col;
          if (distance < reach && distance - line.core < (best[node] as number) - (cores[node] as number)) {
            best[node] = distance;
            cores[node] = line.core;
            target[node] = (line.levels[k - 1] as number) + ((line.levels[k] as number) - (line.levels[k - 1] as number)) * t;
          }
        }
      }
    }
  }
  for (let node = 0; node < heights.length; node++) {
    const distance = best[node] as number;
    if (!Number.isFinite(distance)) {
      continue;
    }
    const raw = heights[node] as number;
    const goal = mode === 'below' ? Math.min(raw, target[node] as number) : (target[node] as number);
    heights[node] = raw + (goal - raw) * weight(distance, cores[node] as number, (cores[node] as number) + blend);
  }
}

/**
 * Formt das Raster: zuerst die Betten der Wasserläufe, dann die Gleise (sie gewinnen, wo ein Bach unter der Bahn
 * durchgeht, der Damm bleibt geschlossen). tracks[0] ist der Bezug: Auch das zweite Gleis nimmt dessen Höhe, damit
 * beide Gleise und die Bahnsteige dazwischen eben liegen.
 */
export function shapeGround(
  terrain: Terrain,
  tracks: readonly (readonly Point2[])[],
  waters: readonly { width: number; points: readonly Point2[] }[],
  underpasses: readonly { x: number; z: number; clearance: number; points: readonly Point2[] }[] = [],
): Ground {
  const raw: HeightAt = (x, z) => heightAt(terrain, x, z);
  // Läufe, die am Ende eines anderen beginnen, setzen dessen Spiegel fort (mehrere Durchgänge für Ketten)
  let courses = waters.map((water) => waterCourse(water.points, water.width, raw));
  for (let pass = 0; pass < 4; pass++) {
    courses = courses.map((course, index) => {
      const [x, z] = course.points[0] as Point2;
      let start = Number.POSITIVE_INFINITY;
      courses.forEach((other, k) => {
        const [ex, ez] = other.points.at(-1) as Point2;
        if (k !== index && Math.hypot(ex - x, ez - z) < 1) {
          start = Math.min(start, other.levels.at(-1) as number);
        }
      });
      return Number.isFinite(start) && start < (course.levels[0] as number) ? waterCourse(waters[index]?.points ?? [], course.width, raw, start) : course;
    });
  }
  const heights = Float64Array.from(terrain.heights);
  const shaped: Terrain = { ...terrain, heights };
  corridor(
    shaped,
    heights,
    courses.map((course) => ({ points: course.points, levels: course.levels.map((level) => level - WATER.depth), core: course.width / 2 + WATER.margin })),
    WATER.outer,
    'below',
  );
  const [first, ...others] = tracks;
  let track: Ground['track'] = null;
  if (first !== undefined && first.length >= 2) {
    const reference = trackProfile(first, raw);
    track = reference;
    const lines = [{ ...reference, core: TRACK.core }];
    for (const other of others) {
      const points = resample(other, TRACK.sample);
      lines.push({ points, levels: points.map(([x, z]) => nearestValue(reference.points, reference.levels, x, z).value), core: TRACK.core });
    }
    corridor(shaped, heights, lines, TRACK.outer - TRACK.core, 'level');
  }
  // Unterführungen: Einschnitt entlang der Straße bis unter die Brücke (nur senken, nie heben)
  const cuts: UnderpassGround[] = [];
  if (track !== null) {
    const reference = track;
    const lines = underpasses.map((underpass) => {
      const level = nearestValue(reference.points, reference.levels, underpass.x, underpass.z).value;
      const floor = level + BRIDGE.bed - BRIDGE.deck - underpass.clearance - BRIDGE.roadLift;
      const points = resample(underpass.points, 5);
      const along = lengths(points);
      const at = along[nearestIndex(points, underpass.x, underpass.z)] ?? 0;
      const levels = points.map(([x, z], k) => Math.min(heightAt(shaped, x, z), floor + BRIDGE.grade * Math.max(0, Math.abs((along[k] ?? 0) - at) - BRIDGE.flat)));
      cuts.push({ x: underpass.x, z: underpass.z, clearance: underpass.clearance, points, track: level, floor, span: bridgeSpan(points, reference.points, underpass.x, underpass.z) });
      return { points, levels, core: BRIDGE.core };
    });
    corridor(shaped, heights, lines, BRIDGE.blend, 'below');
  }
  // Zuletzt vereinfachen: ebene Zellen zu Blöcken, an denen auch Wege und Flächen nur noch geschnitten werden
  return simplify({ ...shaped, track, water: courses, underpasses: cuts });
}

/**
 * Aus den drei Dateien des Manifests: Höhenraster (LoD2), Zugwege und Wasserläufe (OpenStreetMap). Fehlen Zugwege
 * oder Wasser (null), bleibt nur deren Formung weg; ein kaputtes Raster wirft (dann bleibt die Stadt flach).
 */
export function groundFromFiles(raster: ArrayBuffer, trains: ArrayBuffer | null, water: ArrayBuffer | null): Ground {
  const trainFile = trains === null ? null : decodeTile(trains);
  const routes = trainFile === null ? null : trackRoutes(trainFile.trains);
  const ways = water === null ? [] : decodeTile(water).ways.filter((way) => way.kind === 8);
  return shapeGround(
    decodeTerrain(raster),
    routes === null ? [] : [routes.east.points, routes.west.points],
    ways.map((way) => ({ width: way.width / 10, points: metres(way.line) })),
    (trainFile?.underpasses ?? []).map((u) => ({ x: u.x / 10, z: u.z / 10, clearance: u.clearance, points: metres(u.line) })),
  );
}

/** Grundplatte mit Gelände: Knoten alle step Meter, so weit unter dem tiefsten Boden ringsum (Meter) */
export const PLATE = { step: 40, below: 0.3 } as const;

/**
 * Grobe Grundplatte über bounds, die nie über den Boden der Kacheln ragt: Jeder Knoten liegt PLATE.below unter dem
 * tiefsten Boden im Umkreis eines Schritts (gemessen alle 10 m). Sie zeigt sich nur, wo eine Kachel noch fehlt, und
 * dann ohne Kante. Dreiecke mit der Vorderseite nach oben.
 */
export function plateMesh(
  ground: Terrain,
  bounds: { x0: number; x1: number; z0: number; z1: number },
  step: number = PLATE.step,
  below: number = PLATE.below,
): { position: Float32Array; index: Uint32Array } {
  const columns = Math.ceil((bounds.x1 - bounds.x0) / step) + 1;
  const rows = Math.ceil((bounds.z1 - bounds.z0) / step) + 1;
  const position = new Float32Array(columns * rows * 3);
  const probes = Math.ceil(step / 10);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < columns; c++) {
      const x = Math.min(bounds.x0 + c * step, bounds.x1);
      const z = Math.min(bounds.z0 + r * step, bounds.z1);
      let low = Number.POSITIVE_INFINITY;
      for (let i = -probes; i <= probes; i++) {
        for (let j = -probes; j <= probes; j++) {
          low = Math.min(low, heightAt(ground, x + (i * step) / probes, z + (j * step) / probes));
        }
      }
      position.set([x, low - below, z], (r * columns + c) * 3);
    }
  }
  const index = new Uint32Array((columns - 1) * (rows - 1) * 6);
  let k = 0;
  for (let r = 0; r + 1 < rows; r++) {
    for (let c = 0; c + 1 < columns; c++) {
      const a = r * columns + c;
      const b = a + 1;
      const d = a + columns;
      index.set([a, d, b, b, d, d + 1], k);
      k += 6;
    }
  }
  return { position, index };
}
