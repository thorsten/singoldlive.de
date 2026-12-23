/// <reference lib="webworker" />
// Einstieg des Web Workers; die Logik steht in tileWorker.ts. Ohne eigene Logik, deshalb ohne Unit-Test (docs/DECISIONS.md).
import { serve, type WorkerMessage } from './tileWorker';

const receive = serve({ postMessage: (message, transfer) => self.postMessage(message, transfer) });
self.onmessage = (event: MessageEvent<WorkerMessage>) => {
  void receive(event.data);
};
