import type { TileGeometry } from './geometry/tileGeometry';
import type { TileRequest, TileResponse } from './tileWorker';

/** Was der Loader vom Worker braucht; im Test ein einfacher Ersatz */
export interface WorkerLike {
  postMessage(message: TileRequest): void;
  onmessage: ((event: MessageEvent<TileResponse>) => void) | null;
  terminate(): void;
}

/**
 * Schickt Kachel-Anfragen an den Worker und gibt je Anfrage ein Promise zurück. Eine URL wird (je Satz gedrehter
 * Dächer) nur einmal gleichzeitig angefragt.
 */
export class TileLoader {
  private next = 1;
  private readonly pending = new Map<number, { resolve: (geometry: TileGeometry) => void; reject: (error: Error) => void }>();
  private readonly running = new Map<string, Promise<TileGeometry>>();

  constructor(private readonly worker: WorkerLike) {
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

  load(url: string, turned: readonly number[] = []): Promise<TileGeometry> {
    const key = `${url}#${turned.join(',')}`;
    const running = this.running.get(key);
    if (running !== undefined) {
      return running;
    }
    const id = this.next++;
    const promise = new Promise<TileGeometry>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
    }).finally(() => this.running.delete(key));
    this.running.set(key, promise);
    this.worker.postMessage(turned.length === 0 ? { id, url } : { id, url, turned: [...turned] });
    return promise;
  }

  dispose(): void {
    this.worker.terminate();
    for (const waiting of this.pending.values()) {
      waiting.reject(new Error('loader disposed'));
    }
    this.pending.clear();
    this.running.clear();
  }
}
