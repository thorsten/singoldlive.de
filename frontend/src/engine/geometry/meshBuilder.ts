/**
 * Sammelt Dreiecke mit Farben für eine Kachel, ohne WebGL (Port der Klasse Netz aus starter/stadt.js). Jede Ecke trägt
 * zwei Farben: Sommer und Winter (zum Schneeweiß hin gemischt); die Engine tauscht sie nach dem Wetter.
 */
export type Vec3 = readonly [number, number, number];
export type Rgb = readonly [number, number, number];

export interface MeshData {
  /** x, y, z je Ecke, Meter */
  position: Float32Array;
  /** Farben im linearen Farbraum, wie three.js sie für vertexColors erwartet */
  color: Float32Array;
  snow: Float32Array;
  /** Gebäude je Dreieck (siehe tag), −1 für alles andere; für die Auswahl per Klick */
  tags: Int32Array;
  /**
   * Normale je Ecke und Hüllkugel (Mitte x, y, z und Radius), vom Worker vorgerechnet (shade): Der Hauptthread muss
   * beim Einfügen nichts mehr rechnen. Fehlen sie, rechnet three.js sie selbst.
   */
  normal?: Float32Array;
  sphere?: [number, number, number, number];
}

/** Marke eines Gebäudes: LoD2-Gebäude mit ihrem Index, OSM-Gebäude dahinter */
export const OSM_TAG = 1 << 20;
export const NO_TAG = -1;

/** sRGB-Hex nach linear (wie THREE.Color mit Farbmanagement) */
export function rgb(hex: string): Rgb {
  const value = Number.parseInt(hex.slice(1), 16);
  const channel = (shift: number) => {
    const c = ((value >> shift) & 0xff) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return [channel(16), channel(8), channel(0)];
}

const SNOW = rgb('#F1F5FD');

function normal(a: Vec3, b: Vec3, c: Vec3): Vec3 {
  const ux = b[0] - a[0];
  const uy = b[1] - a[1];
  const uz = b[2] - a[2];
  const vx = c[0] - a[0];
  const vy = c[1] - a[1];
  const vz = c[2] - a[2];
  return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
}

export class MeshBuilder {
  private readonly positions: number[] = [];
  private readonly colors: number[] = [];
  private readonly snows: number[] = [];
  private readonly tagList: number[] = [];
  /** Gebäude, zu dem die folgenden Dreiecke gehören */
  tag = NO_TAG;
  /** Versuch „Gelände“: Die folgenden Dreiecke stehen um so viele Meter höher (Bodenhöhe des Gebäudes) */
  lift = 0;

  get triangles(): number {
    return this.positions.length / 9;
  }

  /** Dreieck so, wie es kommt */
  tri(a: Vec3, b: Vec3, c: Vec3, color: Rgb, snow = 0): void {
    if (this.lift === 0) {
      this.positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    } else {
      this.positions.push(a[0], a[1] + this.lift, a[2], b[0], b[1] + this.lift, b[2], c[0], c[1] + this.lift, c[2]);
    }
    const winter: Rgb = [
      color[0] + (SNOW[0] - color[0]) * snow,
      color[1] + (SNOW[1] - color[1]) * snow,
      color[2] + (SNOW[2] - color[2]) * snow,
    ];
    for (let k = 0; k < 3; k++) {
      this.colors.push(color[0], color[1], color[2]);
      this.snows.push(winter[0], winter[1], winter[2]);
    }
    this.tagList.push(this.tag);
  }

  /** Dreieck mit Vorderseite nach oben (Boden, flache Dächer) */
  triUp(a: Vec3, b: Vec3, c: Vec3, color: Rgb, snow = 0): void {
    if (normal(a, b, c)[1] < 0) {
      this.tri(a, c, b, color, snow);
    } else {
      this.tri(a, b, c, color, snow);
    }
  }

  /** Dreieck mit Vorderseite weg von einem Punkt im Inneren (Wände, Dachflächen eines Körpers) */
  triOut(a: Vec3, b: Vec3, c: Vec3, centre: Vec3, color: Rgb, snow = 0): void {
    const n = normal(a, b, c);
    const away =
      n[0] * (a[0] + b[0] + c[0] - 3 * centre[0]) + n[1] * (a[1] + b[1] + c[1] - 3 * centre[1]) + n[2] * (a[2] + b[2] + c[2] - 3 * centre[2]);
    if (away < 0) {
      this.tri(a, c, b, color, snow);
    } else {
      this.tri(a, b, c, color, snow);
    }
  }

  quadOut(a: Vec3, b: Vec3, c: Vec3, d: Vec3, centre: Vec3, color: Rgb, snow = 0): void {
    this.triOut(a, b, c, centre, color, snow);
    this.triOut(a, c, d, centre, color, snow);
  }

  quadUp(a: Vec3, b: Vec3, c: Vec3, d: Vec3, color: Rgb, snow = 0): void {
    this.triUp(a, b, c, color, snow);
    this.triUp(a, c, d, color, snow);
  }

  /** Fertige Felder; null ohne Dreiecke */
  build(): MeshData | null {
    if (this.positions.length === 0) {
      return null;
    }
    return {
      position: new Float32Array(this.positions),
      color: new Float32Array(this.colors),
      snow: new Float32Array(this.snows),
      tags: new Int32Array(this.tagList),
    };
  }
}

/**
 * Rechnet Normalen und Hüllkugel eines Netzes vor, so wie three.js es täte (computeVertexNormals ohne Index: die
 * Normale des Dreiecks an allen drei Ecken; computeBoundingSphere: Mitte des Quaders, Radius bis zur fernsten Ecke).
 */
export function shade(data: MeshData): MeshData {
  const { position } = data;
  const normals = new Float32Array(position.length);
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (let k = 0; k + 8 < position.length; k += 9) {
    const ax = position[k] as number;
    const ay = position[k + 1] as number;
    const az = position[k + 2] as number;
    const ux = (position[k + 3] as number) - ax;
    const uy = (position[k + 4] as number) - ay;
    const uz = (position[k + 5] as number) - az;
    const vx = (position[k + 6] as number) - ax;
    const vy = (position[k + 7] as number) - ay;
    const vz = (position[k + 8] as number) - az;
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const length = Math.hypot(nx, ny, nz) || 1;
    nx /= length;
    ny /= length;
    nz /= length;
    for (let corner = 0; corner < 9; corner += 3) {
      normals[k + corner] = nx;
      normals[k + corner + 1] = ny;
      normals[k + corner + 2] = nz;
      const x = position[k + corner] as number;
      const y = position[k + corner + 1] as number;
      const z = position[k + corner + 2] as number;
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      minZ = Math.min(minZ, z);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
      maxZ = Math.max(maxZ, z);
    }
  }
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const cz = (minZ + maxZ) / 2;
  let radius = 0;
  for (let k = 0; k + 2 < position.length; k += 3) {
    radius = Math.max(radius, ((position[k] as number) - cx) ** 2 + ((position[k + 1] as number) - cy) ** 2 + ((position[k + 2] as number) - cz) ** 2);
  }
  return { ...data, normal: normals, sphere: [cx, cy, cz, Math.sqrt(radius)] };
}

/** Feste Zufallszahlen je Ort: gleiches Haus, gleiche Farbe, egal in welcher Reihenfolge Kacheln laden */
export function seeded(x: number, z: number): () => number {
  let state = (Math.abs(Math.round(x * 31 + z * 17)) % 2_147_483_646) + 1;
  return () => {
    state = (state * 16_807) % 2_147_483_647;
    return state / 2_147_483_647;
  };
}

export function pick<T>(random: () => number, list: readonly T[]): T {
  return list[Math.floor(random() * list.length) % list.length] as T;
}
