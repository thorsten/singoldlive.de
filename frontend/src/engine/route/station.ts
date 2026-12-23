/**
 * „Zum Bahnhof“: wann man losgehen muss, um den nächsten Zug zu erreichen, rein und ohne Netz. Ziel ist der Bahnsteig:
 * Gleis 3 Richtung Augsburg (Gleis östlich, track 'east'), Gleis 1 Richtung Süden ('west'), wie in docs/PLAN.md 5.2.
 *
 * Gerechnet wird mit der planmäßigen Zeit: Verspätungen können schrumpfen, sie stehen nur daneben. Ausgefallene Züge
 * zählen nicht. Bei veralteten Zugdaten gibt es keine Empfehlung, nur Weg und Dauer.
 */
import { clock } from '../../lib/format';
import type { TrainDeparture } from '../trains';
import { ROUTE_CONFIG } from './config';

export type Direction = 'east' | 'west';

/** Gleis und Richtung je Bahnsteigseite */
export const PLATFORMS: Record<Direction, { platform: number; label: string }> = {
  east: { platform: 3, label: 'Richtung Augsburg' },
  west: { platform: 1, label: 'Richtung Süden' },
};

export interface Catch {
  departure: TrainDeparture;
  /** Losgehen spätestens um (auf die Minute abgerundet) */
  leaveAt: Date;
}

/**
 * Nächster Zug auf einem Gleis, der mit Puffer noch zu schaffen ist; null, wenn in der Liste keiner mehr geht (zum
 * Beispiel nach dem letzten Zug des Tages).
 */
export function catchableTrain(
  departures: readonly TrainDeparture[],
  track: Direction,
  now: Date,
  walkSeconds: number,
  bufferSeconds: number = ROUTE_CONFIG.stationBuffer,
): Catch | null {
  const candidates = departures
    .filter((d) => d.track === track && !d.canceled)
    .map((d) => ({ departure: d, at: new Date(d.planned) }))
    .filter((c) => !Number.isNaN(c.at.getTime()))
    .sort((a, b) => a.at.getTime() - b.at.getTime());
  for (const { departure, at } of candidates) {
    const leave = new Date(Math.floor((at.getTime() - (walkSeconds + bufferSeconds) * 1000) / 60_000) * 60_000);
    if (leave.getTime() >= Math.floor(now.getTime() / 60_000) * 60_000) {
      return { departure, leaveAt: leave };
    }
  }
  return null;
}

/** „Geh um 11:31 Uhr los für den Zug um 11:48 Uhr nach Augsburg Hbf.“ und die Verspätung daneben */
export function catchText(found: Catch): { text: string; delay: string | null } {
  const { departure, leaveAt } = found;
  const text = `Geh um ${clock(leaveAt.toISOString())} Uhr los für den Zug um ${clock(departure.planned)} Uhr nach ${departure.destination}.`;
  const delay = departure.delayMin > 0 ? `Zurzeit ${departure.delayMin} min später gemeldet; Verspätungen können schrumpfen.` : null;
  return { text, delay };
}

/** „etwa 14 Minuten“ */
export function durationText(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) {
    return minutes === 1 ? 'etwa 1 Minute' : `etwa ${minutes} Minuten`;
  }
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return `etwa ${hours} Stunde${hours > 1 ? 'n' : ''}${rest > 0 ? ` ${rest} Minute${rest > 1 ? 'n' : ''}` : ''}`;
}

const KM = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** „850 m“, „2,1 km“ */
export function lengthText(metres: number): string {
  if (metres < 1000) {
    return `${Math.max(10, Math.round(metres / 10) * 10)} m`;
  }
  return `${KM.format(metres / 1000)} km`;
}
