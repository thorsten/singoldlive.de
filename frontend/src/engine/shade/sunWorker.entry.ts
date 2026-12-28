/// <reference lib="webworker" />
// Einstieg des Web Workers für „Wann habe ich Sonne?“; die Logik steht in worker.ts. Ohne eigene Logik, deshalb ohne Unit-Test (docs/DECISIONS.md).
import { serveSun, type SunRequest } from './worker';

const receive = serveSun({ postMessage: (message, transfer) => self.postMessage(message, transfer) });
self.onmessage = (event: MessageEvent<SunRequest>) => {
  void receive(event.data);
};
