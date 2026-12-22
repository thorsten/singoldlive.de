import { useEffect, useState } from 'react';

export type ApiState<T> = { status: 'loading' } | { status: 'error' } | { status: 'ok'; data: T };

/**
 * Lädt eine API-Antwort und, mit intervalMs, immer wieder neu. Im unsichtbaren Tab pausiert der Abruf und holt beim
 * Zurückkehren sofort nach (docs/PLAN.md Abschnitt 4). Eine schon vorhandene Antwort (z. B. aus dem ersten HTML)
 * erspart den ersten Abruf. Schlägt ein späterer Abruf fehl, bleibt die letzte Antwort stehen.
 */
export function useApi<T>(path: string, intervalMs: number | null = null, initial: T | null = null): ApiState<T> {
  const [state, setState] = useState<ApiState<T>>(initial === null ? { status: 'loading' } : { status: 'ok', data: initial });

  useEffect(() => {
    let controller: AbortController | null = null;
    const load = () => {
      controller?.abort();
      controller = new AbortController();
      fetch(path, { signal: controller.signal, headers: { Accept: 'application/json' } })
        .then((response) => {
          if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
          }
          return response.json() as Promise<T>;
        })
        .then((data) => setState({ status: 'ok', data }))
        .catch((error: unknown) => {
          if (error instanceof DOMException && error.name === 'AbortError') {
            return;
          }
          setState((previous) => (previous.status === 'ok' ? previous : { status: 'error' }));
        });
    };

    if (initial === null) {
      load();
    }
    if (intervalMs === null) {
      return () => controller?.abort();
    }
    const timer = window.setInterval(() => {
      if (!document.hidden) {
        load();
      }
    }, intervalMs);
    const onVisible = () => {
      if (!document.hidden) {
        load();
      }
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      controller?.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
    // initial zählt nur beim ersten Rendern, deshalb nicht in den Abhängigkeiten
  }, [path, intervalMs]);

  return state;
}
