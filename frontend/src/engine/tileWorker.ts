/**
 * Lädt, dekodiert und baut Kacheln im Web Worker, damit der Hauptthread beim Nachladen nicht ruckelt (docs/PLAN.md
 * Phase 3). Zurück geht nur die fertige Geometrie; die Engine lädt sie direkt in den Grafikspeicher. Die Logik steht in
 * handle(), rein und testbar; der Worker selbst bindet sie nur an onmessage.
 */
import { decodeTile } from './decode';
import { buildTileGeometry, type TileGeometry } from './geometry/tileGeometry';

export interface TileRequest {
  id: number;
  url: string;
  /** OSM-Gebäude mit gedrehtem Dach (Index in der Kachel), Einstellung von „Mein Haus“ */
  turned?: number[];
}

export type TileResponse = { id: number; ok: true; geometry: TileGeometry } | { id: number; ok: false; error: string };

/** Die großen Felder als Transferables: Sie wechseln den Thread, ohne kopiert zu werden */
export function transferables(geometry: TileGeometry): ArrayBuffer[] {
  const faces = geometry.roofFaces;
  const buffers: ArrayBufferLike[] = [
    geometry.trees.buffer,
    geometry.heights.lod2.buffer,
    geometry.heights.osm.buffer,
    faces.tags.buffer,
    faces.normals.buffer,
    faces.offsets.buffer,
    faces.points.buffer,
  ];
  for (const mesh of [geometry.walls, geometry.roofs, geometry.ground, geometry.water, geometry.steel, geometry.windows, geometry.litWindows]) {
    if (mesh !== null) {
      buffers.push(mesh.position.buffer, mesh.color.buffer, mesh.snow.buffer, mesh.tags.buffer);
    }
  }
  return [...new Set(buffers)].filter((buffer): buffer is ArrayBuffer => buffer instanceof ArrayBuffer && buffer.byteLength > 0);
}

export async function handle(request: TileRequest, fetcher: typeof fetch = fetch): Promise<TileResponse> {
  try {
    const response = await fetcher(request.url);
    if (!response.ok) {
      return { id: request.id, ok: false, error: `HTTP ${response.status}` };
    }
    return { id: request.id, ok: true, geometry: buildTileGeometry(decodeTile(await response.arrayBuffer()), request.turned) };
  } catch (error: unknown) {
    return { id: request.id, ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
