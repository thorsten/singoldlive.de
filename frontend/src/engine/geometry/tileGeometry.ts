import type { Tile } from '../decode';
import { buildBuildings } from './buildings';
import { buildGround } from './ground';
import { MeshBuilder, type MeshData } from './meshBuilder';
import { RoofCollector, type RoofFaces } from './roofFaces';

export interface TileGeometry {
  walls: MeshData | null;
  roofs: MeshData | null;
  ground: MeshData | null;
  water: MeshData | null;
  steel: MeshData | null;
  /** Fenster, die nachts dunkel bleiben */
  windows: MeshData | null;
  /** Fenster, die nachts leuchten */
  litWindows: MeshData | null;
  /** Bäume als [x, z, Größe] in Metern; gezeichnet als InstancedMesh */
  trees: Float32Array;
  /** Höhe je Gebäude in Metern, Index wie in der Kachel; für die Auswahl per Klick */
  heights: { lod2: Float32Array; osm: Float32Array };
  /** Dachflächen je Gebäude für die Solarmodule */
  roofFaces: RoofFaces;
}

/**
 * Alle Flächen einer Kachel, rein und ohne WebGL (im Worker oder im Test nutzbar). turned: OSM-Gebäude (Index in der
 * Kachel), deren geschätztes Dach gedreht ist.
 */
export function buildTileGeometry(tile: Tile, turned: readonly number[] = []): TileGeometry {
  const walls = new MeshBuilder();
  const roofs = new MeshBuilder();
  const ground = new MeshBuilder();
  const water = new MeshBuilder();
  const steel = new MeshBuilder();
  const windows = { dark: new MeshBuilder(), lit: new MeshBuilder() };
  const roofFaces = new RoofCollector();
  buildGround(tile, ground, water, steel);
  buildBuildings(tile, { walls, roofs, windows, roofFaces }, new Set(turned));
  const trees = new Float32Array(tile.trees.length);
  for (let k = 0; k < tile.trees.length; k++) {
    trees[k] = (tile.trees[k] ?? 0) / 10;
  }
  return {
    walls: walls.build(),
    roofs: roofs.build(),
    ground: ground.build(),
    water: water.build(),
    steel: steel.build(),
    windows: windows.dark.build(),
    litWindows: windows.lit.build(),
    trees,
    roofFaces: roofFaces.build(),
    heights: {
      lod2: Float32Array.from(tile.lod2, (building) => building.height / 10),
      osm: Float32Array.from(tile.osm, (building) => building.height / 10),
    },
  };
}
