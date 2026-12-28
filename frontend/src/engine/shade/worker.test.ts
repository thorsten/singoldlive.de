import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSunWorker, SunClient, turnedRoofs, type SunWorkerLike } from './client';
import { NIGHT, SHADE, SUN, type Spot } from './day';
import { totals } from './summary';
import { groundFromFiles } from '../groundModel';
import { heightAt } from '../terrain';
import { serveSun, type SunRequest, type SunResponse } from './worker';

const CITY = join(__dirname, '..', '..', '..', '..', 'public', 'city');

/** fetch aus public/city; missing: Pfade, die 404 liefern */
function cityFetch(missing: readonly string[] = []) {
  return vi.fn((input: RequestInfo | URL) => {
    const path = String(input).replace(/^\/city\//, '');
    if (missing.some((part) => path.includes(part))) {
      return Promise.resolve(new Response('', { status: 404 }));
    }
    const bytes = readFileSync(join(CITY, path));
    return Promise.resolve(new Response(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)));
  });
}

function served(fetcher: ReturnType<typeof cityFetch>) {
  const posted: { message: SunResponse; transfer: Transferable[] }[] = [];
  const receive = serveSun({ postMessage: (message, transfer) => posted.push({ message, transfer }) }, fetcher as unknown as typeof fetch);
  const ask = async (request: SunRequest) => {
    await receive(request);
    return posted[posted.length - 1]?.message as SunResponse;
  };
  return { ask, posted };
}

function file(path: string): ArrayBuffer {
  const bytes = readFileSync(join(CITY, path));
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

const GROUND = groundFromFiles(file('terrain/lod2-terrain.dat'), file('osm/trains.bin'), file('osm/water.bin'));
/** Stelle am Boden, auf der Höhe des Geländes dort */
const onGround = (x: number, z: number): Spot => ({ x, y: heightAt(GROUND, x, z), z, normal: { x: 0, y: 1, z: 0 }, kind: 'ground' });
// Mitten in der Stadt
const SPOT = onGround(60, 30);
const DECEMBER = { year: 2026, month: 12, day: 21 };

describe('sun worker', () => {
  it('loads manifest, ground and the tiles towards the sun, then computes the day', async () => {
    const fetcher = cityFetch();
    const { ask, posted } = served(fetcher);
    const response = await ask({ id: 3, spot: SPOT, date: DECEMBER });
    if (!response.ok) {
      throw new Error(response.error);
    }
    expect(response.id).toBe(3);
    expect(response.slots).toHaveLength(288);
    expect(response.tiles).toBeGreaterThan(3);
    expect(posted[0]?.transfer).toEqual([response.slots.buffer]);
    const urls = fetcher.mock.calls.map(([url]) => String(url));
    expect(urls).toContain('/city/manifest.json');
    expect(urls).toContain('/city/terrain/lod2-terrain.dat');
    expect(urls).toContain('/city/lod2/x0z0.bin');
    expect(urls).toContain('/city/trees/x0z0.bin');
    // Die Häuser der Stadt nehmen dem Boden Sonne: weniger als der freie Tag von 8 h 08 min
    const day = totals(response);
    expect(day.sun).toBeGreaterThan(0);
    expect(day.sun).toBeLessThan(8 * 60);
    expect(day.sun + day.trees + day.shade).toBeGreaterThanOrEqual(8 * 60);
    expect(response.slots[0]).toBe(NIGHT);
  });

  it('keeps what it has loaded for the next request', async () => {
    const fetcher = cityFetch();
    const { ask } = served(fetcher);
    await ask({ id: 1, spot: SPOT, date: DECEMBER });
    const first = fetcher.mock.calls.length;
    await ask({ id: 2, spot: { ...SPOT, x: 25 }, date: DECEMBER });
    expect(fetcher.mock.calls.length).toBe(first);
    // Im Juni steht die Sonne auch im Norden: weitere Kacheln, aber kein zweites Manifest
    await ask({ id: 3, spot: SPOT, date: { year: 2027, month: 6, day: 21 } });
    expect(fetcher.mock.calls.length).toBeGreaterThan(first);
    expect(fetcher.mock.calls.filter(([url]) => String(url).endsWith('manifest.json'))).toHaveLength(1);
  });

  it('computes on the flat town when the terrain is off or broken', async () => {
    const flat = await served(cityFetch()).ask({ id: 1, spot: SPOT, date: DECEMBER, terrain: false });
    const broken = await served(cityFetch(['lod2-terrain.dat'])).ask({ id: 1, spot: SPOT, date: DECEMBER });
    expect(flat.ok && broken.ok && [...flat.slots]).toEqual(broken.ok ? [...broken.slots] : null);
    const noWater = await served(cityFetch(['water.bin'])).ask({ id: 1, spot: SPOT, date: DECEMBER });
    expect(noWater.ok).toBe(true);
  });

  it('gives no result rather than one without the houses of a tile', async () => {
    const fetcher = cityFetch(['lod2/x0z0.bin']);
    const { ask } = served(fetcher);
    expect(await ask({ id: 5, spot: SPOT, date: DECEMBER })).toEqual({ id: 5, ok: false, error: '/city/lod2/x0z0.bin: HTTP 404' });
    // Beim nächsten Mal wird die Kachel neu geholt
    const before = fetcher.mock.calls.filter(([url]) => String(url).endsWith('lod2/x0z0.bin')).length;
    await ask({ id: 6, spot: SPOT, date: DECEMBER });
    expect(fetcher.mock.calls.filter(([url]) => String(url).endsWith('lod2/x0z0.bin')).length).toBe(before + 1);
  });

  it('reports a missing manifest and tries again', async () => {
    let fail = true;
    const real = cityFetch();
    const fetcher = vi.fn((input: RequestInfo | URL) => (fail && String(input).endsWith('manifest.json') ? Promise.resolve(new Response('', { status: 503 })) : real(input)));
    const { ask } = served(fetcher as unknown as ReturnType<typeof cityFetch>);
    expect(await ask({ id: 1, spot: SPOT, date: DECEMBER })).toEqual({ id: 1, ok: false, error: 'manifest: HTTP 503' });
    fail = false;
    expect((await ask({ id: 2, spot: SPOT, date: DECEMBER })).ok).toBe(true);
    const odd = serveSun({ postMessage: (message) => expect(message).toEqual({ id: 9, ok: false, error: 'offline' }) }, (() => Promise.reject('offline')) as unknown as typeof fetch);
    await odd({ id: 9, spot: SPOT, date: DECEMBER });
  });

  it('starts over with another base and turns the roof of an OSM house as the picture does', async () => {
    const fetcher = cityFetch();
    const { ask } = served(fetcher);
    await ask({ id: 1, spot: SPOT, date: DECEMBER });
    const first = fetcher.mock.calls.length;
    await ask({ id: 2, base: '/city/', spot: SPOT, date: DECEMBER });
    expect(fetcher.mock.calls.length).toBeGreaterThan(first);
    const again = fetcher.mock.calls.length;
    const turned = await ask({ id: 3, base: '/city/', spot: SPOT, date: DECEMBER, turned: { '0,0': [0] } });
    expect(turned.ok).toBe(true);
    // Nur die eine Kachel wird neu aufbereitet
    expect(fetcher.mock.calls.length - again).toBeLessThanOrEqual(3);
  });

  it('flags a spot at the edge of town', async () => {
    const { ask } = served(cityFetch());
    const inside = await ask({ id: 1, spot: SPOT, date: DECEMBER });
    // Auf freiem Feld ganz im Osten
    const edge = await ask({ id: 2, spot: onGround(1150, 1900), date: DECEMBER });
    expect(inside.ok && inside.edge).toBe(false);
    expect(edge.ok && edge.edge).toBe(true);
  });
});

describe('sun client', () => {
  function fake() {
    const sent: SunRequest[] = [];
    const worker: SunWorkerLike & { terminated: boolean } = { postMessage: (message) => sent.push(message), onmessage: null, terminate: () => (worker.terminated = true), terminated: false };
    const create = vi.fn(() => worker);
    return { worker, sent, create, client: new SunClient(create) };
  }
  const reply = (worker: SunWorkerLike, data: SunResponse) => worker.onmessage?.({ data } as MessageEvent<SunResponse>);

  it('creates the worker with the first request and resolves each request with its answer', async () => {
    const { worker, sent, create, client } = fake();
    expect(create).not.toHaveBeenCalled();
    const first = client.day(SPOT, DECEMBER, { terrain: false });
    const second = client.day(SPOT, DECEMBER);
    expect(create).toHaveBeenCalledTimes(1);
    expect(sent).toEqual([
      { id: 1, spot: SPOT, date: DECEMBER, terrain: false },
      { id: 2, spot: SPOT, date: DECEMBER },
    ]);
    const slots = new Uint8Array([SUN, SHADE]);
    reply(worker, { id: 2, ok: true, start: 5, slots, edge: true, tiles: 4, loadMs: 1, computeMs: 2 });
    reply(worker, { id: 1, ok: false, error: 'nope' });
    reply(worker, { id: 77, ok: false, error: 'unknown' });
    expect(await second).toEqual({ start: 5, slots, edge: true, tiles: 4, loadMs: 1, computeMs: 2 });
    await expect(first).rejects.toThrow('nope');
  });

  it('ends the worker and open requests on dispose and starts a new one afterwards', async () => {
    const { worker, create, client } = fake();
    const open = client.day(SPOT, DECEMBER);
    client.dispose();
    await expect(open).rejects.toThrow('sun client disposed');
    expect(worker.terminated).toBe(true);
    void client.day(SPOT, DECEMBER).catch(() => undefined);
    expect(create).toHaveBeenCalledTimes(2);
    client.dispose();
  });
});

describe('sun worker in the browser', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  class FakeWorker {
    constructor(readonly url: URL | string) {}
  }

  it('starts the worker from its own module', () => {
    vi.stubGlobal('Worker', FakeWorker);
    const worker = createSunWorker() as unknown as FakeWorker;
    expect(String(worker.url)).toContain('sunWorker.entry');
  });

  it('loads the module from the dev server when a worker of another origin is forbidden', () => {
    const sources: string[] = [];
    vi.stubGlobal('window', { location: { origin: 'http://localhost:8080' } });
    vi.stubGlobal(
      'Worker',
      class extends FakeWorker {
        constructor(url: URL | string) {
          super(url);
          if (!String(url).startsWith('blob:')) {
            throw new DOMException('cross origin', 'SecurityError');
          }
          sources.push(String(url));
        }
      },
    );
    const createObjectURL = vi.fn(() => 'blob:local');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL }));
    expect(createSunWorker()).toBeInstanceOf(FakeWorker);
    expect(sources).toEqual(['blob:local']);
  });

  it('lists the turned roofs of the remembered house per tile', () => {
    const home = {
      buildings: [
        { set: 'osm' as const, i: 0, j: -1, index: 9 },
        { set: 'lod2' as const, i: 0, j: -1, index: 4 },
        { set: 'osm' as const, i: 0, j: -1, index: 2 },
        { set: 'osm' as const, i: 1, j: 0, index: 5 },
      ],
    };
    expect(turnedRoofs(home, true)).toEqual({ '0,-1': [2, 9], '1,0': [5] });
    expect(turnedRoofs(home, false)).toEqual({});
    expect(turnedRoofs(null, true)).toEqual({});
  });
});
