/**
 * Früher Start der Stadt ohne WebGL (Auftrag „Die Stadt ist sofort da“, docs/DECISIONS.md): Manifest, Gelände, Zugwege,
 * Wasserläufe und die Kacheln des Startblicks laden, während three.js noch unterwegs ist. Läuft aus dem ersten Skript
 * der Seite, nicht über <link rel="preload"> im Kopf: Dort stritten die Dateien mit Schriften und Programm um die
 * Leitung und hielten die Überschrift (LCP) auf. Die Engine übernimmt Worker, Dateien und fertige Kacheln.
 */
import { fitDistance, startView, tileCentre, tileRadius } from './camera';
import { TileLoader, workerCount, type WorkerLike } from './tileLoader';
import { PARALLEL, refill } from './tilePacing';
import { orderTiles, planTiles, type ManifestTile, type Screen } from './tilePlan';

/** Was die Engine aus manifest.json braucht */
export interface CityManifest {
  tiles: ManifestTile[];
  places?: string;
  trains?: string;
  water?: string;
  terrain?: { path?: unknown };
  stops?: { osm?: string };
  roads?: string;
}

/** Die Dateien, aus denen der Boden entsteht; null: fehlt, lädt nicht oder ist abgeschaltet */
export interface GroundFiles {
  trains: ArrayBuffer | null;
  raster: ArrayBuffer | null;
  water: ArrayBuffer | null;
}

export interface CityStart {
  readonly loader: TileLoader;
  /** Zahl der Worker, für Tests und Messungen */
  readonly workers: number;
  /** Lehnt ab, wenn das Manifest nicht lädt: Dann startet die Stadt nicht */
  readonly manifest: Promise<CityManifest>;
  /** Die Worker haben das Gelände schon, wenn dieses Promise erfüllt ist */
  readonly files: Promise<GroundFiles>;
  /** Die Engine übernimmt: Ab jetzt plant sie selbst, hier startet keine Kachel mehr */
  handOver(): void;
}

export interface CityStartOptions {
  base?: string;
  /** Größe der Bühne in CSS-Pixeln: Sie bestimmt den Startblick (Telefon hochkant oder ganze Stadt) */
  screen: Screen;
  /** false: flache Stadt, das Höhenraster wird nicht geladen */
  terrain?: boolean;
  parallel?: number;
  workers?: number;
  createWorker?: () => WorkerLike;
  fetcher?: typeof fetch;
}

/**
 * Worker der Kacheln. In der Entwicklung liegt die Seite auf einem anderen Port als der Vite-Dev-Server
 * (localhost:8080 und :5173); ein Worker von fremder Herkunft ist verboten (SecurityError), die Seite fiele auf das
 * Standbild zurück. Dann lädt ein Worker eigener Herkunft das Modul vom Dev-Server. Im Build stellt sich die Frage nicht.
 */
export function createTileWorker(): Worker {
  try {
    return new Worker(new URL('./tileWorker.entry.ts', import.meta.url), { type: 'module' });
  } catch (error) {
    if (!import.meta.env.DEV) {
      throw error;
    }
    // Zusammengesetzt, damit Vite die Datei nicht als Asset behandelt
    const module = new URL(['.', 'tileWorker.entry.ts'].join('/'), import.meta.url);
    // Adressen wie /city/… gelten für die Seite; der Worker aus einem Blob hat keine Herkunft, an der sie hängen könnten
    const fetchFromPage = `const f = self.fetch.bind(self); self.fetch = (input, init) => f(typeof input === 'string' ? new URL(input, ${JSON.stringify(window.location.origin)}) : input, init);`;
    const source = new Blob([`import ${JSON.stringify(module.href)};\n${fetchFromPage}`], { type: 'text/javascript' });
    return new Worker(URL.createObjectURL(source), { type: 'module' });
  }
}

/** Zwei Worker, wo das Rechnen bremst; Telefone und Geräte mit wenig Speicher behalten einen (tileLoader.ts) */
function deviceWorkers(): number {
  return workerCount({
    deviceMemory: (navigator as Navigator & { deviceMemory?: number }).deviceMemory,
    hardwareConcurrency: navigator.hardwareConcurrency,
    phone: window.matchMedia('(pointer: coarse)').matches && Math.min(window.screen.width, window.screen.height) < 600,
  });
}

/**
 * Startet das Laden der Stadt: Manifest, dann gleichzeitig Zugwege, Höhenraster und Wasserläufe; die Worker formen den
 * Boden, und die Kacheln des Startblicks laufen in der Reihenfolge von orderTiles() durch, immer parallel viele
 * gleichzeitig, bis die Engine übernimmt. Geladen wird genau, was die Engine für den Startblick plant (planTiles).
 */
export function startCity(options: CityStartOptions): CityStart {
  const base = options.base ?? '/city';
  const fetcher = options.fetcher ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init));
  const workers = Math.max(1, Math.floor(options.workers ?? deviceWorkers()));
  const loader = new TileLoader(Array.from({ length: workers }, options.createWorker ?? createTileWorker));
  let handedOver = false;

  /** Datei unter /city; null, wenn sie fehlt oder nicht lädt */
  const buffer = async (path: string): Promise<ArrayBuffer | null> => {
    try {
      const response = await fetcher(`${base}/${path}`);
      return response.ok ? await response.arrayBuffer() : null;
    } catch {
      return null;
    }
  };

  const manifest = fetcher(`${base}/manifest.json`).then(async (response) => {
    if (!response.ok) {
      throw new Error(`manifest: HTTP ${response.status}`);
    }
    return (await response.json()) as CityManifest;
  });

  const files = manifest.then(async (city): Promise<GroundFiles> => {
    const path = city.terrain?.path;
    const withTerrain = (options.terrain ?? true) && typeof path === 'string';
    const [trains, raster, water] = await Promise.all([
      buffer(city.trains ?? 'osm/trains.bin'),
      withTerrain ? buffer(path) : null,
      withTerrain && city.water !== undefined ? buffer(city.water) : null,
    ]);
    if (raster === null) {
      loader.setGround(null);
    } else {
      loader.setGroundFiles(raster, trains, water);
    }
    return { trains, raster, water };
  });

  // Lädt das Manifest nicht, erfährt es die Engine beim Warten darauf; ohne sie soll daraus kein unbehandelter Fehler werden
  manifest.catch(() => undefined);
  files.catch(() => undefined);

  // Kacheln des Startblicks, sobald die Worker den Boden haben
  void Promise.all([manifest, files])
    .then(([city]) => {
      const aspect = Math.max(1, options.screen.width) / Math.max(1, options.screen.height);
      const view = fitDistance(startView(aspect), aspect);
      const centre = tileCentre(view);
      const queue = orderTiles(planTiles(city.tiles, centre.x, centre.z, tileRadius(view), new Set()).load, view, options.screen);
      let running = 0;
      const next = (): void => {
        if (handedOver) {
          return;
        }
        for (const tile of refill(queue, running, options.parallel ?? PARALLEL)) {
          queue.shift();
          running += 1;
          const parts = [tile.lod2, tile.osm, tile.trees].filter((file): file is string => file !== undefined);
          void Promise.all(parts.map((file) => loader.prefetch(`${base}/${file}`))).then(() => {
            running -= 1;
            next();
          });
        }
      };
      next();
    })
    .catch(() => undefined);

  return {
    loader,
    workers,
    manifest,
    files,
    handOver: () => {
      handedOver = true;
    },
  };
}
