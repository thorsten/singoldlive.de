/// <reference lib="webworker" />
// Einstieg des Web Workers; die Logik steht in tileWorker.ts. Ohne eigene Logik, deshalb ohne Unit-Test (docs/DECISIONS.md).
import { handle, transferables, type TileRequest } from './tileWorker';

self.onmessage = (event: MessageEvent<TileRequest>) => {
  void handle(event.data).then((response) => {
    self.postMessage(response, response.ok ? transferables(response.geometry) : []);
  });
};
