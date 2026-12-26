import type { PlantsCollection } from '../engine/solar';

let cached: Promise<PlantsCollection | null> | null = null;

/**
 * Anlagen aus /api/plants, einmal je Besuch: Die Stadt lädt sie, sobald sie läuft (Module auf den Dächern), die Ansicht
 * „Dächer“, sobald jemand sie öffnet. Wer zuerst fragt, löst den Abruf aus; der Start der Seite wartet nicht darauf.
 * null: keine Antwort. Ein gescheiterter Abruf wird beim nächsten Mal wiederholt.
 */
export function loadPlants(fetcher: typeof fetch = fetch): Promise<PlantsCollection | null> {
  cached ??= fetcher('/api/plants', { headers: { Accept: 'application/json' } })
    .then((response) => (response.ok ? (response.json() as Promise<{ plants?: PlantsCollection | null }>) : null))
    .then((body) => {
      if (body === null) {
        cached = null;
      }
      return body?.plants ?? null;
    })
    .catch(() => {
      cached = null;
      return null;
    });
  return cached;
}

/** Nur für Tests */
export function resetPlants(): void {
  cached = null;
}
