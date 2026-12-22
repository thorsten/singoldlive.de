import { decodeTile } from '../engine/decode';
import type { Address } from './addressIndex';

export const HOME_KEY = 'singoldlive-home';

/** Gemerktes Haus aus dem localStorage; verlässt das Gerät nie (docs/PLAN.md Abschnitt 1 und 4) */
export function loadHome(): Address | null {
  try {
    const raw = window.localStorage.getItem(HOME_KEY);
    if (raw === null) {
      return null;
    }
    const value = JSON.parse(raw) as Partial<Address>;
    if (typeof value.street !== 'string' || typeof value.number !== 'string' || !Array.isArray(value.buildings)) {
      return null;
    }
    return value as Address;
  } catch {
    return null;
  }
}

/** Ereignis am window, wenn sich das gemerkte Haus ändert (die Stadt setzt ihr Schild „Mein Haus“ neu) */
export const HOME_EVENT = 'singoldlive-home';

export function saveHome(address: Address | null): void {
  try {
    if (address === null) {
      window.localStorage.removeItem(HOME_KEY);
    } else {
      window.localStorage.setItem(HOME_KEY, JSON.stringify(address));
    }
  } catch {
    // Privater Modus ohne Speicher: dann eben nicht gemerkt
  }
  window.dispatchEvent(new CustomEvent(HOME_EVENT));
}

/** Höhe des höchsten Gebäudes einer Adresse in Metern, aus den Kacheln; null, wenn keine Kachel lädt */
export async function buildingHeight(address: Address, base = '/city', fetcher: typeof fetch = fetch): Promise<number | null> {
  let best: number | null = null;
  for (const ref of address.buildings) {
    try {
      const response = await fetcher(`${base}/${ref.set}/x${ref.i}z${ref.j}.bin`);
      if (!response.ok) {
        continue;
      }
      const tile = decodeTile(await response.arrayBuffer());
      const building = ref.set === 'lod2' ? tile.lod2[ref.index] : tile.osm[ref.index];
      if (building !== undefined && (best === null || building.height > best * 10)) {
        best = building.height / 10;
      }
    } catch {
      // Kachel fehlt oder ist kaputt: Höhe bleibt offen
    }
  }
  return best;
}
