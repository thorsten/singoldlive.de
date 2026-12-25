/**
 * Selbst gebautes Beispiel: schreibt ein kleines Straßennetz im Format von public/city/osm/roads.bin
 * (scripts/city/FORMAT.md), damit die Tests der Autos ohne die echte Datei auskommen. Koordinaten in Metern.
 */
import { ROAD } from '../engine/traffic';
import { section, svar, uvar } from './paths';

export interface TestRoad {
  a: number;
  b: number;
  /** Standard: beide Richtungen */
  flags?: number;
  /** Standard: 3 (Ortsstraße) */
  kind?: number;
  /** Tempo in km/h, Standard 50; backward Standard wie forward */
  forward?: number;
  backward?: number;
  /** Tempo, Wochentage (Bit 0 Montag), Beginn und Ende in Minuten des Tages */
  condition?: [number, number, number, number];
  /** Zwischenpunkte in Metern */
  via?: [number, number][];
}

export const BOTH = ROAD.forward | ROAD.backward;

export function encodeTestRoads(nodes: [number, number][], roads: TestRoad[]): ArrayBuffer {
  const out: number[] = [...'SLCT'].map((c) => c.charCodeAt(0));
  out.push(1, 2, 0, 0, 0, 0, 0, 0);
  const dm = nodes.map(([x, z]) => [Math.round(x * 10), Math.round(z * 10)] as const);
  const nodePayload: number[] = [];
  let last = [0, 0];
  for (const [x, z] of dm) {
    svar(nodePayload, x - (last[0] ?? 0));
    svar(nodePayload, z - (last[1] ?? 0));
    last = [x, z];
  }
  section(out, 21, nodes.length, nodePayload);
  const edgePayload: number[] = [];
  let previous = 0;
  for (const road of roads) {
    const flags = (road.flags ?? BOTH) | (road.condition === undefined ? 0 : ROAD.conditional);
    uvar(edgePayload, road.a - previous);
    uvar(edgePayload, road.b - road.a);
    edgePayload.push(flags, road.kind ?? 3, road.forward ?? 50, road.backward ?? road.forward ?? 50);
    if (road.condition !== undefined) {
      const [speed, days, start, end] = road.condition;
      edgePayload.push(speed, days);
      uvar(edgePayload, start);
      uvar(edgePayload, end);
    }
    uvar(edgePayload, 0);
    const via = road.via ?? [];
    uvar(edgePayload, via.length);
    let at = dm[road.a] ?? [0, 0];
    for (const [x, z] of via) {
      const p = [Math.round(x * 10), Math.round(z * 10)] as const;
      svar(edgePayload, p[0] - at[0]);
      svar(edgePayload, p[1] - at[1]);
      at = p;
    }
    previous = road.a;
  }
  section(out, 22, roads.length, edgePayload);
  return new Uint8Array(out).buffer;
}
