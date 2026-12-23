import { useEffect, useMemo, useState } from 'react';
import type { Mode } from '../../engine/route/config';
import { loadPaths, type PathGraph } from '../../engine/route/graph';
import { durationText, lengthText, PLATFORMS, type Direction } from '../../engine/route/station';
import { planTrip, tripTrain, type Endpoint, type TripRequest } from '../../engine/route/trip';
import type { TrainDeparture } from '../../engine/trains';
import type { EngineRoute } from '../../engine/webgl/RouteLayer';
import { loadHome } from '../../search/house';

/** Wegenetz einmal laden, erst wenn jemand die Routenplanung öffnet */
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

const TOGGLE = 'min-h-11 rounded-full border border-panel-line px-3 text-[15px] font-bold aria-pressed:border-lime aria-pressed:bg-lime aria-pressed:text-panel';

/**
 * Wege zu Fuß und mit dem Rad in der Tafel oben links, keine eigene Tafel (docs/PLAN.md, Wege). Gerechnet wird nur im
 * Browser: Adressen und Routen verlassen das Gerät nie und stehen nicht in der URL. Die Wegbeschreibung ist eine Liste
 * und zugleich der Zugang für Screenreader; auf dem Telefon klappt sie erst auf, damit die Stadt zu sehen bleibt.
 */
export function RoutePlanner({
  request,
  mode,
  trains,
  now,
  onMode,
  onDirection,
  onFrom,
  onRoute,
  onClose,
}: {
  request: TripRequest;
  mode: Mode;
  trains: { departures: readonly TrainDeparture[]; stale: boolean } | null;
  now: Date;
  onMode: (mode: Mode) => void;
  onDirection: (direction: Direction) => void;
  onFrom: (from: Endpoint) => void;
  onRoute: (route: EngineRoute | null) => void;
  onClose: () => void;
}) {
  const [graph, setGraph] = useState<{ status: 'loading' } | { status: 'error' } | { status: 'ok'; graph: PathGraph }>({ status: 'loading' });
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let current = true;
    network()
      .then((loaded) => current && setGraph({ status: 'ok', graph: loaded }))
      .catch(() => current && setGraph({ status: 'error' }));
    return () => {
      current = false;
    };
  }, []);

  // Die Route hängt nur an Start, Ziel und Art; die Zeit zum Losgehen auch an Uhr und Abfahrten (/api/live)
  const trip = useMemo(() => (graph.status === 'ok' ? planTrip(graph.graph, mode, request, null, new Date(0)) : null), [graph, mode, request]);
  const train = trip?.status === 'ok' ? tripTrain(request, trip.route.duration, trains, now) : null;
  const route = trip?.status === 'ok' ? trip.route : null;
  const start = trip?.status === 'ok' ? trip.start : '';
  const target = trip?.status === 'ok' ? trip.target : '';
  useEffect(() => {
    onRoute(route === null ? null : { points: route.points, start: 'Start', end: request.station ? 'Bahnsteig' : 'Ziel' });
    // onRoute ist eine neue Funktion je Darstellung der Seite; maßgeblich ist nur die Route
  }, [route, request.station]);

  const home = loadHome();
  const targetLabel = request.station ? `Bahnsteig ${PLATFORMS[request.direction].label}` : (request.to?.label ?? null);

  return (
    <section aria-label="Weg" className="relative mt-3 border-t border-panel-line pr-12 pt-3">
      <p className="text-sm">
        <span className="font-bold">Von:</span> {request.from?.label ?? 'Haus wählen und „Von hier“ tippen'}
        <br />
        <span className="font-bold">Nach:</span> {targetLabel ?? 'Haus oder Ort wählen und „Hierher“ tippen'}
      </p>
      {request.from === null && home !== null ? (
        <button type="button" className={`${TOGGLE} mt-2`} onClick={() => onFrom({ label: `Mein Haus, ${home.street} ${home.number}`, x: home.x, z: home.z })}>
          Start: Mein Haus
        </button>
      ) : null}
      <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Unterwegs">
        <button type="button" aria-pressed={mode === 'foot'} className={TOGGLE} onClick={() => onMode('foot')}>
          zu Fuß
        </button>
        <button type="button" aria-pressed={mode === 'bike'} className={TOGGLE} onClick={() => onMode('bike')}>
          Rad
        </button>
        {request.station ? (
          <>
            <button type="button" aria-pressed={request.direction === 'east'} className={TOGGLE} onClick={() => onDirection('east')}>
              Augsburg
            </button>
            <button type="button" aria-pressed={request.direction === 'west'} className={TOGGLE} onClick={() => onDirection('west')}>
              Süden
            </button>
          </>
        ) : null}
      </div>
      <div aria-live="polite">
        {graph.status === 'loading' ? <p className="mt-2 text-sm text-panel-soft">Wegenetz laden …</p> : null}
        {graph.status === 'error' ? <p className="mt-2 text-sm text-panel-soft">Das Wegenetz konnte nicht geladen werden.</p> : null}
        {trip?.status === 'same' ? <p className="mt-2 text-sm">Start und Ziel sind derselbe Ort.</p> : null}
        {trip?.status === 'none' ? <p className="mt-2 text-sm">{trip.text}</p> : null}
        {trip?.status === 'ok' ? (
          <>
            <p className="mt-2 font-bold" data-route-summary="">
              {lengthText(trip.route.length)}, {durationText(trip.route.duration)} {mode === 'foot' ? 'zu Fuß' : 'mit dem Rad'}
            </p>
            {train === null ? null : (
              <p className="mt-1" data-route-train="">
                {train.text}
                {train.delay === null ? null : <span className="block text-sm text-panel-soft">{train.delay}</span>}
              </p>
            )}
            {trip.route.levelCrossings > 0 ? <p className="mt-1 text-sm">Über den Bahnübergang, Schranke möglich.</p> : null}
            <button
              type="button"
              aria-expanded={open}
              className="-ml-1 mt-1 min-h-11 rounded-full px-1 text-sm font-bold text-lime underline-offset-2 hover:underline sm:hidden"
              onClick={() => setOpen(!open)}
            >
              Wegbeschreibung
            </button>
            <ol aria-label={`Wegbeschreibung von ${start} nach ${target}`} className={`mt-1 max-h-[30svh] list-decimal overflow-y-auto pl-5 text-sm ${open ? '' : 'max-sm:sr-only'}`}>
              {trip.route.directions.map((step, k) => (
                <li key={`${k}-${step.text}`}>
                  {step.text}
                  {step.length > 0 ? <span className="text-panel-soft"> · {lengthText(step.length)}</span> : null}
                </li>
              ))}
            </ol>
            <p className="mt-1 text-xs text-panel-soft max-sm:hidden">Gerechnet nur in diesem Browser. Tempo angenommen, die Karte kann veraltet sein.</p>
          </>
        ) : null}
      </div>
      <button
        type="button"
        aria-label="Weg schließen"
        className="absolute right-0 top-2 h-11 w-11 rounded-full text-xl hover:bg-panel-raise"
        onClick={onClose}
      >
        ×
      </button>
    </section>
  );
}
