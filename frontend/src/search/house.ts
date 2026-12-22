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

/** Eigene Einstellungen am gemerkten Haus (docs/PLAN.md 5.3), im selben Eintrag wie die Adresse */
export interface HomeSettings {
  /** Eigene Solarmodule als Bits: 1 Sonnenseite, 2 andere Seite */
  solar: 0 | 1 | 2 | 3;
  /** First des geschätzten Dachs um 90 Grad gedreht (nur Häuser ohne amtliches Modell) */
  roofTurned: boolean;
}

export const NO_SETTINGS: HomeSettings = { solar: 0, roofTurned: false };

/** Einstellungen des gemerkten Hauses; ohne Haus oder mit kaputtem Eintrag: keine */
export function loadHomeSettings(): HomeSettings {
  const home = loadHome() as (Address & { solar?: unknown; roofTurned?: unknown }) | null;
  const solar = home?.solar;
  return {
    solar: solar === 1 || solar === 2 || solar === 3 ? solar : 0,
    roofTurned: home?.roofTurned === true,
  };
}

/** Schreibt die Einstellungen zum gemerkten Haus; ohne gemerktes Haus geschieht nichts */
export function saveHomeSettings(settings: HomeSettings): void {
  const home = loadHome();
  if (home !== null) {
    saveHome({ ...home, ...settings });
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

/**
 * Höhe des höchsten Gebäudes einer Adresse in Metern, aus den Kacheln; null, wenn keine Kachel lädt. estimated: das
 * Gebäude steht nur in OpenStreetMap, seine Höhe ist geschätzt (wie beim Klick auf ein Haus, engine/pick.ts).
 */
export async function buildingHeight(
  address: Address,
  base = '/city',
  fetcher: typeof fetch = fetch,
): Promise<{ height: number; estimated: boolean } | null> {
  let best: { height: number; estimated: boolean } | null = null;
  for (const ref of address.buildings) {
    try {
      const response = await fetcher(`${base}/${ref.set}/x${ref.i}z${ref.j}.bin`);
      if (!response.ok) {
        continue;
      }
      const tile = decodeTile(await response.arrayBuffer());
      const building = ref.set === 'lod2' ? tile.lod2[ref.index] : tile.osm[ref.index];
      if (building !== undefined && (best === null || building.height > best.height * 10)) {
        best = { height: building.height / 10, estimated: ref.set === 'osm' };
      }
    } catch {
      // Kachel fehlt oder ist kaputt: Höhe bleibt offen
    }
  }
  return best;
}
