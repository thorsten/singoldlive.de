import type { TileGeometry } from './geometry/tileGeometry';
import type { Terrain } from './terrain';
import type { TileResponse, WorkerMessage } from './tileWorker';

/** Was der Loader vom Worker braucht; im Test ein einfacher Ersatz */
export interface WorkerLike {
  postMessage(message: WorkerMessage): void;
  onmessage: ((event: MessageEvent<TileResponse>) => void) | null;
  terminate(): void;
}

/**
 * Wie viele Worker die Kacheln bauen: zwei, wo das Rechnen bremst (am Desktop kosten die 17 Kacheln des Startblicks
 * einen Worker rund 0,45 s), einer auf Telefonen und auf Geräten mit wenig Speicher oder wenigen Kernen. Jeder Worker
 * hält das Gelände und seinen eigenen Code im Speicher. deviceMemory nennen nur Chromium-Browser (Gigabyte, höchstens 8).
 */
export function workerCount(device: { deviceMemory?: number | undefined; hardwareConcurrency?: number | undefined; phone: boolean }): 1 | 2 {
  if (device.phone || (device.deviceMemory !== undefined && device.deviceMemory <= 4) || (device.hardwareConcurrency ?? 1) < 4) {
    return 1;
  }
  return 2;
}

/**
 * Schickt Kachel-Anfragen an die Worker und gibt je Anfrage ein Promise zurück. Eine URL wird (je Satz gedrehter
 * Dächer) nur einmal gleichzeitig angefragt. Bei mehreren Workern geht die Anfrage an den mit den wenigsten offenen.
 */
export class TileLoader {
  private next = 1;
  private readonly pending = new Map<number, { resolve: (geometry: TileGeometry) => void; reject: (error: Error) => void; worker: WorkerLike }>();
  private readonly running = new Map<string, Promise<TileGeometry>>();
  private readonly workers: readonly WorkerLike[];

  constructor(workers: WorkerLike | readonly WorkerLike[]) {
    this.workers = 'postMessage' in workers ? [workers] : workers;
    for (const worker of this.workers) {
      worker.onmessage = (event) => {
        const waiting = this.pending.get(event.data.id);
        if (waiting === undefined) {
          return;
        }
        this.pending.delete(event.data.id);
        if (event.data.ok) {
          waiting.resolve(event.data.geometry);
        } else {
          waiting.reject(new Error(event.data.error));
        }
      };
    }
  }

  /** Der Worker mit den wenigsten offenen Anfragen; bei Gleichstand der erste */
  private idlest(): WorkerLike {
    const open = new Map<WorkerLike, number>();
    for (const waiting of this.pending.values()) {
      open.set(waiting.worker, (open.get(waiting.worker) ?? 0) + 1);
    }
    return this.workers.reduce((best, worker) => ((open.get(worker) ?? 0) < (open.get(best) ?? 0) ? worker : best));
  }

  load(url: string, turned: readonly number[] = []): Promise<TileGeometry> {
    const key = `${url}#${turned.join(',')}`;
    const running = this.running.get(key);
    if (running !== undefined) {
      return running;
    }
    const id = this.next++;
    const worker = this.idlest();
    const promise = new Promise<TileGeometry>((resolve, reject) => {
      this.pending.set(id, { resolve, reject, worker });
    }).finally(() => this.running.delete(key));
    this.running.set(key, promise);
    worker.postMessage({
      id,
      url,
      ...(turned.length === 0 ? {} : { turned: [...turned] }),
    });
    return promise;
  }

  /** Gelände für alle folgenden Kacheln (null: flach); vor der ersten Kachel schicken */
  setGround(ground: Terrain | null): void {
    for (const worker of this.workers) {
      worker.postMessage({ type: 'ground', ground });
    }
  }

  dispose(): void {
    for (const worker of this.workers) {
      worker.terminate();
    }
    for (const waiting of this.pending.values()) {
      waiting.reject(new Error('loader disposed'));
    }
    this.pending.clear();
    this.running.clear();
  }
}
