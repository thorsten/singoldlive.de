/**
 * Was die Routenplanung zeigt, aus Start, Ziel und Art rein gerechnet: Weg, Länge, Dauer und bei „Zum Bahnhof“ die Zeit
 * zum Losgehen. Ziel am Bahnhof ist der Bahnsteig, nicht das Gebäude (Gleis 3 Richtung Augsburg, Gleis 1 Richtung Süden).
 */
import type { TrainDeparture } from '../trains';
import type { Mode } from './config';
import type { PathGraph } from './graph';
import { planRoute, type Route } from './router';
import { catchableTrain, catchText, PLATFORMS, type Direction } from './station';

export interface Endpoint {
  label: string;
  /** Meter der Stadt */
  x: number;
  z: number;
}

export interface TripRequest {
  from: Endpoint | null;
  to: Endpoint | null;
  /** Zum Bahnhof: Ziel ist der Bahnsteig der Richtung */
  station: boolean;
  direction: Direction;
}

export type TripView =
  | { status: 'incomplete' }
  | { status: 'same' }
  | { status: 'none'; text: string }
  | { status: 'ok'; route: Route; start: string; target: string; train: { text: string; delay: string | null } | null };

export const OUTSIDE = 'Ein Punkt liegt außerhalb des Wegenetzes. Die Karte endet am Stadtrand, Wege nach draußen kennt sie nicht.';
export const UNREACHABLE = 'Zwischen diesen Punkten ist kein Weg bekannt. Die Karte endet am Stadtrand, Wege nach draußen kennt sie nicht.';

/** Bahnsteig einer Richtung als Ziel; null, wenn das Netz ihn nicht kennt */
export function platformTarget(graph: PathGraph, direction: Direction): Endpoint | null {
  const { platform, label } = PLATFORMS[direction];
  const point = graph.platforms.get(platform);
  return point === undefined ? null : { label: `Gleis ${platform}, ${label}`, ...point };
}

export function planTrip(
  graph: PathGraph,
  mode: Mode,
  request: TripRequest,
  trains: { departures: readonly TrainDeparture[]; stale: boolean } | null,
  now: Date,
): TripView {
  const target = request.station ? platformTarget(graph, request.direction) : request.to;
  if (request.from === null || target === null) {
    return { status: 'incomplete' };
  }
  const result = planRoute(graph, mode, request.from, target);
  if (result.status === 'same') {
    return { status: 'same' };
  }
  if (result.status === 'none') {
    return { status: 'none', text: result.reason === 'outside' ? OUTSIDE : UNREACHABLE };
  }
  const train = tripTrain(request, result.route.duration, trains, now);
  return { status: 'ok', route: result.route, start: request.from.label, target: target.label, train };
}

/** Zeit zum Losgehen bei „Zum Bahnhof“; null ohne Bahnhof oder bei veralteten Zugdaten (dann nur Weg und Dauer) */
export function tripTrain(
  request: TripRequest,
  walkSeconds: number,
  trains: { departures: readonly TrainDeparture[]; stale: boolean } | null,
  now: Date,
): { text: string; delay: string | null } | null {
  if (!request.station || trains === null || trains.stale) {
    return null;
  }
  const found = catchableTrain(trains.departures, request.direction, now, walkSeconds);
  return found === null ? { text: `In den gemeldeten Abfahrten ist kein Zug ${PLATFORMS[request.direction].label} mehr zu schaffen.`, delay: null } : catchText(found);
}
