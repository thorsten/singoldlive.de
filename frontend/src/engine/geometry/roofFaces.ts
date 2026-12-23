import { NO_TAG, type Vec3 } from './meshBuilder';

/**
 * Dachflächen je Gebäude, für die Solarmodule (docs/PLAN.md 5.3). Kompakt in Feldern, damit sie ohne Kopie aus dem
 * Worker kommen: Fläche k hat die Ecken offsets[k] bis offsets[k + 1] − 1 in points (x, y, z) und die Normale
 * normals[3k…3k + 2], nach oben gedreht. tags wie in MeshBuilder (LoD2-Index, OSM ab OSM_TAG).
 */
export interface RoofFaces {
  tags: Int32Array;
  normals: Float32Array;
  offsets: Int32Array;
  points: Float32Array;
}

export class RoofCollector {
  /** Gebäude, zu dem die folgenden Flächen gehören; NO_TAG: nichts sammeln */
  tag = NO_TAG;
  /** Versuch „Gelände“: Die folgenden Flächen stehen um so viele Meter höher, wie ihr Gebäude */
  lift = 0;
  private readonly tags: number[] = [];
  private readonly normals: number[] = [];
  private readonly offsets: number[] = [0];
  private readonly points: number[] = [];

  add(points: readonly Vec3[], n: Vec3): void {
    if (this.tag === NO_TAG || points.length < 3) {
      return;
    }
    const up = n[1] < 0 ? -1 : 1;
    this.tags.push(this.tag);
    this.normals.push(n[0] * up, n[1] * up, n[2] * up);
    for (const p of points) {
      this.points.push(p[0], this.lift === 0 ? p[1] : p[1] + this.lift, p[2]);
    }
    this.offsets.push(this.points.length / 3);
  }

  build(): RoofFaces {
    return {
      tags: new Int32Array(this.tags),
      normals: new Float32Array(this.normals),
      offsets: new Int32Array(this.offsets),
      points: new Float32Array(this.points),
    };
  }
}
