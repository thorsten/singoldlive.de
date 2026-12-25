/**
 * Selbst gebautes Beispiel: schreibt ein kleines Wegenetz im Format von public/city/osm/paths.bin (scripts/city/FORMAT.md),
 * damit die Tests der Routenplanung ohne die echte Datei auskommen. Koordinaten in Metern.
 */
import { FLAG } from '../engine/route/graph';

export interface TestEdge {
  a: number;
  b: number;
  flags?: number;
  kind?: number;
  name?: string;
  /** Zwischenpunkte in Metern */
  via?: [number, number][];
}

export const OPEN = FLAG.foot | FLAG.bikeForward | FLAG.bikeBackward | FLAG.lit | FLAG.paved;

export function uvar(out: number[], value: number): void {
  let v = value;
  for (;;) {
    const byte = v % 128;
    v = Math.floor(v / 128);
    if (v > 0) {
      out.push(byte | 0x80);
    } else {
      out.push(byte);
      return;
    }
  }
}

export const svar = (out: number[], value: number) => uvar(out, value >= 0 ? value * 2 : -value * 2 - 1);

export function section(out: number[], kind: number, count: number, payload: number[]): void {
  out.push(kind);
  uvar(out, count);
  uvar(out, payload.length);
  out.push(...payload);
}

export function encodeTestPaths(
  nodes: [number, number, number?][],
  edges: TestEdge[],
  platforms: [number, number, number][] = [],
): ArrayBuffer {
  const out: number[] = [...'SLCT'].map((c) => c.charCodeAt(0));
  out.push(1, 2, 0, 0, 0, 0, 0, 0);
  const names = [...new Set(edges.map((e) => e.name).filter((n): n is string => n !== undefined))].sort();
  const namePayload: number[] = [];
  for (const name of names) {
    const bytes = new TextEncoder().encode(name);
    uvar(namePayload, bytes.length);
    namePayload.push(...bytes);
  }
  section(out, 10, names.length, namePayload);
  const dm = nodes.map(([x, z]) => [Math.round(x * 10), Math.round(z * 10)] as const);
  const nodePayload: number[] = [];
  let last = [0, 0];
  nodes.forEach(([, , flags], k) => {
    const [x, z] = dm[k] ?? [0, 0];
    svar(nodePayload, x - (last[0] ?? 0));
    svar(nodePayload, z - (last[1] ?? 0));
    nodePayload.push(flags ?? 0);
    last = [x, z];
  });
  section(out, 11, nodes.length, nodePayload);
  const sorted = [...edges].sort((p, q) => p.a - q.a || p.b - q.b);
  const edgePayload: number[] = [];
  let previous = 0;
  for (const edge of sorted) {
    if (edge.b < edge.a) {
      throw new Error('test edges must run from the smaller to the larger node');
    }
    const points = [dm[edge.a] ?? [0, 0], ...(edge.via ?? []).map(([x, z]) => [Math.round(x * 10), Math.round(z * 10)] as const), dm[edge.b] ?? [0, 0]];
    let length = 0;
    for (let k = 1; k < points.length; k++) {
      length += Math.hypot((points[k]?.[0] ?? 0) - (points[k - 1]?.[0] ?? 0), (points[k]?.[1] ?? 0) - (points[k - 1]?.[1] ?? 0));
    }
    uvar(edgePayload, edge.a - previous);
    uvar(edgePayload, edge.b - edge.a);
    uvar(edgePayload, edge.flags ?? OPEN);
    edgePayload.push(edge.kind ?? 3);
    uvar(edgePayload, edge.name === undefined ? 0 : names.indexOf(edge.name) + 1);
    uvar(edgePayload, Math.max(1, Math.round(length)));
    uvar(edgePayload, points.length - 2);
    let lx = points[0]?.[0] ?? 0;
    let lz = points[0]?.[1] ?? 0;
    for (const [x, z] of points.slice(1, -1)) {
      svar(edgePayload, x - lx);
      svar(edgePayload, z - lz);
      lx = x;
      lz = z;
    }
    previous = edge.a;
  }
  section(out, 12, sorted.length, edgePayload);
  const platformPayload: number[] = [];
  for (const [ref, x, z] of platforms) {
    uvar(platformPayload, ref);
    svar(platformPayload, Math.round(x * 10));
    svar(platformPayload, Math.round(z * 10));
  }
  if (platforms.length > 0) {
    section(out, 13, platforms.length, platformPayload);
  }
  return Uint8Array.from(out).buffer;
}
