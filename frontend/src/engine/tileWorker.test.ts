import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { decodeTile } from './decode';
import { buildTileGeometry } from './geometry/tileGeometry';
import { TileLoader, type WorkerLike } from './tileLoader';
import { handle, transferables, type TileRequest, type TileResponse } from './tileWorker';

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
    expect(buffers).toContain(osm.trees.buffer);
    expect(buffers).toContain(osm.ground?.snow.buffer);
    expect(buffers.every((buffer) => buffer.byteLength > 0)).toBe(true);
    // Ohne Gebäude keine Wände und keine Fenster, also auch keine Felder dafür
    expect(osm.walls === null || buffers.includes(osm.walls.position.buffer as ArrayBuffer)).toBe(true);
    const lod2 = buildTileGeometry(decodeTile(file('lod2/x-1z-1.bin')));
    expect(transferables(lod2)).toContain(lod2.litWindows?.color.buffer);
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

  it('rejects open requests on dispose', async () => {
    const worker = new FakeWorker();
    const loader = new TileLoader(worker);
    const open = loader.load('/city/osm/x0z0.bin');
    loader.dispose();

    await expect(open).rejects.toThrow('loader disposed');
    expect(worker.terminated).toBe(true);
  });
});
