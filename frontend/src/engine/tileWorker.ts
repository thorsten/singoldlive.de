/**
 * Lädt, dekodiert und baut Kacheln im Web Worker, damit der Hauptthread beim Nachladen nicht ruckelt (docs/PLAN.md
 * Phase 3). Zurück geht nur die fertige Geometrie; die Engine lädt sie direkt in den Grafikspeicher. Die Logik steht in
 * handle(), rein und testbar; der Worker selbst bindet sie nur an onmessage.
 */
import { decodeTile } from './decode';
import { buildTileGeometry, type TileGeometry } from './geometry/tileGeometry';
import { decodeTerrain, type Terrain } from './terrain';

export interface TileRequest {
  id: number;
  url: string;
  /** OSM-Gebäude mit gedrehtem Dach (Index in der Kachel), Einstellung von „Mein Haus“ */
  turned?: number[];
  /** Versuch „Gelände“: Adresse von lod2-terrain.dat; dann liegt die Kachel auf dem Gelände */
  terrain?: string;
  /** Versuch „Gelände“: Dauer von Dekodieren und Bauen in der Antwort melden (ms) */
  measure?: boolean;
}

export type TileResponse = { id: number; ok: true; geometry: TileGeometry; ms?: number } | { id: number; ok: false; error: string };

/** Das Gelände lädt der Worker einmal je Adresse; scheitert es, versucht die nächste Kachel es wieder */
const terrains = new Map<string, Promise<Terrain>>();

function loadTerrain(url: string, fetcher: typeof fetch): Promise<Terrain> {
  let terrain = terrains.get(url);
  if (terrain === undefined) {
    terrain = fetcher(url).then(async (response) => {
      if (!response.ok) {
        throw new Error(`terrain: HTTP ${response.status}`);
      }
      return decodeTerrain(await response.arrayBuffer());
    });
    terrain.catch(() => terrains.delete(url));
    terrains.set(url, terrain);
  }
  return terrain;
}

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
  if (geometry.treeHeights !== undefined) {
    buffers.push(geometry.treeHeights.buffer);
  }
  for (const mesh of [geometry.walls, geometry.roofs, geometry.ground, geometry.water, geometry.steel, geometry.windows, geometry.litWindows, geometry.terrain]) {
    if (mesh !== null && mesh !== undefined) {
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
    const terrain = request.terrain === undefined ? null : await loadTerrain(request.terrain, fetcher);
    const buffer = await response.arrayBuffer();
    const started = performance.now();
    const geometry = buildTileGeometry(decodeTile(buffer), request.turned, terrain);
    return request.measure === true ? { id: request.id, ok: true, geometry, ms: performance.now() - started } : { id: request.id, ok: true, geometry };
  } catch (error: unknown) {
    return { id: request.id, ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
