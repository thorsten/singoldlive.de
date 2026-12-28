/**
 * Hauptthread-Seite von „Wann habe ich Sonne?“: schickt Stelle und Tag an den Worker (worker.ts) und gibt je Anfrage
 * ein Promise zurück. Der Worker entsteht mit der ersten Anfrage und endet mit dispose().
 */
import type { CivilDate } from '../../hours/berlinTime';
import type { Spot, SunDay } from './day';
import type { SunRequest, SunResponse } from './worker';

/** Was der Client vom Worker braucht; im Test ein einfacher Ersatz */
export interface SunWorkerLike {
  postMessage(message: SunRequest): void;
  onmessage: ((event: MessageEvent<SunResponse>) => void) | null;
  terminate(): void;
}

export interface SunResult extends SunDay {
  edge: boolean;
  tiles: number;
  loadMs: number;
  computeMs: number;
}

export type SunOptions = Pick<SunRequest, 'base' | 'terrain' | 'turned'>;

export class SunClient {
  private worker: SunWorkerLike | null = null;
  private next = 1;
  private readonly pending = new Map<number, { resolve: (result: SunResult) => void; reject: (error: Error) => void }>();

  constructor(private readonly create: () => SunWorkerLike) {}

  day(spot: Spot, date: CivilDate, options: SunOptions = {}): Promise<SunResult> {
    if (this.worker === null) {
      this.worker = this.create();
      this.worker.onmessage = (event) => {
        const waiting = this.pending.get(event.data.id);
        this.pending.delete(event.data.id);
        if (waiting === undefined) {
          return;
        }
        if (event.data.ok) {
          const { start, slots, edge, tiles, loadMs, computeMs } = event.data;
          waiting.resolve({ start, slots, edge, tiles, loadMs, computeMs });
        } else {
          waiting.reject(new Error(event.data.error));
        }
      };
    }
    const id = this.next++;
    const worker = this.worker;
    return new Promise<SunResult>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      worker.postMessage({ id, spot, date, ...options });
    });
  }

  dispose(): void {
    this.worker?.terminate();
    this.worker = null;
    for (const waiting of this.pending.values()) {
      waiting.reject(new Error('sun client disposed'));
    }
    this.pending.clear();
  }
}

/**
 * Worker der Schattenrechnung. In der Entwicklung liegt die Seite auf einem anderen Port als der Vite-Dev-Server; dann
 * lädt wie bei den Kacheln (cityStart.ts, createTileWorker) ein Worker eigener Herkunft das Modul vom Dev-Server.
 */
export function createSunWorker(): Worker {
  try {
    return new Worker(new URL('./sunWorker.entry.ts', import.meta.url), { type: 'module' });
  } catch (error) {
    if (!import.meta.env.DEV) {
      throw error;
    }
    const module = new URL(['.', 'sunWorker.entry.ts'].join('/'), import.meta.url);
    const fetchFromPage = `const f = self.fetch.bind(self); self.fetch = (input, init) => f(typeof input === 'string' ? new URL(input, ${JSON.stringify(window.location.origin)}) : input, init);`;
    const source = new Blob([`import ${JSON.stringify(module.href)};\n${fetchFromPage}`], { type: 'text/javascript' });
    return new Worker(URL.createObjectURL(source), { type: 'module' });
  }
}

/** Häuser aus OpenStreetMap mit gedrehtem First je Kachel „i,j“ (Einstellung von „Mein Haus“), wie die Stadt sie zeichnet */
export function turnedRoofs(home: { buildings: readonly { set: 'lod2' | 'osm'; i: number; j: number; index: number }[] } | null, roofTurned: boolean): Record<string, number[]> {
  const turned: Record<string, number[]> = {};
  for (const ref of home !== null && roofTurned ? home.buildings : []) {
    if (ref.set === 'osm') {
      (turned[`${ref.i},${ref.j}`] ??= []).push(ref.index);
    }
  }
  for (const list of Object.values(turned)) {
    list.sort((a, b) => a - b);
  }
  return turned;
}
