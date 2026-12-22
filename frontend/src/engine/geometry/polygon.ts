import { ShapeUtils, Vector2 } from 'three';

export type Point2 = readonly [number, number];

/** Vorzeichenbehaftete Fläche (x, z); positiv gegen den Uhrzeigersinn in (x, z) */
export function signedArea(points: readonly Point2[]): number {
  let sum = 0;
  for (let k = 0; k < points.length; k++) {
    const a = points[k] as Point2;
    const b = points[(k + 1) % points.length] as Point2;
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return sum / 2;
}

/** Dreiecke eines Vielecks mit Löchern (Earcut aus three.js); Indizes über alle Punkte, außen zuerst */
export function triangulate(outer: readonly Point2[], holes: readonly (readonly Point2[])[] = []): { points: Point2[]; triangles: number[][] } {
  const vectors = (ring: readonly Point2[]) => ring.map(([x, z]) => new Vector2(x, z));
  const triangles = ShapeUtils.triangulateShape(vectors(outer), holes.map(vectors));
  return { points: [...outer, ...holes.flat()], triangles };
}

/** Punkte eines Linienzugs in Dezimetern als Meter */
export function metres(line: Int32Array): Point2[] {
  const points: Point2[] = [];
  for (let k = 0; k + 1 < line.length; k += 2) {
    points.push([(line[k] ?? 0) / 10, (line[k + 1] ?? 0) / 10]);
  }
  return points;
}
