/**
 * Lädt, dekodiert und baut Kacheln im Web Worker, damit der Hauptthread beim Nachladen nicht ruckelt (docs/PLAN.md
 * Phase 3). Zurück geht nur die fertige Geometrie; die Engine lädt sie direkt in den Grafikspeicher. Die Logik steht in
 * handle() und serve(), rein und testbar; der Worker selbst bindet sie nur an onmessage.
 */
import { decodeTile } from './decode';
import { shade, type MeshData } from './geometry/meshBuilder';
import { buildTileGeometry, type TileGeometry } from './geometry/tileGeometry';
import { groundFromFiles } from './groundModel';
import type { Terrain } from './terrain';

export interface TileRequest {
  id: number;
  url: string;
  /** OSM-Gebäude mit gedrehtem Dach (Index in der Kachel), Einstellung von „Mein Haus“ */
  turned?: number[];
}

/**
 * Gelände für alle folgenden Kacheln, einmal vom Hauptthread geschickt (groundModel.ts): so rechnen Worker und
 * Hauptthread mit genau demselben Boden. null: die flache Stadt.
 */
export interface GroundMessage {
  type: 'ground';
  ground: Terrain | null;
}

/**
 * Gelände aus den drei Dateien des Manifests, so wie sie geladen sind (cityStart.ts): Der Worker formt den Boden selbst
 * mit groundFromFiles(), derselben Funktion wie der Hauptthread. So können Kacheln bauen, bevor three.js geladen ist.
 * Ein kaputtes Raster heißt wie dort: flach.
 */
export interface GroundFilesMessage {
  type: 'groundFiles';
  raster: ArrayBuffer;
  trains: ArrayBuffer | null;
  water: ArrayBuffer | null;
}

export type WorkerMessage = TileRequest | GroundMessage | GroundFilesMessage;

export type TileResponse = { id: number; ok: true; geometry: TileGeometry } | { id: number; ok: false; error: string };

/** Die großen Felder als Transferables: Sie wechseln den Thread, ohne kopiert zu werden */
export function transferables(geometry: TileGeometry): ArrayBuffer[] {
  const faces = geometry.roofFaces;
  const buffers: ArrayBufferLike[] = [
    geometry.trees.buffer,
    geometry.treeInstances.crowns.buffer,
    geometry.treeInstances.trunks.buffer,
    geometry.heights.lod2.buffer,
    geometry.heights.osm.buffer,
    faces.tags.buffer,
    faces.normals.buffer,
    faces.offsets.buffer,
    faces.points.buffer,
  ];
  if (geometry.treeHeights !== undefined) {
    buffers.push(geometry.treeHeights.buffer);
  }
  for (const mesh of [geometry.walls, geometry.roofs, geometry.ground, geometry.water, geometry.steel, geometry.windows, geometry.litWindows, geometry.terrain]) {
    if (mesh !== null && mesh !== undefined) {
      buffers.push(mesh.position.buffer, mesh.color.buffer, mesh.snow.buffer, mesh.tags.buffer);
      if (mesh.normal !== undefined) {
        buffers.push(mesh.normal.buffer);
      }
    }
  }
  return [...new Set(buffers)].filter((buffer): buffer is ArrayBuffer => buffer instanceof ArrayBuffer && buffer.byteLength > 0);
}

const MESHES = ['walls', 'roofs', 'ground', 'water', 'steel', 'windows', 'litWindows', 'terrain'] as const;

/** Normalen und Hüllkugeln aller Netze schon hier rechnen (shade): Das Einfügen im Hauptthread kostet dann fast nichts */
export function shadeTile(geometry: TileGeometry): TileGeometry {
  const shaded: TileGeometry = { ...geometry };
  for (const name of MESHES) {
    const mesh: MeshData | null | undefined = geometry[name];
    if (mesh !== null && mesh !== undefined) {
      shaded[name] = shade(mesh);
    }
  }
  return shaded;
}

export async function handle(request: TileRequest, fetcher: typeof fetch = fetch, ground: Terrain | null = null): Promise<TileResponse> {
  try {
    const response = await fetcher(request.url);
    if (!response.ok) {
      return { id: request.id, ok: false, error: `HTTP ${response.status}` };
    }
    const geometry = shadeTile(buildTileGeometry(decodeTile(await response.arrayBuffer()), request.turned, ground));
    return { id: request.id, ok: true, geometry };
  } catch (error: unknown) {
    return { id: request.id, ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Bindet handle() an den Worker: Gelände merken, Kacheln bauen und mit Transferables zurückschicken. fetch wird erst
 * beim Abruf nachgeschlagen, nicht beim Laden des Moduls: Der Worker der Entwicklung (Engine.ts, createTileWorker)
 * ersetzt self.fetch erst nach dem Import, damit /city/… von der Seite kommt. Mit dem früh gemerkten fetch scheiterte
 * dort jede Kachel, und die Stadt zeigte nur das Gelände.
 */
export function serve(
  scope: { postMessage: (message: TileResponse, transfer: Transferable[]) => void },
  fetcher: typeof fetch = (input, init) => fetch(input, init),
): (message: WorkerMessage) => Promise<void> {
  let ground: Terrain | null = null;
  return async (message) => {
    if ('type' in message) {
      if (message.type === 'ground') {
        ground = message.ground;
        return;
      }
      try {
        ground = groundFromFiles(message.raster, message.trains, message.water);
      } catch {
        ground = null;
      }
      return;
    }
    const response = await handle(message, fetcher, ground);
    scope.postMessage(response, response.ok ? transferables(response.geometry) : []);
  };
}
