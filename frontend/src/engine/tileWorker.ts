/**
 * Lädt und dekodiert Kacheln im Web Worker, damit der Hauptthread beim Nachladen nicht ruckelt (docs/PLAN.md Phase 3).
 * Die Logik steht in handle(), rein und testbar; der Worker selbst bindet sie nur an onmessage.
 */
import { decodeTile, type Tile } from './decode';

export interface TileRequest {
  id: number;
  url: string;
}

export type TileResponse = { id: number; ok: true; tile: Tile } | { id: number; ok: false; error: string };

/** Die großen Felder als Transferables: Sie wechseln den Thread, ohne kopiert zu werden */
export function transferables(tile: Tile): ArrayBuffer[] {
  const buffers: ArrayBufferLike[] = [tile.trees.buffer];
  for (const b of tile.lod2) {
    buffers.push(b.vertices.buffer, ...b.faces.map((face) => face.indices.buffer));
  }
  for (const b of tile.osm) {
    buffers.push(b.ring.buffer);
  }
  for (const area of tile.areas) {
    buffers.push(...area.rings.map((ring) => ring.buffer));
  }
  buffers.push(...tile.ways.map((way) => way.line.buffer), ...tile.platforms.map((p) => p.buffer), ...tile.trains.map((t) => t.buffer));
  return [...new Set(buffers)].filter((buffer): buffer is ArrayBuffer => buffer instanceof ArrayBuffer && buffer.byteLength > 0);
}

export async function handle(request: TileRequest, fetcher: typeof fetch = fetch): Promise<TileResponse> {
  try {
    const response = await fetcher(request.url);
    if (!response.ok) {
      return { id: request.id, ok: false, error: `HTTP ${response.status}` };
    }
    return { id: request.id, ok: true, tile: decodeTile(await response.arrayBuffer()) };
  } catch (error: unknown) {
    return { id: request.id, ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
