import { NO_TAG, OSM_TAG } from './geometry/meshBuilder';

/** Ein angeklicktes Gebäude: Verweis wie in den Adressdateien (scripts/city/FORMAT.md) und seine Höhe */
export interface BuildingPick {
  set: 'lod2' | 'osm';
  i: number;
  j: number;
  index: number;
  /** Meter über Grund */
  height: number;
  /** Häuser nur aus OSM: Höhe geschätzt (Stockwerke oder Art), sonst amtlich gemessen */
  estimated: boolean;
  /** Wo das Haus angeklickt wurde (Meter der Stadt); fehlt, wenn nicht per Klick gewählt */
  x?: number;
  z?: number;
  /** Anlagen aus /api/plants, deren Module auf diesem Dach liegen; fehlt ohne Anlage */
  plants?: PickedPlant[];
}

/** Was die Tafel zu einer Anlage zeigt: nur Felder, die /api/plants liefert */
export interface PickedPlant {
  id: string;
  kw: number;
  name: string | null;
  /** „JJJJ-MM“ */
  commissioned: string | null;
}

/** Aus der Marke eines Dreiecks das Gebäude; null für Boden, Bahnsteige und alles ohne Gebäude */
export function pickBuilding(
  tag: number | undefined,
  tile: { i: number; j: number },
  heights: { lod2: Float32Array; osm: Float32Array },
): BuildingPick | null {
  if (tag === undefined || tag === NO_TAG) {
    return null;
  }
  const osm = tag >= OSM_TAG;
  const index = osm ? tag - OSM_TAG : tag;
  const height = (osm ? heights.osm : heights.lod2)[index];
  if (height === undefined) {
    return null;
  }
  return { set: osm ? 'osm' : 'lod2', i: tile.i, j: tile.j, index, height, estimated: osm };
}
