import { TILE_DM, type Tile } from '../decode';
import { buildBuildings } from './buildings';
import { buildGround } from './ground';
import { MeshBuilder, rgb, type MeshData } from './meshBuilder';
import { RoofCollector, type RoofFaces } from './roofFaces';
import { DrapedBuilder, heightAt, terrainGrid, type Terrain } from '../terrain';
import { sizeToTree, TREE_STRIDE, treeInstances, type TreeInstances } from '../trees';

export { TREE_STRIDE };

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
  /** Bäume als [x, z, Höhe, Kronenradius] in Metern (TREE_STRIDE je Baum); gezeichnet als InstancedMesh */
  trees: Float32Array;
  /** Höhe je Gebäude in Metern, Index wie in der Kachel; für die Auswahl per Klick */
  heights: { lod2: Float32Array; osm: Float32Array };
  /** Dachflächen je Gebäude für die Solarmodule */
  roofFaces: RoofFaces;
  /** Versuch „Gelände“: der Boden selbst unter der Kachel (nur OSM-Kachel), Ziel von Zoom und Schatten */
  terrain?: MeshData | null;
  /** Versuch „Gelände“: Höhe des Bodens am Fuß jedes Baums in Metern, Reihenfolge wie trees */
  treeHeights?: Float32Array;
  /** Matrizen der Kronen und Stämme, im Worker vorgerechnet (engine/trees.ts) */
  treeInstances: TreeInstances;
}

/**
 * Alle Bäume einer Kachel als [x, z, Höhe, Kronenradius] in Metern: amtliche mit gemessener Höhe und geschätzter
 * Krone, Bäume aus OSM und gezeichnete über ihre Größe (sizeToTree).
 */
export function treeList(tile: Pick<Tile, 'trees' | 'officialTrees'>): Float32Array {
  const drawn = tile.trees.length / 3;
  const official = tile.officialTrees.length / 4;
  const trees = new Float32Array((drawn + official) * TREE_STRIDE);
  for (let k = 0; k < official; k++) {
    for (let v = 0; v < 4; v++) {
      trees[k * TREE_STRIDE + v] = (tile.officialTrees[k * 4 + v] ?? 0) / 10;
    }
  }
  for (let k = 0; k < drawn; k++) {
    const { height, crown } = sizeToTree((tile.trees[k * 3 + 2] ?? 0) / 10);
    const n = (official + k) * TREE_STRIDE;
    trees[n] = (tile.trees[k * 3] ?? 0) / 10;
    trees[n + 1] = (tile.trees[k * 3 + 1] ?? 0) / 10;
    trees[n + 2] = height;
    trees[n + 3] = crown;
  }
  return trees;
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
  const trees = treeList(tile);
  let extra: Pick<TileGeometry, 'terrain' | 'treeHeights'> = {};
  if (terrain !== null) {
    const treeHeights = new Float32Array(trees.length / TREE_STRIDE);
    for (let k = 0; k < treeHeights.length; k++) {
      treeHeights[k] = heightAt(terrain, trees[k * TREE_STRIDE] ?? 0, trees[k * TREE_STRIDE + 1] ?? 0);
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
    treeInstances: treeInstances(trees, extra.treeHeights),
    roofFaces: roofFaces.build(),
    heights: {
      lod2: Float32Array.from(tile.lod2, (building) => building.height / 10),
      osm: Float32Array.from(tile.osm, (building) => building.height / 10),
    },
  };
}
