import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { decodeTile } from './decode';
import { buildTileGeometry } from './geometry/tileGeometry';
import { TileLoader, workerCount, type WorkerLike } from './tileLoader';
import { handle, serve, shadeTile, transferables, type TileRequest, type TileResponse } from './tileWorker';

const CITY = join(__dirname, '..', '..', '..', 'public', 'city');

function file(path: string): ArrayBuffer {
  const bytes = readFileSync(join(CITY, path));
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

describe('tile worker', () => {
  it('fetches, decodes and builds a tile', async () => {
    const fetcher = vi.fn(() => Promise.resolve(new Response(file('lod2/x-1z-1.bin'))));
    const response = await handle({ id: 7, url: '/city/lod2/x-1z-1.bin' }, fetcher as unknown as typeof fetch);

    expect(fetcher).toHaveBeenCalledWith('/city/lod2/x-1z-1.bin');
    // Wie im Hauptthread gebaut, nur fertig
    const direct = buildTileGeometry(decodeTile(file('lod2/x-1z-1.bin')));
    expect(response.ok && response.geometry.walls?.position).toEqual(direct.walls?.position);
    expect(response.ok && response.geometry.litWindows?.position.length).toBe(direct.litWindows?.position.length);
    expect(response.id).toBe(7);
  });

  it('reports HTTP errors, network errors and broken files', async () => {
    const answer = (value: Response | Error) =>
      (() => (value instanceof Error ? Promise.reject(value) : Promise.resolve(value))) as unknown as typeof fetch;

    expect(await handle({ id: 1, url: 'x' }, answer(new Response('', { status: 404 })))).toEqual({ id: 1, ok: false, error: 'HTTP 404' });
    expect(await handle({ id: 2, url: 'x' }, answer(new Error('offline')))).toEqual({ id: 2, ok: false, error: 'offline' });
    expect(await handle({ id: 3, url: 'x' }, answer(new Response('kaputt')))).toMatchObject({ id: 3, ok: false });
    const odd = (() => Promise.reject('string')) as unknown as typeof fetch;
    expect(await handle({ id: 4, url: 'x' }, odd)).toEqual({ id: 4, ok: false, error: 'string' });
  });

  it('hands over every big array without copying, once each', () => {
    const osm = buildTileGeometry(decodeTile(file('osm/x-1z-1.bin')));
    const buffers = transferables(osm);
    expect(new Set(buffers).size).toBe(buffers.length);
    expect(buffers).toContain(osm.ground?.snow.buffer);
    expect(buffers.every((buffer) => buffer.byteLength > 0)).toBe(true);
    // Ohne Gebäude keine Wände und keine Fenster, also auch keine Felder dafür
    expect(osm.walls === null || buffers.includes(osm.walls.position.buffer as ArrayBuffer)).toBe(true);
    const trees = buildTileGeometry(decodeTile(file('trees/x-1z-1.bin')));
    expect(transferables(trees)).toContain(trees.trees.buffer);
    const lod2 = buildTileGeometry(decodeTile(file('lod2/x-1z-1.bin')));
    expect(transferables(lod2)).toContain(lod2.litWindows?.color.buffer);
  });

  it('computes normals and bounding spheres in the worker and transfers them', async () => {
    const fetcher = vi.fn(() => Promise.resolve(new Response(file('lod2/x-1z-1.bin'))));
    const response = await handle({ id: 1, url: '/city/lod2/x-1z-1.bin' }, fetcher as unknown as typeof fetch);
    if (!response.ok) {
      throw new Error(response.error);
    }
    const walls = response.geometry.walls;
    expect(walls?.normal).toHaveLength(walls?.position.length ?? -1);
    expect(walls?.sphere?.[3]).toBeGreaterThan(100);
    expect(transferables(response.geometry)).toContain(walls?.normal?.buffer);
    // Netze, die es nicht gibt, bleiben null
    const empty = shadeTile({ ...response.geometry, water: null });
    expect(empty.water).toBeNull();
    expect(empty.roofs?.normal).toBeDefined();
  });
});

class FakeWorker implements WorkerLike {
  readonly sent: TileRequest[] = [];
  onmessage: ((event: MessageEvent<TileResponse>) => void) | null = null;
  terminated = false;

  postMessage(message: TileRequest): void {
    this.sent.push(message);
  }

  reply(response: TileResponse): void {
    this.onmessage?.({ data: response } as MessageEvent<TileResponse>);
  }

  terminate(): void {
    this.terminated = true;
  }
}

describe('TileLoader', () => {
  it('matches answers to requests and asks once per URL', async () => {
    const worker = new FakeWorker();
    const loader = new TileLoader(worker);
    const geometry = buildTileGeometry(decodeTile(file('osm/x0z0.bin')));

    const first = loader.load('/city/osm/trains.bin');
    const again = loader.load('/city/osm/trains.bin');
    const other = loader.load('/city/osm/x0z0.bin');
    expect(again).toBe(first);
    expect(worker.sent.map((request) => request.id)).toEqual([1, 2]);

    worker.reply({ id: 99, ok: true, geometry });
    worker.reply({ id: 2, ok: false, error: 'HTTP 404' });
    worker.reply({ id: 1, ok: true, geometry });
    await expect(first).resolves.toBe(geometry);
    await expect(other).rejects.toThrow('HTTP 404');

    // Erledigt: dieselbe URL wird wieder angefragt
    void loader.load('/city/osm/trains.bin');
    expect(worker.sent).toHaveLength(3);
  });

  it('asks again for a tile with turned roofs and passes them to the worker', async () => {
    const worker = new FakeWorker();
    const loader = new TileLoader(worker);
    // Ein Haus mit geschätztem Satteldach (Rechteck) aus der Kachel
    const gabled = decodeTile(file('osm/x0z0.bin')).osm.findIndex((building) => building.rects.length > 0);
    const plain = loader.load('/city/osm/x0z0.bin');
    const turned = loader.load('/city/osm/x0z0.bin', [gabled]);
    expect(turned).not.toBe(plain);
    expect(loader.load('/city/osm/x0z0.bin', [gabled])).toBe(turned);
    expect(worker.sent).toEqual([
      { id: 1, url: '/city/osm/x0z0.bin' },
      { id: 2, url: '/city/osm/x0z0.bin', turned: [gabled] },
    ]);

    const fetcher = vi.fn(() => Promise.resolve(new Response(file('osm/x0z0.bin'))));
    const built = await handle(worker.sent[1] as TileRequest, fetcher as unknown as typeof fetch);
    const same = await handle(worker.sent[0] as TileRequest, fetcher as unknown as typeof fetch);
    expect(built.ok && same.ok && built.geometry.roofFaces.normals).not.toEqual(same.ok && same.geometry.roofFaces.normals);
    loader.dispose();
    await expect(plain).rejects.toThrow();
    await expect(turned).rejects.toThrow();
  });

  it('rejects open requests on dispose', async () => {
    const worker = new FakeWorker();
    const loader = new TileLoader(worker);
    const open = loader.load('/city/osm/x0z0.bin');
    loader.dispose();

    await expect(open).rejects.toThrow('loader disposed');
    expect(worker.terminated).toBe(true);
  });
});

describe('TileLoader with two workers', () => {
  it('gives each request to the worker with fewer open ones and the ground to both', async () => {
    const first = new FakeWorker();
    const second = new FakeWorker();
    const loader = new TileLoader([first, second]);
    loader.setGround(null);
    expect(first.sent).toHaveLength(1);
    expect(second.sent).toHaveLength(1);

    const a = loader.load('/city/a.bin');
    const b = loader.load('/city/b.bin');
    const c = loader.load('/city/c.bin');
    expect(first.sent.slice(1).map((message) => message.url)).toEqual(['/city/a.bin', '/city/c.bin']);
    expect(second.sent.slice(1).map((message) => message.url)).toEqual(['/city/b.bin']);

    // Der zweite wird fertig: Die nächste Anfrage geht an ihn
    const geometry = buildTileGeometry(decodeTile(file('osm/x0z0.bin')));
    second.onmessage?.({ data: { id: second.sent[1]?.id ?? -1, ok: true, geometry } } as MessageEvent<TileResponse>);
    await expect(b).resolves.toBe(geometry);
    const d = loader.load('/city/d.bin');
    expect(second.sent.at(-1)?.url).toBe('/city/d.bin');

    loader.dispose();
    expect(first.terminated && second.terminated).toBe(true);
    await expect(a).rejects.toThrow('loader disposed');
    await expect(c).rejects.toThrow('loader disposed');
    await expect(d).rejects.toThrow('loader disposed');
  });
});

describe('TileLoader prefetch', () => {
  it('keeps a tile that was fetched ahead until it is asked for, once', async () => {
    const worker = new FakeWorker();
    const loader = new TileLoader(worker);
    const geometry = buildTileGeometry(decodeTile(file('osm/x0z0.bin')));
    const ahead = loader.prefetch('/city/a.bin');
    void loader.prefetch('/city/a.bin');
    expect(worker.sent).toHaveLength(1);
    worker.reply({ id: worker.sent[0]?.id ?? -1, ok: true, geometry });
    await ahead;
    expect(loader.waiting).toBe(1);
    await expect(loader.load('/city/a.bin')).resolves.toBe(geometry);
    expect(loader.waiting).toBe(0);
    expect(worker.sent).toHaveLength(1);
    // Abgeholt ist abgeholt: Die nächste Anfrage geht wieder an den Worker
    const again = loader.load('/city/a.bin');
    expect(worker.sent).toHaveLength(2);
    loader.dispose();
    await expect(again).rejects.toThrow('loader disposed');
  });

  it('forgets a failed fetch, a tile with turned roofs and whatever nobody wanted', async () => {
    const worker = new FakeWorker();
    const loader = new TileLoader(worker);
    const failed = loader.prefetch('/city/a.bin');
    worker.reply({ id: worker.sent[0]?.id ?? -1, ok: false, error: 'HTTP 500' });
    await failed;
    expect(loader.waiting).toBe(0);

    void loader.prefetch('/city/b.bin');
    const turned = loader.load('/city/b.bin', [3]);
    expect(loader.waiting).toBe(0);
    expect(worker.sent.at(-1)).toMatchObject({ url: '/city/b.bin', turned: [3] });

    void loader.prefetch('/city/c.bin');
    expect(loader.waiting).toBe(1);
    loader.dropPrefetched();
    expect(loader.waiting).toBe(0);
    loader.dispose();
    await expect(turned).rejects.toThrow('loader disposed');
  });

  it('sends the ground files to every worker', () => {
    const first = new FakeWorker();
    const second = new FakeWorker();
    const loader = new TileLoader([first, second]);
    const raster = new ArrayBuffer(4);
    loader.setGroundFiles(raster, null, null);
    expect(first.sent[0]).toEqual({ type: 'groundFiles', raster, trains: null, water: null });
    expect(second.sent[0]).toEqual({ type: 'groundFiles', raster, trains: null, water: null });
  });
});

describe('workerCount', () => {
  it('uses two workers where there is room, one on phones and small devices', () => {
    expect(workerCount({ deviceMemory: 8, hardwareConcurrency: 8, phone: false })).toBe(2);
    // Safari und Firefox nennen den Speicher nicht
    expect(workerCount({ hardwareConcurrency: 8, phone: false })).toBe(2);
    expect(workerCount({ deviceMemory: 8, hardwareConcurrency: 8, phone: true })).toBe(1);
    expect(workerCount({ deviceMemory: 4, hardwareConcurrency: 8, phone: false })).toBe(1);
    expect(workerCount({ deviceMemory: 8, hardwareConcurrency: 2, phone: false })).toBe(1);
    expect(workerCount({ phone: false })).toBe(1);
  });
});

describe('serve', () => {
  it('looks fetch up when a tile is asked for, so the worker of the dev server can replace it after the import', async () => {
    const sent: TileResponse[] = [];
    const receive = serve({ postMessage: (message) => sent.push(message) });
    // Wie der Blob-Worker der Entwicklung: fetch erst nach dem Laden des Moduls ersetzen
    const replaced = vi.fn(() => Promise.resolve(new Response('', { status: 404 })));
    vi.stubGlobal('fetch', replaced);
    try {
      await receive({ id: 1, url: '/city/osm/x0z0.bin', turned: [] } as TileRequest);
    } finally {
      vi.unstubAllGlobals();
    }
    expect(replaced).toHaveBeenCalledWith('/city/osm/x0z0.bin', undefined);
    expect(sent[0]?.ok).toBe(false);
  });

  it('shapes the ground from the files itself, like the main thread, and stays flat with a broken raster', async () => {
    const sent: TileResponse[] = [];
    const tile = file('osm/x0z0.bin');
    const fetcher = vi.fn(() => Promise.resolve(new Response(tile.slice(0)))) as unknown as typeof fetch;
    const receive = serve({ postMessage: (message) => sent.push(message) }, fetcher);
    const terrain = JSON.parse(readFileSync(join(CITY, 'manifest.json'), 'utf8')) as { terrain: { path: string }; water: string };
    await receive({ type: 'groundFiles', raster: file(terrain.terrain.path), trains: file('osm/trains.bin'), water: file(terrain.water) });
    await receive({ id: 1, url: '/city/osm/x0z0.bin' });
    const shaped = sent[0];
    expect(shaped?.ok && shaped.geometry.terrain).toBeTruthy();

    await receive({ type: 'groundFiles', raster: new ArrayBuffer(3), trains: null, water: null });
    await receive({ id: 2, url: '/city/osm/x0z0.bin' });
    const flat = sent[1];
    expect(flat?.ok && (flat.geometry.terrain ?? null)).toBeNull();

    await receive({ type: 'ground', ground: null });
    await receive({ id: 3, url: '/city/osm/x0z0.bin' });
    expect(sent[2]?.ok).toBe(true);
  });
});
