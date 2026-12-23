/**
 * Wegenetz aus public/city/osm/paths.bin (scripts/city/FORMAT.md, Abschnitt „Wegenetz“), rein und ohne Netz. Die
 * Referenz zum Lesen ist decode_paths in scripts/city/paths.py.
 */
import { FormatError, header, Reader } from '../decode';

export const SECTION_NAMES = 10;
export const SECTION_NODES = 11;
export const SECTION_EDGES = 12;
export const SECTION_PLATFORMS = 13;

/** Merkmale einer Kante (Bits wie in scripts/city/paths.py) */
export const FLAG = {
  foot: 1 << 0,
  bikeForward: 1 << 1,
  bikeBackward: 1 << 2,
  footPrivate: 1 << 3,
  bikePrivate: 1 << 4,
  dismount: 1 << 5,
  lit: 1 << 6,
  unlit: 1 << 7,
  paved: 1 << 8,
  unpaved: 1 << 9,
  steps: 1 << 10,
  tunnel: 1 << 11,
  bridge: 1 << 12,
} as const;

/** Merkmal eines Knotens: Bahnübergang */
export const LEVEL_CROSSING = 1;

/** Klassen der Kanten (FORMAT.md) */
export const KIND = {
  main: 1,
  district: 2,
  street: 3,
  pedestrian: 4,
  service: 5,
  track: 6,
  footway: 7,
  path: 8,
  cycleway: 9,
  steps: 10,
  bridleway: 11,
  other: 12,
} as const;

/**
 * Das Netz in Metern. Kante e läuft von edgeA[e] nach edgeB[e]; ihre Punkte (mit beiden Endknoten) stehen in points
 * ab pointStart[e] bis pointStart[e + 1] (je x, z). Die Kanten eines Knotens n stehen in adjEdge ab adjStart[n].
 */
export interface PathGraph {
  nodeX: Float64Array;
  nodeZ: Float64Array;
  nodeFlags: Uint8Array;
  edgeA: Uint32Array;
  edgeB: Uint32Array;
  edgeFlags: Uint32Array;
  edgeKind: Uint8Array;
  edgeName: Uint32Array;
  edgeLength: Float64Array;
  pointStart: Uint32Array;
  points: Float64Array;
  adjStart: Uint32Array;
  adjEdge: Uint32Array;
  /** Straßennamen; Name k der Kanten ist names[k - 1], 0 heißt ohne Namen */
  names: string[];
  /** Wegpunkt je Bahnsteig (Gleisnummer) */
  platforms: Map<number, { x: number; z: number }>;
}

export function decodePaths(buffer: ArrayBuffer): PathGraph {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  header(view);
  const names: string[] = [];
  const nodes: number[] = [];
  const nodeFlags: number[] = [];
  const edges: { a: number; b: number; flags: number; kind: number; name: number; length: number; inner: Int32Array }[] = [];
  const platforms = new Map<number, { x: number; z: number }>();
  const text = new TextDecoder();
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
    if (kind === SECTION_NAMES) {
      for (let k = 0; k < count; k++) {
        const size = r.uvar();
        const from = r.position();
        names.push(text.decode(bytes.subarray(from, from + size)));
        r.skip(from + size);
      }
    } else if (kind === SECTION_NODES) {
      let x = 0;
      let z = 0;
      for (let k = 0; k < count; k++) {
        x += r.svar();
        z += r.svar();
        nodes.push(x, z);
        nodeFlags.push(r.u8());
      }
    } else if (kind === SECTION_EDGES) {
      let a = 0;
      for (let k = 0; k < count; k++) {
        a += r.uvar();
        const b = a + r.uvar();
        const flags = r.uvar();
        const edgeKind = r.u8();
        const name = r.uvar();
        const dm = r.uvar();
        const inner = r.polyline(nodes[a * 2] ?? 0, nodes[a * 2 + 1] ?? 0);
        if (b * 2 >= nodes.length) {
          throw new FormatError(`edge to unknown node ${b}`);
        }
        edges.push({ a, b, flags, kind: edgeKind, name, length: dm / 10, inner });
      }
    } else if (kind === SECTION_PLATFORMS) {
      for (let k = 0; k < count; k++) {
        const ref = r.uvar();
        platforms.set(ref, { x: r.svar() / 10, z: r.svar() / 10 });
      }
    }
    outer.skip(start + length);
  }

  const nodeCount = nodeFlags.length;
  const graph: PathGraph = {
    nodeX: new Float64Array(nodeCount),
    nodeZ: new Float64Array(nodeCount),
    nodeFlags: Uint8Array.from(nodeFlags),
    edgeA: new Uint32Array(edges.length),
    edgeB: new Uint32Array(edges.length),
    edgeFlags: new Uint32Array(edges.length),
    edgeKind: new Uint8Array(edges.length),
    edgeName: new Uint32Array(edges.length),
    edgeLength: new Float64Array(edges.length),
    pointStart: new Uint32Array(edges.length + 1),
    points: new Float64Array(edges.reduce((sum, e) => sum + e.inner.length + 4, 0)),
    adjStart: new Uint32Array(nodeCount + 1),
    adjEdge: new Uint32Array(edges.length * 2),
    names,
    platforms,
  };
  for (let n = 0; n < nodeCount; n++) {
    graph.nodeX[n] = (nodes[n * 2] ?? 0) / 10;
    graph.nodeZ[n] = (nodes[n * 2 + 1] ?? 0) / 10;
  }
  let offset = 0;
  const degree = new Uint32Array(nodeCount);
  edges.forEach((edge, e) => {
    graph.edgeA[e] = edge.a;
    graph.edgeB[e] = edge.b;
    graph.edgeFlags[e] = edge.flags;
    graph.edgeKind[e] = edge.kind;
    graph.edgeName[e] = edge.name;
    graph.edgeLength[e] = edge.length;
    graph.pointStart[e] = offset / 2;
    graph.points[offset++] = graph.nodeX[edge.a] ?? 0;
    graph.points[offset++] = graph.nodeZ[edge.a] ?? 0;
    for (const value of edge.inner) {
      graph.points[offset++] = value / 10;
    }
    graph.points[offset++] = graph.nodeX[edge.b] ?? 0;
    graph.points[offset++] = graph.nodeZ[edge.b] ?? 0;
    degree[edge.a] = (degree[edge.a] ?? 0) + 1;
    degree[edge.b] = (degree[edge.b] ?? 0) + 1;
  });
  graph.pointStart[edges.length] = offset / 2;
  for (let n = 0; n < nodeCount; n++) {
    graph.adjStart[n + 1] = (graph.adjStart[n] ?? 0) + (degree[n] ?? 0);
  }
  const fill = graph.adjStart.slice(0, nodeCount);
  edges.forEach((edge, e) => {
    for (const node of [edge.a, edge.b]) {
      const slot = fill[node] ?? 0;
      graph.adjEdge[slot] = e;
      fill[node] = slot + 1;
    }
  });
  return graph;
}

/** Lädt das Netz erst mit der Routenplanung (nicht beim Start der Seite) */
export async function loadPaths(base = '/city', fetcher: typeof fetch = fetch): Promise<PathGraph> {
  const response = await fetcher(`${base}/osm/paths.bin`);
  if (!response.ok) {
    throw new Error(`paths.bin: HTTP ${response.status}`);
  }
  return decodePaths(await response.arrayBuffer());
}
