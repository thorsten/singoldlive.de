/**
 * Schilder des Filters „Orte“ in der Stadt, rein und ohne WebGL: Was die Seite schickt (PoiSignInput), wie nahe
 * Schilder auf dem Bildschirm zusammenfallen („5 offen“) und wohin ein Tipp auf eine Gruppe zoomt. Gezeichnet wird in
 * engine/webgl/PoiSigns.ts, nur als HTML über dem Canvas (kein Zeichenaufruf). Ohne Filter gibt es keine Eingabe und
 * damit kein Schild.
 */
import type { View } from './camera';

export type PoiTone = 'open' | 'closing' | 'closed' | 'unknown' | 'none';

export interface PoiSignInput {
  id: string;
  /** Meter der Stadt */
  x: number;
  z: number;
  /** Name oder Art, wie die Liste ihn zeigt */
  name: string;
  /** Art als Wort, für den Namen des Knopfs */
  kind: string;
  /** Zustand als Satz, für den Namen des Knopfs */
  state: string;
  tone: PoiTone;
  /** Zusatz auf dem Schild: „zu“, „bald zu“, „?“; null ohne */
  suffix: string | null;
  /** Zeichen als SVG-Text (places/glyphs.ts) */
  glyph: string;
  /** Supermarkt: Nummer in places-osm.json; dessen Ortsschild weicht, solange dieses steht */
  place: number | null;
}

export const isBright = (tone: PoiTone): boolean => tone === 'open' || tone === 'closing';

export interface ScreenPoint {
  sign: PoiSignInput;
  /** Pixel im Bild */
  sx: number;
  sy: number;
}

export interface Cluster {
  /** Schild, an dem die Gruppe steht (das erste nach Rang) */
  anchor: PoiSignInput;
  members: PoiSignInput[];
}

/**
 * Fasst Schilder zusammen, die näher als radius Pixel am Anker einer Gruppe stehen. Offene zuerst, dann in der
 * Reihenfolge der Eingabe (die Seite sortiert nach Entfernung), damit ein offener Ort nie unter einem geschlossenen
 * verschwindet. Höchstens max Gruppen; was danach kommt, fällt der nächsten Gruppe zu.
 */
export function clusterSigns(points: readonly ScreenPoint[], radius: number, max: number): Cluster[] {
  const ranked = points.map((point, index) => ({ point, index })).sort((a, b) => Number(isBright(b.point.sign.tone)) - Number(isBright(a.point.sign.tone)) || a.index - b.index);
  const clusters: { sx: number; sy: number; cluster: Cluster }[] = [];
  for (const { point } of ranked) {
    let nearest: (typeof clusters)[number] | null = null;
    let best = Infinity;
    for (const candidate of clusters) {
      const distance = Math.hypot(candidate.sx - point.sx, candidate.sy - point.sy);
      if (distance < best) {
        best = distance;
        nearest = candidate;
      }
    }
    if (nearest !== null && (best < radius || clusters.length >= max)) {
      nearest.cluster.members.push(point.sign);
    } else {
      clusters.push({ sx: point.sx, sy: point.sy, cluster: { anchor: point.sign, members: [point.sign] } });
    }
  }
  return clusters.map((entry) => entry.cluster);
}

/** „5 offen“, „5 Orte“ oder „5 Orte, 2 offen“ */
export function clusterLabel(members: readonly Pick<PoiSignInput, 'tone'>[]): string {
  const open = members.filter((member) => isBright(member.tone)).length;
  if (open === members.length) {
    return `${open} offen`;
  }
  return open === 0 ? `${members.length} Orte` : `${members.length} Orte, ${open} offen`;
}

/** Schlüssel einer Gruppe: gleicher Schlüssel, gleiches Schild (kein neues Element bei jedem Takt) */
export function clusterKey(cluster: Cluster): string {
  return cluster.members.length === 1
    ? `1|${cluster.anchor.id}|${cluster.anchor.tone}|${cluster.anchor.suffix ?? ''}|${cluster.anchor.name}`
    : `${cluster.members.length}|${cluster.anchor.id}|${clusterLabel(cluster.members)}`;
}

/** Näher als so nah zoomt ein Tipp auf eine Gruppe nicht (Meter) */
export const CLUSTER_MIN_DISTANCE = 150;

/**
 * Blick nach einem Tipp auf eine Gruppe: Mitte der Orte, Richtung wie bisher, Abstand so, dass sie auseinanderfallen,
 * höchstens 45 % des bisherigen, nicht näher als 150 m und immer näher als bisher.
 */
export function clusterView(members: readonly Pick<PoiSignInput, 'x' | 'z'>[], current: View): View {
  const x = members.reduce((sum, member) => sum + member.x, 0) / Math.max(1, members.length);
  const z = members.reduce((sum, member) => sum + member.z, 0) / Math.max(1, members.length);
  const spread = Math.max(0, ...members.map((member) => Math.hypot(member.x - x, member.z - z)));
  const distance = Math.min(current.distance * 0.8, Math.max(CLUSTER_MIN_DISTANCE, Math.min(current.distance * 0.45, spread * 4)));
  return { x, y: 3, z, distance, azimuth: current.azimuth, elevation: current.elevation };
}

/**
 * Lohnt das Zoomen noch? Stehen Orte so dicht (mehrere Praxen in einem Haus), dass sie auch aus der Nähe ein Schild
 * bleiben, zeigt die Seite stattdessen die Liste dieser Orte.
 */
export function canZoomCloser(current: Pick<View, 'distance'>): boolean {
  return current.distance > CLUSTER_MIN_DISTANCE * 1.1;
}

/** Nummern der Ortsschilder (places-osm.json), die gerade ein Schild des Filters ersetzt */
export function replacedPlaces(signs: readonly Pick<PoiSignInput, 'place'>[]): Set<number> {
  return new Set(signs.flatMap((sign) => (sign.place === null ? [] : [sign.place])));
}
