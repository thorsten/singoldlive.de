// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fitDistance, startView, tileCentre, tileRadius } from './camera';
import { createTileWorker, startCity, type CityManifest } from './cityStart';
import { decodeTile } from './decode';
import { buildTileGeometry } from './geometry/tileGeometry';
import type { WorkerLike } from './tileLoader';
import { orderTiles, planTiles } from './tilePlan';
import type { TileRequest, TileResponse, WorkerMessage } from './tileWorker';

const CITY = join(__dirname, '..', '..', '..', 'public', 'city');
const manifest = JSON.parse(readFileSync(join(CITY, 'manifest.json'), 'utf8')) as CityManifest;
const geometry = buildTileGeometry(decodeTile(new Uint8Array(readFileSync(join(CITY, 'osm/x0z0.bin'))).buffer));

class FakeWorker implements WorkerLike {
  readonly sent: WorkerMessage[] = [];
  onmessage: ((event: MessageEvent<TileResponse>) => void) | null = null;
  terminated = false;

  postMessage(message: WorkerMessage): void {
    this.sent.push(message);
  }

  get tiles(): TileRequest[] {
    return this.sent.filter((message): message is TileRequest => !('type' in message));
  }

  /** Beantwortet die älteste offene Anfrage */
  private answered = 0;
  answer(ok = true): void {
    const request = this.tiles[this.answered++];
    if (request === undefined) {
      throw new Error('nothing to answer');
    }
    this.onmessage?.({ data: ok ? { id: request.id, ok: true, geometry } : { id: request.id, ok: false, error: 'HTTP 500' } } as MessageEvent<TileResponse>);
  }

  terminate(): void {
    this.terminated = true;
  }
}

/** Liefert Manifest und Dateien wie der Server; fehlende Pfade mit 404 */
function server(files: Record<string, BodyInit>) {
  return vi.fn((input: RequestInfo | URL) => {
    const body = files[String(input)];
    return Promise.resolve(body === undefined ? new Response('', { status: 404 }) : new Response(body));
  }) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
}

const bytes = (length: number) => new Uint8Array(length).buffer;
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const DESKTOP = { width: 1280, height: 800 };

describe('startCity', () => {
  const full = () =>
    server({
      '/city/manifest.json': JSON.stringify(manifest),
      [`/city/${manifest.trains ?? 'osm/trains.bin'}`]: bytes(3),
      [`/city/${String(manifest.terrain?.path)}`]: bytes(5),
      [`/city/${manifest.water ?? ''}`]: bytes(7),
    });

  it('loads manifest, ground files and the tiles of the start view in the order of the picture', async () => {
    const worker = new FakeWorker();
    const fetcher = full();
    const city = startCity({ screen: DESKTOP, workers: 1, parallel: 4, createWorker: () => worker, fetcher });
    expect(city.workers).toBe(1);
    expect((await city.manifest).tiles).toHaveLength(manifest.tiles.length);
    const files = await city.files;
    expect([files.trains?.byteLength, files.raster?.byteLength, files.water?.byteLength]).toEqual([3, 5, 7]);
    await settle();

    // Erst das Gelände aus den Dateien, dann Kacheln: Der Worker formt den Boden selbst
    expect(worker.sent[0]).toMatchObject({ type: 'groundFiles' });
    const view = fitDistance(startView(1.6), 1.6);
    const centre = tileCentre(view);
    const order = orderTiles(planTiles(manifest.tiles, centre.x, centre.z, tileRadius(view), new Set()).load, view, DESKTOP);
    const urls = (count: number) => order.slice(0, count).flatMap((tile) => [tile.lod2, tile.osm, tile.trees].filter((file) => file !== undefined).map((file) => `/city/${file}`));
    expect(worker.tiles.map((request) => request.url)).toEqual(urls(4));

    // Eine Kachel ist fertig (alle ihre Dateien): Die fünfte rückt nach
    const first = order[0];
    const parts = [first?.lod2, first?.osm, first?.trees].filter((file) => file !== undefined).length;
    for (let k = 0; k < parts; k++) {
      worker.answer();
    }
    await settle();
    expect(worker.tiles.map((request) => request.url)).toEqual(urls(5));
    expect(city.loader.waiting).toBeGreaterThanOrEqual(parts);

    // Die Engine holt ab, was schon da ist, ohne neue Anfrage
    const before = worker.tiles.length;
    await expect(city.loader.load(urls(1)[0] ?? '')).resolves.toBe(geometry);
    expect(worker.tiles).toHaveLength(before);
  });

  it('stops starting tiles once the engine takes over', async () => {
    const worker = new FakeWorker();
    const city = startCity({ screen: DESKTOP, workers: 1, parallel: 2, createWorker: () => worker, fetcher: full() });
    await city.files;
    await settle();
    const started = worker.tiles.length;
    city.handOver();
    worker.answer();
    worker.answer();
    worker.answer(false);
    await settle();
    expect(worker.tiles).toHaveLength(started);
  });

  it('goes on after a tile that fails', async () => {
    const worker = new FakeWorker();
    // Telefon hochkant: der Startblick auf den Bahnhof
    const city = startCity({ screen: { width: 412, height: 823 }, workers: 1, parallel: 1, createWorker: () => worker, fetcher: full() });
    await city.files;
    await settle();
    const started = worker.tiles.length;
    for (let k = 0; k < started; k++) {
      worker.answer(false);
    }
    await settle();
    expect(worker.tiles.length).toBeGreaterThan(started);
    expect(city.loader.waiting).toBe(worker.tiles.length - started);
  });

  it('stays flat without terrain: no raster, no water, plain ground for the workers', async () => {
    const first = new FakeWorker();
    const second = new FakeWorker();
    const made = [first, second];
    const fetcher = full();
    const city = startCity({ screen: DESKTOP, terrain: false, workers: 2, createWorker: () => made.shift() as FakeWorker, fetcher });
    const files = await city.files;
    expect(files).toEqual({ trains: expect.any(ArrayBuffer), raster: null, water: null });
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(first.sent[0]).toEqual({ type: 'ground', ground: null });
    expect(second.sent[0]).toEqual({ type: 'ground', ground: null });
  });

  it('reports files that are missing or do not load as null', async () => {
    const worker = new FakeWorker();
    const fetcher = vi.fn((input: RequestInfo | URL) =>
      String(input).endsWith('manifest.json') ? Promise.resolve(new Response(JSON.stringify({ tiles: [], terrain: { path: 'terrain/x.dat' } }))) : Promise.reject(new Error('offline')),
    ) as unknown as typeof fetch;
    const city = startCity({ screen: DESKTOP, workers: 1, createWorker: () => worker, fetcher });
    expect(await city.files).toEqual({ trains: null, raster: null, water: null });
    await settle();
    expect(worker.tiles).toHaveLength(0);
  });

  it('rejects the manifest when the server refuses it and starts nothing', async () => {
    const worker = new FakeWorker();
    const city = startCity({ screen: DESKTOP, workers: 1, createWorker: () => worker, fetcher: server({}) });
    await expect(city.manifest).rejects.toThrow('manifest: HTTP 404');
    await expect(city.files).rejects.toThrow('manifest: HTTP 404');
    await settle();
    expect(worker.sent).toHaveLength(0);
  });
});

describe('startCity in the browser', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('creates the workers for the device and fetches with the page', async () => {
    const created: { url: string; options: WorkerOptions | undefined }[] = [];
    vi.stubGlobal(
      'Worker',
      class extends FakeWorker {
        constructor(url: URL | string, options?: WorkerOptions) {
          super();
          created.push({ url: String(url), options });
        }
      },
    );
    vi.stubGlobal('navigator', { hardwareConcurrency: 8, deviceMemory: 8 });
    const fetcher = vi.fn(() => Promise.resolve(new Response('', { status: 503 })));
    vi.stubGlobal('fetch', fetcher);
    const city = startCity({ screen: DESKTOP });
    expect(city.workers).toBe(2);
    expect(created).toHaveLength(2);
    expect(created[0]?.url).toContain('tileWorker.entry');
    expect(created[0]?.options).toEqual({ type: 'module' });
    await expect(city.manifest).rejects.toThrow('manifest: HTTP 503');
    expect(fetcher).toHaveBeenCalledWith('/city/manifest.json', undefined);
  });

  it('falls back to a worker of its own origin in development', () => {
    const sources: string[] = [];
    vi.stubGlobal(
      'Worker',
      class extends FakeWorker {
        constructor(url: URL | string) {
          super();
          if (!String(url).startsWith('blob:')) {
            throw new DOMException('cross origin', 'SecurityError');
          }
          sources.push(String(url));
        }
      },
    );
    const createObjectURL = vi.fn(() => 'blob:local');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL }));
    expect(createTileWorker()).toBeInstanceOf(FakeWorker);
    expect(sources).toEqual(['blob:local']);
    expect(createObjectURL).toHaveBeenCalledTimes(1);
  });
});
