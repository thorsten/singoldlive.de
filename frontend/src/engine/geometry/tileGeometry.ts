import { TILE_DM, type Tile } from '../decode';
import { buildBuildings } from './buildings';
import { buildGround } from './ground';
import { MeshBuilder, rgb, type MeshData } from './meshBuilder';
import { RoofCollector, type RoofFaces } from './roofFaces';
import { DrapedBuilder, heightAt, terrainGrid, type Terrain } from '../terrain';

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
  /** Versuch „Gelände“: der Boden selbst unter der Kachel (nur OSM-Kachel), Ziel von Zoom und Schatten */
  terrain?: MeshData | null;
  /** Versuch „Gelände“: Höhe des Bodens am Fuß jedes Baums in Metern, Reihenfolge wie trees */
  treeHeights?: Float32Array;
}

/** Farbe der Grundplatte (Wiese, wo keine Fläche aus OSM liegt) */
const PLATE = rgb('#A9C77C');

/**
 * Alle Flächen einer Kachel, rein und ohne WebGL (im Worker oder im Test nutzbar). turned: OSM-Gebäude (Index in der
 * Kachel), deren geschätztes Dach gedreht ist.
 */
export function buildTileGeometry(tile: Tile, turned: readonly number[] = [], terrain: Terrain | null = null): TileGeometry {
  const walls = new MeshBuilder();
  const roofs = new MeshBuilder();
  const ground = terrain === null ? new MeshBuilder() : new DrapedBuilder(terrain);
  const water = new MeshBuilder();
  const steel = terrain === null ? new MeshBuilder() : new DrapedBuilder(terrain);
  const windows = { dark: new MeshBuilder(), lit: new MeshBuilder() };
  const roofFaces = new RoofCollector();
  buildGround(tile, ground, water, steel, terrain);
  buildBuildings(tile, { walls, roofs, windows, roofFaces, terrain }, new Set(turned));
  const trees = new Float32Array(tile.trees.length);
  for (let k = 0; k < tile.trees.length; k++) {
    trees[k] = (tile.trees[k] ?? 0) / 10;
  }
  let extra: Pick<TileGeometry, 'terrain' | 'treeHeights'> = {};
  if (terrain !== null) {
    const treeHeights = new Float32Array(trees.length / 3);
    for (let k = 0; k < treeHeights.length; k++) {
      treeHeights[k] = heightAt(terrain, trees[k * 3] ?? 0, trees[k * 3 + 1] ?? 0);
    }
    const plate = new MeshBuilder();
    if (tile.set === 'osm') {
      const x0 = (tile.i * TILE_DM) / 10;
      const z0 = (tile.j * TILE_DM) / 10;
      terrainGrid(plate, terrain, [x0, z0, x0 + TILE_DM / 10, z0 + TILE_DM / 10], PLATE, 0.93);
    }
    extra = { terrain: plate.build(), treeHeights };
  }
  return {
    ...extra,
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
