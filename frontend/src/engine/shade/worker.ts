/**
 * „Wann habe ich Sonne?“ im eigenen Web Worker, erst mit dem ersten Öffnen der Karte geladen: holt Manifest, Gelände
 * und die Kacheln, die an diesem Tag in Sonnenrichtung liegen (auch wenn sie nicht im Bild sind), und rechnet den Tag
 * (day.ts). Die Dateien sind dieselben wie für das Bild und kommen meist aus dem Cache des Browsers. Die gewählte
 * Stelle bleibt im Browser: Abgerufen werden nur ganze Kacheln von 400 m. Die Logik steht in serveSun(), rein und
 * testbar; sunWorker.entry.ts bindet sie an onmessage.
 */
import type { CivilDate } from '../../hours/berlinTime';
import type { CityManifest } from '../cityStart';
import { decodeTile } from '../decode';
import { groundFromFiles } from '../groundModel';
import type { Terrain } from '../terrain';
import type { ManifestTile } from '../tilePlan';
import { atEdge, neededTiles, sunDay, type Spot } from './day';
import { buildSolids, buildTrees, type TileObstacles } from './obstacles';

export interface SunRequest {
  id: number;
  /** Basis der Stadtdaten, sonst /city */
  base?: string;
  spot: Spot;
  date: CivilDate;
  /** false: flache Stadt, wie das Bild sie dann zeichnet */
  terrain?: boolean;
  /** Häuser aus OpenStreetMap mit gedrehtem First je Kachel „i,j“ (Einstellung von „Mein Haus“) */
  turned?: Record<string, number[]>;
}

export type SunResponse =
  | {
      id: number;
      ok: true;
      /** Beginn des Tags in Berlin, Epoche in ms */
      start: number;
      slots: Uint8Array;
      /** Die Stelle liegt am Rand der gebauten Stadt: Dahinter ist nichts bekannt */
      edge: boolean;
      /** Kacheln, deren Häuser und Bäume mitgerechnet sind */
      tiles: number;
      /** Dauer in Millisekunden: Kacheln holen und aufbereiten, dann der Tag selbst */
      loadMs: number;
      computeMs: number;
    }
  | { id: number; ok: false; error: string };

/** Hält Manifest, Gelände und aufbereitete Kacheln zwischen den Anfragen */
export function serveSun(
  scope: { postMessage: (message: SunResponse, transfer: Transferable[]) => void },
  fetcher: typeof fetch = (input, init) => fetch(input, init),
  clock: () => number = () => performance.now(),
): (request: SunRequest) => Promise<void> {
  let loadedBase: string | null = null;
  let manifest: Promise<CityManifest> | null = null;
  const grounds = new Map<boolean, Promise<Terrain | null>>();
  const tiles = new Map<string, Promise<TileObstacles>>();

  const buffer = async (url: string): Promise<ArrayBuffer> => {
    const response = await fetcher(url);
    if (!response.ok) {
      throw new Error(`${url}: HTTP ${response.status}`);
    }
    return response.arrayBuffer();
  };
  /** Datei, die fehlen darf: null */
  const optional = (url: string): Promise<ArrayBuffer | null> => buffer(url).catch(() => null);

  const loadGround = async (base: string, city: CityManifest, wanted: boolean): Promise<Terrain | null> => {
    const path = city.terrain?.path;
    if (!wanted || typeof path !== 'string') {
      return null;
    }
    // Wie cityStart.ts und tileWorker.ts: Zugwege und Wasser dürfen fehlen, ein kaputtes Raster heißt flach
    const [raster, trains, water] = await Promise.all([optional(`${base}/${path}`), optional(`${base}/${city.trains ?? 'osm/trains.bin'}`), city.water === undefined ? null : optional(`${base}/${city.water}`)]);
    if (raster === null) {
      return null;
    }
    try {
      return groundFromFiles(raster, trains, water);
    } catch {
      return null;
    }
  };

  const loadTile = async (base: string, tile: ManifestTile, ground: Terrain | null, turned: readonly number[]): Promise<TileObstacles> => {
    const [lod2, osm, trees] = await Promise.all([tile.lod2, tile.osm, tile.trees].map((file) => (file === undefined ? null : buffer(`${base}/${file}`))));
    const buildings = [lod2, osm].flatMap((file) => (file === null || file === undefined ? [] : [decodeTile(file)]));
    return {
      solids: buildSolids(buildings, ground, turned),
      trees: trees === null || trees === undefined ? null : buildTrees(decodeTile(trees), ground),
    };
  };

  const answer = async (request: SunRequest): Promise<SunResponse> => {
    const started = clock();
    const base = request.base ?? '/city';
    if (base !== loadedBase) {
      loadedBase = base;
      manifest = null;
      grounds.clear();
      tiles.clear();
    }
    manifest ??= fetcher(`${base}/manifest.json`).then(async (response) => {
      if (!response.ok) {
        throw new Error(`manifest: HTTP ${response.status}`);
      }
      return (await response.json()) as CityManifest;
    });
    const city = await manifest;
    const withTerrain = request.terrain ?? true;
    let ground = grounds.get(withTerrain);
    if (ground === undefined) {
      ground = loadGround(base, city, withTerrain);
      grounds.set(withTerrain, ground);
    }
    const terrain = await ground;
    const needed = neededTiles(request.spot, request.date, city.tiles);
    const obstacles = await Promise.all(
      needed.map((tile) => {
        const turned = request.turned?.[`${tile.i},${tile.j}`] ?? [];
        const key = `${withTerrain ? 1 : 0} ${tile.i},${tile.j} ${turned.join(',')}`;
        let loading = tiles.get(key);
        if (loading === undefined) {
          loading = loadTile(base, tile, terrain, turned);
          tiles.set(key, loading);
          // Eine gescheiterte Kachel beim nächsten Mal neu holen
          loading.catch(() => tiles.delete(key));
        }
        return loading;
      }),
    );
    const loaded = clock();
    const day = sunDay({ ground: terrain, tiles: obstacles }, request.spot, request.date);
    const edge = atEdge(request.spot, request.date, day, city.tiles);
    return { id: request.id, ok: true, start: day.start, slots: day.slots, edge, tiles: needed.length, loadMs: loaded - started, computeMs: clock() - loaded };
  };

  return async (request) => {
    let response: SunResponse;
    try {
      response = await answer(request);
    } catch (error: unknown) {
      // Fehlt eine Datei, gibt es kein Ergebnis: lieber keines als eines ohne die Häuser dieser Kachel
      manifest?.catch(() => {
        manifest = null;
      });
      response = { id: request.id, ok: false, error: error instanceof Error ? error.message : String(error) };
    }
    scope.postMessage(response, response.ok ? [response.slots.buffer] : []);
  };
}
