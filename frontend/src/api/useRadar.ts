import { useEffect, useState } from 'react';
import type { RadarResponse } from '../engine/radar';
import type { LiveResponse } from './types';

/**
 * Lädt das Raster des Regenradars aus /api/radar, aber nur, wenn es gebraucht wird (docs/PLAN.md 3.7): wenn das Radar
 * laut /api/live Niederschlag meldet oder ankündigt, oder wenn jemand die Ansicht „Himmel“ öffnet. Neu geladen wird,
 * sobald /api/live einen neueren Stand des Radars nennt. Schlägt ein Abruf fehl, bleibt die letzte Antwort stehen.
 */
export function useRadar(rain: LiveResponse['rain'] | null, open: boolean): { data: RadarResponse | null; loading: boolean } {
  const [data, setData] = useState<RadarResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const wanted = open || (rain != null && !rain.stale && (rain.state === 'falling' || rain.state === 'coming'));
  const version = rain?.updatedAt ?? null;

  useEffect(() => {
    if (!wanted) {
      return undefined;
    }
    const controller = new AbortController();
    setLoading(true);
    fetch('/api/radar', { signal: controller.signal, headers: { Accept: 'application/json' } })
      .then((response) => {
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        return response.json() as Promise<RadarResponse>;
      })
      .then((body) => {
        setData(body);
        setLoading(false);
      })
      .catch((error: unknown) => {
        if (!(error instanceof DOMException && error.name === 'AbortError')) {
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, [wanted, version]);

  return { data, loading };
}
