import { useEffect, useMemo, useState } from 'react';
import type { Mode } from '../../engine/route/config';
import { loadPaths, type PathGraph } from '../../engine/route/graph';
import { planRoute } from '../../engine/route/router';
import { catchableTrain, lengthText, PLATFORMS, type Direction } from '../../engine/route/station';
import { planTrip, platformTarget, type Endpoint, type TripRequest } from '../../engine/route/trip';
import type { TrainDeparture } from '../../engine/trains';
import type { EngineRoute } from '../../engine/webgl/RouteLayer';
import { clock } from '../../lib/format';
import { EndpointField } from './EndpointField';

/** Wegenetz einmal laden, erst wenn eine Karte es braucht (Gehzeit zum Bahnhof, Weg) */
let paths: Promise<PathGraph> | null = null;
function network(): Promise<PathGraph> {
  paths ??= loadPaths().catch((error: unknown) => {
    paths = null;
    throw error;
  });
  return paths;
}

/** Nur für Tests: Zwischenspeicher leeren */
export function resetPathsCache(): void {
  paths = null;
}

export type GraphState = { status: 'loading' } | { status: 'error' } | { status: 'ok'; graph: PathGraph };

/** Wegenetz, geladen erst mit dem ersten Aufruf (also erst, wenn eine Karte offen ist) */
export function useNetwork(): GraphState {
  const [graph, setGraph] = useState<GraphState>({ status: 'loading' });
  useEffect(() => {
    let current = true;
    network()
      .then((loaded) => current && setGraph({ status: 'ok', graph: loaded }))
      .catch(() => current && setGraph({ status: 'error' }));
    return () => {
      current = false;
    };
  }, []);
  return graph;
}

/** „etwa 23 min“ */
export function minutes(seconds: number): string {
  return `etwa ${Math.max(1, Math.round(seconds / 60))} min`;
}

/** Gehzeit zum Bahnsteig Richtung Augsburg für den Hauptknopf; null, solange das Netz lädt oder kein Weg bekannt ist */
export function stationWalk(graph: GraphState, from: Endpoint | null): number | null {
  if (graph.status !== 'ok' || from === null) {
    return null;
  }
  const target = platformTarget(graph.graph, 'east');
  if (target === null) {
    return null;
  }
  const result = planRoute(graph.graph, 'foot', from, target);
  return result.status === 'ok' ? result.route.duration : null;
}

const LINK = 'min-h-11 font-bold text-lime underline-offset-2 hover:underline';
const OTHER: Record<Direction, Direction> = { east: 'west', west: 'east' };

/**
 * „Zum Bahnhof“ und „Anderer Weg“ in der Hauskarte (docs/PLAN.md, Wege). Gerechnet wird nur im Browser; Adressen und
 * Routen verlassen das Gerät nie. Die Zeit zum Losgehen steht nur bei frischen Zugdaten; bei veralteten nur Weg und Dauer.
 * Die Wegbeschreibung ist eine Liste und zugleich der Zugang für Screenreader.
 */
export function RouteView({
  request,
  mode,
  trains,
  now,
  onMode,
  onDirection,
  onRoute,
  free = null,
}: {
  request: TripRequest;
  mode: Mode;
  trains: { departures: readonly TrainDeparture[]; stale: boolean } | null;
  now: Date;
  onMode: (mode: Mode) => void;
  onDirection: (direction: Direction) => void;
  onRoute: (route: EngineRoute | null) => void;
  /** Nur bei „Anderer Weg“: Felder Von und Nach */
  free?: {
    active: 'from' | 'to';
    onActive: (field: 'from' | 'to') => void;
    onFrom: (end: Endpoint) => void;
    onTo: (end: Endpoint) => void;
    onSwap: () => void;
  } | null;
}) {
  const graph = useNetwork();
  const [steps, setSteps] = useState(false);
  const trip = useMemo(() => (graph.status === 'ok' ? planTrip(graph.graph, mode, request, null, new Date(0)) : null), [graph, mode, request]);
  const route = trip?.status === 'ok' ? trip.route : null;
  useEffect(() => {
    onRoute(route === null ? null : { points: route.points, start: 'Start', end: request.station ? 'Bahnsteig' : 'Ziel' });
    // onRoute ist eine neue Funktion je Darstellung der Seite; maßgeblich ist nur die Route
  }, [route, request.station]);
  useEffect(() => () => onRoute(null), []);

  const fresh = trains !== null && !trains.stale;
  const found = request.station && route !== null && fresh ? catchableTrain(trains.departures, request.direction, now, route.duration) : null;
  const platform = PLATFORMS[request.direction];

  return (
    <div className="flex flex-col">
      {free === null ? null : (
        <div className="mb-2.5 flex items-center gap-2">
          <div className="flex flex-1 flex-col gap-1.5">
            <EndpointField
              label="Von"
              placeholder="Start suchen oder Haus anklicken"
              value={request.from}
              active={free.active === 'from'}
              onActive={() => free.onActive('from')}
              onChange={free.onFrom}
            />
            <EndpointField label="Nach" placeholder="Ziel suchen oder Haus anklicken" value={request.to} active={free.active === 'to'} onActive={() => free.onActive('to')} onChange={free.onTo} />
          </div>
          <button type="button" aria-label="Start und Ziel tauschen" className="grid size-11 shrink-0 place-items-center rounded-full border border-panel-line hover:bg-panel-raise" onClick={free.onSwap}>
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M8 4v16M4 16l4 4 4-4M16 20V4M12 8l4-4 4 4" />
            </svg>
          </button>
        </div>
      )}
      <div role="group" aria-label="Unterwegs" className="grid grid-cols-2 rounded-xl bg-panel-raise p-[3px]">
        {(['foot', 'bike'] as const).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={mode === value}
            className="min-h-11 rounded-[10px] font-bold aria-pressed:bg-lime aria-pressed:text-panel"
            onClick={() => onMode(value)}
          >
            {value === 'foot' ? 'Zu Fuß' : 'Rad'}
          </button>
        ))}
      </div>
      <div aria-live="polite" className={request.station ? 'max-sm:order-first max-sm:mb-3' : ''}>
        {graph.status === 'loading' ? <p className="mt-3 text-sm text-panel-soft">Wegenetz laden …</p> : null}
        {graph.status === 'error' ? <p className="mt-3 text-sm text-panel-soft">Das Wegenetz konnte nicht geladen werden.</p> : null}
        {trip?.status === 'incomplete' ? <p className="mt-3 text-sm text-panel-soft">Start und Ziel suchen oder ein Haus in der Stadt anklicken.</p> : null}
        {trip?.status === 'same' ? <p className="mt-3 text-sm">Start und Ziel sind derselbe Ort.</p> : null}
        {trip?.status === 'none' ? <p className="mt-3 text-sm">{trip.text}</p> : null}
        {route === null ? null : (
          <>
            <div className="mt-3.5 flex flex-wrap items-baseline justify-between gap-x-2 max-sm:mt-1" data-route-summary="">
              <p className="whitespace-nowrap font-display text-2xl font-semibold leading-[1.2]">{found === null ? minutes(route.duration) : `Los um ${clock(found.leaveAt.toISOString())} Uhr`}</p>
              <p className="whitespace-nowrap text-[15px] text-panel-soft">
                {found === null ? lengthText(route.length) : `${minutes(route.duration)}, ${lengthText(route.length)}`}
              </p>
            </div>
            {request.station ? (
              <p className="mt-1" data-route-train="">
                {!fresh
                  ? 'Die Zugdaten sind veraltet: keine Zeit zum Losgehen, nur Weg und Dauer.'
                  : found === null
                    ? `In den gemeldeten Abfahrten ist kein Zug ${platform.label} mehr zu schaffen.`
                    : (
                      <>
                        {/* Am Telefon kürzer, wie im Entwurf */}
                        <span className="max-sm:hidden">für den </span>Zug um {clock(found.departure.planned)} Uhr nach {found.departure.destination}, Gleis {platform.platform}
                      </>
                    )}
                {found !== null && found.departure.delayMin > 0 ? (
                  <span className="block text-sm text-panel-soft">Zurzeit {found.departure.delayMin} min später gemeldet; Verspätungen können schrumpfen.</span>
                ) : null}
              </p>
            ) : null}
            {route.levelCrossings > 0 ? <p className="mt-1 text-sm">Über den Bahnübergang, Schranke möglich.</p> : null}
          </>
        )}
      </div>
      {route === null ? null : (
        <>
          <div className="mt-1 flex justify-between max-sm:-mb-2">
            <button type="button" aria-expanded={steps} className={LINK} onClick={() => setSteps(!steps)}>
              Wegbeschreibung
            </button>
            {request.station ? (
              <button type="button" className={LINK} onClick={() => onDirection(OTHER[request.direction])}>
                {PLATFORMS[OTHER[request.direction]].label}
              </button>
            ) : null}
          </div>
          <ol
            aria-label={`Wegbeschreibung von ${trip?.status === 'ok' ? trip.start : ''} nach ${trip?.status === 'ok' ? trip.target : ''}`}
            // Rollbar nur aufgeklappt, dann auch mit der Tastatur erreichbar (axe: scrollable-region-focusable)
            tabIndex={steps ? 0 : undefined}
            className={`mt-1 list-decimal pl-5 text-sm ${steps ? 'max-h-[30svh] overflow-y-auto' : 'sr-only'}`}
          >
            {route.directions.map((step, k) => (
              <li key={`${k}-${step.text}`}>
                {step.text}
                {step.length > 0 ? <span className="text-panel-soft"> · {lengthText(step.length)}</span> : null}
              </li>
            ))}
          </ol>
          {steps ? <p className="mt-1 text-xs text-panel-soft">Gerechnet nur in diesem Browser. Tempo angenommen, die Karte kann veraltet sein.</p> : null}
        </>
      )}
    </div>
  );
}
