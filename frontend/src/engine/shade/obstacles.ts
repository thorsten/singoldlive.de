/**
 * Was Schatten wirft, je Kachel und ohne WebGL: Wände und Dächer genau so, wie die Stadt sie zeichnet (buildBuildings,
 * amtliche Dachformen, Häuser aus OpenStreetMap mit geschätztem Dach, Bahnsteige), und die amtlichen Einzelbäume mit
 * gemessener Höhe als Krone und Stamm (engine/trees.ts). Bäume aus OpenStreetMap und gezeichnete im Wald zählen nicht:
 * Ihre Höhe ist nicht gemessen.
 */
import type { Tile } from '../decode';
import { buildBuildings } from '../geometry/buildings';
import { MeshBuilder } from '../geometry/meshBuilder';
import { RoofCollector } from '../geometry/roofFaces';
import { heightAt, type Terrain } from '../terrain';
import { crownForm, treeShape } from '../trees';
import { bin, type Bins } from './grid';

/** Kantenlänge der Zellen, Meter: ein Haus füllt wenige Zellen, ein Strahl prüft nur die Häuser an seinem Weg */
export const CELL = 16;

export interface Solids extends Bins {
  /** Je Dreieck neun Werte: drei Ecken x, y, z in Metern */
  positions: Float32Array;
}

/** Werte je Baum in Trees.data: x, Mitte der Krone (y), z, Halbachse quer, Halbachse hoch, Fuß (y), Radius des Stamms */
export const TREE_VALUES = 7;

export interface Trees extends Bins {
  data: Float32Array;
}

export interface TileObstacles {
  solids: Solids | null;
  trees: Trees | null;
}

/** Radius des gezeichneten Stamms an seiner dicksten Stelle (Zylinder mit 0,45 in der Engine) mal Maßstab */
const TRUNK = 0.45;

/**
 * Wände und Dächer aller Dateien einer Kachel (lod2, osm) als Dreiecke im Raster. turned: Häuser aus OpenStreetMap mit
 * gedrehtem First (Einstellung von „Mein Haus“), wie beim Zeichnen.
 */
export function buildSolids(tiles: readonly Tile[], ground: Terrain | null, turned: readonly number[] = []): Solids | null {
  const walls = new MeshBuilder();
  const roofs = new MeshBuilder();
  for (const tile of tiles) {
    // Fenster und Dachflächen für Module braucht die Schattenrechnung nicht; sie landen in Wegwerf-Sammlern
    const windows = { dark: new MeshBuilder(), lit: new MeshBuilder() };
    buildBuildings(tile, { walls, roofs, windows, roofFaces: new RoofCollector(), terrain: ground }, new Set(tile.set === 'osm' ? turned : []));
  }
  const parts = [walls.build(), roofs.build()].flatMap((mesh) => (mesh === null ? [] : [mesh.position]));
  const positions = new Float32Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    positions.set(part, offset);
    offset += part.length;
  }
  return solidsFrom(positions);
}

/** Dreiecke (je neun Werte) ins Raster sortiert; null ohne Dreiecke */
export function solidsFrom(positions: Float32Array): Solids | null {
  const bins = bin(positions.length / 9, CELL, (k, out) => {
    const p = k * 9;
    const x = [positions[p] as number, positions[p + 3] as number, positions[p + 6] as number];
    const z = [positions[p + 2] as number, positions[p + 5] as number, positions[p + 8] as number];
    out[0] = Math.min(...x);
    out[1] = Math.min(...z);
    out[2] = Math.max(...x);
    out[3] = Math.max(...z);
    out[4] = Math.max(positions[p + 1] as number, positions[p + 4] as number, positions[p + 7] as number);
  });
  return bins === null ? null : { ...bins, positions };
}

/** Amtliche Einzelbäume einer Kachel (trees/x{i}z{j}.bin): Krone als Ellipsoid, Stamm als Zylinder, Fuß auf dem Boden */
export function buildTrees(tile: Pick<Tile, 'officialTrees'>, ground: Terrain | null): Trees | null {
  const count = tile.officialTrees.length / 4;
  const data = new Float32Array(count * TREE_VALUES);
  for (let k = 0; k < count; k++) {
    const xDm = tile.officialTrees[k * 4] as number;
    const zDm = tile.officialTrees[k * 4 + 1] as number;
    const x = xDm / 10;
    const z = zDm / 10;
    const foot = ground === null ? 0 : heightAt(ground, x, z);
    const shape = treeShape((tile.officialTrees[k * 4 + 2] as number) / 10, (tile.officialTrees[k * 4 + 3] as number) / 10, crownForm(xDm, zDm));
    data.set([x, foot + shape.crownCentre, z, shape.crownWidth, shape.crownHeight, foot, TRUNK * shape.trunkScale], k * TREE_VALUES);
  }
  const bins = bin(count, CELL, (k, out) => {
    const p = k * TREE_VALUES;
    const r = Math.max(data[p + 3] as number, data[p + 6] as number);
    out[0] = (data[p] as number) - r;
    out[1] = (data[p + 2] as number) - r;
    out[2] = (data[p] as number) + r;
    out[3] = (data[p + 2] as number) + r;
    out[4] = (data[p + 1] as number) + (data[p + 4] as number);
  });
  return bins === null ? null : { ...bins, data };
}
