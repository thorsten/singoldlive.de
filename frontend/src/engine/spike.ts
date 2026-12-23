/**
 * Versuch „Gelände“ (docs/spikes/terrain.md): Schalter der Engine für die ganze Stadt und der Ausschnitt der ersten
 * acht Kacheln für die Bildpaare. Rein, ohne WebGL.
 * Der Schalter kommt nur in Entwicklung und Tests aus der Adresse (?gelaende=1); in der ausgelieferten Seite gibt es
 * ihn nicht.
 */
import type { View } from './camera';
import type { ManifestTile } from './tilePlan';

export interface SpikeOptions {
  /** true: Boden, Wege und Gebäude auf dem Gelände. false: dieselbe Stadt flach, zum Vergleich */
  terrain: boolean;
  /** true: nur die acht Kacheln um die Geländestufe, alle auf einmal geladen (Bildpaare und Messwerte) */
  cutout: boolean;
  /** Blick beim Start statt der Startansicht */
  view?: View;
}

/** Die acht Kacheln des Ausschnitts: i −3 bis 0, j −1 bis 0. Darin liegt die Geländestufe zwischen Singold und Bahnhof */
export const SPIKE_TILES = { i0: -3, i1: 0, j0: -1, j1: 0 } as const;
/** Derselbe Ausschnitt in Metern */
export const SPIKE_BOUNDS = { x0: -1200, x1: 400, z0: -400, z1: 400 } as const;
/** Höhenraster unter public/city, gebaut von scripts/city/terrain.py */
export const TERRAIN_PATH = 'terrain/lod2-terrain.dat';

/** Tiefster Boden der Stadt liegt 11,6 m unter der Bezugshöhe; so tief liegt die Platte unter noch nicht geladenen Kacheln */
export const PLATE_BELOW = -13;

/** Übersicht des Ausschnitts von Süden */
export const SPIKE_VIEW: View = { x: -400, y: 0, z: 0, distance: 1900, azimuth: 0, elevation: 42 };

export function inSpike(tile: Pick<ManifestTile, 'i' | 'j'>): boolean {
  return tile.i >= SPIKE_TILES.i0 && tile.i <= SPIKE_TILES.i1 && tile.j >= SPIKE_TILES.j0 && tile.j <= SPIKE_TILES.j1;
}

/** „x,z,Abstand,Azimut,Höhe“ oder mit Zielhöhe „x,y,z,Abstand,Azimut,Höhe“; null, wenn es keine Zahlen sind */
export function parseView(text: string | null): View | null {
  const numbers = (text ?? '').split(',').map((part) => (part.trim() === '' ? Number.NaN : Number(part)));
  if (numbers.some((n) => !Number.isFinite(n)) || (numbers.length !== 5 && numbers.length !== 6)) {
    return null;
  }
  const [x, y, z, distance, azimuth, elevation] = numbers.length === 6 ? numbers : [numbers[0], 0, ...numbers.slice(1)];
  if ((distance ?? 0) <= 0) {
    return null;
  }
  return { x: x ?? 0, y: y ?? 0, z: z ?? 0, distance: distance ?? 0, azimuth: azimuth ?? 0, elevation: elevation ?? 0 };
}

/**
 * Schalter aus der Adresse: ?gelaende=1 die ganze Stadt mit Gelände, ?gelaende=0 dieselbe Stadt flach; dazu
 * ?ausschnitt=1 für nur die acht Kacheln um die Geländestufe und ?blick=… für den Blick. Ohne den Parameter oder
 * außerhalb von Entwicklung und Tests: null, alles bleibt wie bisher.
 */
export function spikeFromUrl(search: string, enabled: boolean): SpikeOptions | null {
  const params = new URLSearchParams(search);
  const value = params.get('gelaende');
  if (!enabled || (value !== '1' && value !== '0')) {
    return null;
  }
  const cutout = params.get('ausschnitt') === '1';
  // Ganze Stadt ohne ?blick: die Startansicht der Seite
  const view = parseView(params.get('blick')) ?? (cutout ? SPIKE_VIEW : null);
  return { terrain: value === '1', cutout, ...(view === null ? {} : { view }) };
}

/** Zeile für den Schirm: Bildrate und Last, aus den Angaben der Engine am Canvas */
export function spikeStatus(terrain: boolean, data: { fps?: string; triangles?: string; calls?: string; workerMs?: string; tiles?: string }): string {
  const show = (value: string | undefined) => (value === undefined ? '–' : Number(value).toLocaleString('de-DE'));
  return [
    terrain ? 'Gelände an' : 'Gelände aus',
    `${show(data.fps)} Bilder/s`,
    `${show(data.triangles)} Dreiecke`,
    `${show(data.calls)} Zeichenaufrufe`,
    `${show(data.tiles)} Kacheln`,
    `Worker ${show(data.workerMs)} ms`,
  ].join(' · ');
}
