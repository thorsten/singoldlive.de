import type { Endpoint } from '../../engine/route/trip';

/** Die drei Knöpfe in der Karte eines Hauses oder Orts */
export function RouteButtons({
  end,
  onRoute,
  className = '',
}: {
  end: Endpoint;
  onRoute: (kind: 'from' | 'to' | 'station', end: Endpoint) => void;
  className?: string;
}) {
  const BUTTON = 'min-h-11 rounded-full border border-panel-line px-3 text-[15px] font-bold sm:px-4';
  return (
    <div className={`mt-2 flex flex-wrap gap-2 ${className}`} role="group" aria-label="Weg planen">
      <button type="button" className={BUTTON} onClick={() => onRoute('from', end)}>
        Von hier
      </button>
      <button type="button" className={BUTTON} onClick={() => onRoute('to', end)}>
        Hierher
      </button>
      <button type="button" className={BUTTON} onClick={() => onRoute('station', end)}>
        Zum Bahnhof
      </button>
    </div>
  );
}
