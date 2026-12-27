/**
 * Liest die Binärkacheln aus public/city (Format: scripts/city/FORMAT.md, Version 1). Rein, ohne WebGL, im Web Worker
 * und in Tests nutzbar. Koordinaten bleiben ganze Dezimeter wie in der Python-Referenz (decode_tile in
 * scripts/city/tiles.py), x nach Osten, z nach Süden; umrechnen in Meter erst beim Zeichnen.
 */

export const FORMAT_VERSION = 1;
export const TILE_DM = 4000;

/** lod2: Gebäude (CC BY 4.0), osm: OpenStreetMap (ODbL), trees: amtliche Einzelbäume (CC BY 4.0) */
export type DataSet = 'lod2' | 'osm' | 'trees';

/** Punkte als [x0, z0, x1, z1, …] in Dezimetern */
export type Polyline = Int32Array;

export interface Lod2Building {
  kind: number;
  height: number;
  cx: number;
  cz: number;
  /** Ecken relativ zu cx, cz als [x, z, y, x, z, y, …], y über Grund */
  vertices: Int32Array;
  faces: { roof: boolean; indices: Uint32Array }[];
}

export interface OsmBuilding {
  kind: number;
  height: number;
  cx: number;
  cz: number;
  /** Rechtecke: Mitte, Länge, Breite (Dezimeter), Richtung in Zehntelgrad */
  rects: { mx: number; mz: number; length: number; width: number; angle: number }[];
  /** Umriss, wenn keine Rechtecke */
  ring: Polyline;
}

export interface Tile {
  set: DataSet;
  i: number;
  j: number;
  lod2: Lod2Building[];
  osm: OsmBuilding[];
  areas: { kind: number; rings: Polyline[] }[];
  ways: { kind: number; width: number; line: Polyline }[];
  platforms: Polyline[];
  /** Bäume aus OpenStreetMap und gezeichnete als [x, z, Größe, …] */
  trees: Int32Array;
  /** Amtliche Einzelbäume (nur trees/x{i}z{j}.bin) als [x, z, Höhe, Kronenradius, …], alles Dezimeter */
  officialTrees: Int32Array;
  silos: { x: number; z: number; radius: number }[];
  chimneys: { x: number; z: number }[];
  trains: Polyline[];
  /** Straßen unter Bahnbrücken (nur osm/trains.bin): lichte Höhe in Metern, Kreuzung und Straße in Dezimetern */
  underpasses: { clearance: number; x: number; z: number; line: Polyline }[];
}

const SECTION = { lod2: 1, osm: 2, areas: 3, ways: 4, platforms: 5, trees: 6, silos: 7, chimneys: 8, trains: 9, underpasses: 14, officialTrees: 15 } as const;
const SETS: Record<number, DataSet> = { 1: 'lod2', 2: 'osm', 3: 'trees' };

export class FormatError extends Error {}

export class Reader {
  private offset: number;

  constructor(
    private readonly bytes: Uint8Array,
    start: number,
    private readonly end: number,
  ) {
    this.offset = start;
  }

  position(): number {
    return this.offset;
  }

  atEnd(): boolean {
    return this.offset === this.end;
  }

  u8(): number {
    if (this.offset >= this.end) {
      throw new FormatError('unexpected end of data');
    }
    return this.bytes[this.offset++] ?? 0;
  }

  /** LEB128; bis 2^53 exakt, mehr kommt in den Kacheln nicht vor */
  uvar(): number {
    let result = 0;
    let factor = 1;
    for (;;) {
      const byte = this.u8();
      result += (byte & 0x7f) * factor;
      if ((byte & 0x80) === 0) {
        return result;
      }
      factor *= 128;
    }
  }

  svar(): number {
    const n = this.uvar();
    return n % 2 === 0 ? n / 2 : -(n + 1) / 2;
  }

  polyline(ox: number, oz: number): Polyline {
    const count = this.uvar();
    const points = new Int32Array(count * 2);
    let x = ox;
    let z = oz;
    for (let k = 0; k < count; k++) {
      x += this.svar();
      z += this.svar();
      points[k * 2] = x;
      points[k * 2 + 1] = z;
    }
    return points;
  }

  skip(to: number): void {
    this.offset = to;
  }
}

export function header(view: DataView): { set: DataSet; i: number; j: number } {
  if (view.byteLength < 12) {
    throw new FormatError('file too short');
  }
  const magic = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
  if (magic !== 'SLCT') {
    throw new FormatError(`not a city tile: ${magic}`);
  }
  const version = view.getUint8(4);
  if (version !== FORMAT_VERSION) {
    throw new FormatError(`unsupported format version ${version}`);
  }
  const code = view.getUint8(5);
  const set = SETS[code];
  if (set === undefined) {
    throw new FormatError(`unknown data set ${code}`);
  }
  return { set, i: view.getInt16(8, true), j: view.getInt16(10, true) };
}

function lod2Buildings(r: Reader, count: number, ox: number, oz: number): Lod2Building[] {
  const result: Lod2Building[] = [];
  for (let n = 0; n < count; n++) {
    const kind = r.u8();
    const height = r.uvar();
    const cx = ox + r.svar();
    const cz = oz + r.svar();
    const vertexCount = r.uvar();
    const vertices = new Int32Array(vertexCount * 3);
    let x = 0;
    let z = 0;
    let y = 0;
    for (let v = 0; v < vertexCount; v++) {
      x += r.svar();
      z += r.svar();
      y += r.svar();
      vertices[v * 3] = x;
      vertices[v * 3 + 1] = z;
      vertices[v * 3 + 2] = y;
    }
    const faceCount = r.uvar();
    const faces: Lod2Building['faces'] = [];
    let previous = 0;
    for (let f = 0; f < faceCount; f++) {
      const head = r.uvar();
      const indices = new Uint32Array(Math.floor(head / 2));
      for (let k = 0; k < indices.length; k++) {
        previous += r.svar();
        indices[k] = previous;
      }
      faces.push({ roof: (head & 1) === 1, indices });
    }
    result.push({ kind, height, cx, cz, vertices, faces });
  }
  return result;
}

function osmBuildings(r: Reader, count: number, ox: number, oz: number): OsmBuilding[] {
  const result: OsmBuilding[] = [];
  for (let n = 0; n < count; n++) {
    const kind = r.u8();
    const height = r.uvar();
    const cx = ox + r.svar();
    const cz = oz + r.svar();
    const rects: OsmBuilding['rects'] = [];
    const rectCount = r.uvar();
    for (let k = 0; k < rectCount; k++) {
      const mx = cx + r.svar();
      const mz = cz + r.svar();
      rects.push({ mx, mz, length: r.uvar(), width: r.uvar(), angle: r.uvar() });
    }
    result.push({ kind, height, cx, cz, rects, ring: rectCount > 0 ? new Int32Array(0) : r.polyline(cx, cz) });
  }
  return result;
}

/** Dekodiert eine Datei lod2/x{i}z{j}.bin, osm/x{i}z{j}.bin oder osm/trains.bin */
export function decodeTile(buffer: ArrayBuffer): Tile {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const { set, i, j } = header(view);
  const ox = i * TILE_DM;
  const oz = j * TILE_DM;
  const tile: Tile = {
    set,
    i,
    j,
    lod2: [],
    osm: [],
    areas: [],
    ways: [],
    platforms: [],
    trees: new Int32Array(0),
    officialTrees: new Int32Array(0),
    silos: [],
    chimneys: [],
    trains: [],
    underpasses: [],
  };

  const outer = new Reader(bytes, 12, bytes.length);
  while (!outer.atEnd()) {
    const type = outer.u8();
    const count = outer.uvar();
    const length = outer.uvar();
    const start = outer.position();
    const end = start + length;
    if (end > bytes.length) {
      throw new FormatError(`section ${type} runs past the end`);
    }
    const r = new Reader(bytes, start, end);
    switch (type) {
      case SECTION.lod2:
        tile.lod2 = lod2Buildings(r, count, ox, oz);
        break;
      case SECTION.osm:
        tile.osm = osmBuildings(r, count, ox, oz);
        break;
      case SECTION.areas:
        for (let n = 0; n < count; n++) {
          const kind = r.u8();
          const ringCount = r.uvar();
          const rings: Polyline[] = [];
          for (let k = 0; k < ringCount; k++) {
            rings.push(r.polyline(ox, oz));
          }
          tile.areas.push({ kind, rings });
        }
        break;
      case SECTION.ways:
        for (let n = 0; n < count; n++) {
          const kind = r.u8();
          const width = r.uvar();
          tile.ways.push({ kind, width, line: r.polyline(ox, oz) });
        }
        break;
      case SECTION.platforms:
        for (let n = 0; n < count; n++) {
          tile.platforms.push(r.polyline(ox, oz));
        }
        break;
      case SECTION.trees: {
        const trees = new Int32Array(count * 3);
        let x = ox;
        let z = oz;
        for (let n = 0; n < count; n++) {
          x += r.svar();
          z += r.svar();
          trees[n * 3] = x;
          trees[n * 3 + 1] = z;
          trees[n * 3 + 2] = r.uvar();
        }
        tile.trees = trees;
        break;
      }
      case SECTION.officialTrees: {
        const trees = new Int32Array(count * 4);
        let x = ox;
        let z = oz;
        for (let n = 0; n < count; n++) {
          x += r.svar();
          z += r.svar();
          trees[n * 4] = x;
          trees[n * 4 + 1] = z;
          trees[n * 4 + 2] = r.uvar();
          trees[n * 4 + 3] = r.uvar();
        }
        tile.officialTrees = trees;
        break;
      }
      case SECTION.silos:
        for (let n = 0; n < count; n++) {
          tile.silos.push({ x: ox + r.svar(), z: oz + r.svar(), radius: r.uvar() });
        }
        break;
      case SECTION.chimneys:
        for (let n = 0; n < count; n++) {
          tile.chimneys.push({ x: ox + r.svar(), z: oz + r.svar() });
        }
        break;
      case SECTION.trains:
        for (let n = 0; n < count; n++) {
          tile.trains.push(r.polyline(ox, oz));
        }
        break;
      case SECTION.underpasses:
        for (let n = 0; n < count; n++) {
          const clearance = r.uvar() / 10;
          const x = ox + r.svar();
          const z = oz + r.svar();
          tile.underpasses.push({ clearance, x, z, line: r.polyline(x, z) });
        }
        break;
      default:
        // Unbekannte Abschnitte späterer Versionen überspringen
        outer.skip(end);
        continue;
    }
    if (!r.atEnd()) {
      throw new FormatError(`section ${type} has trailing bytes`);
    }
    outer.skip(end);
  }
  return tile;
}
