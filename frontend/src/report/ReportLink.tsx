import { openReport, type ReportOrigin } from './report';

/**
 * „Stimmt etwas nicht?“ in den Karten von Haus, Ort und Haltestelle: öffnet dasselbe Formular wie das Menü. about
 * nennt, worum es geht, nie eine Adresse (die geht nur mit ihrem eigenen Schalter im Formular mit).
 */
export function ReportLink({ about, osm, icon = false, className = '' }: Omit<ReportOrigin, 'returnFocus'> & { icon?: boolean; className?: string }) {
  const onClick = (event: { currentTarget: HTMLElement }) =>
    openReport({ ...(about === undefined ? {} : { about }), ...(osm === undefined ? {} : { osm }), returnFocus: event.currentTarget });
  if (icon) {
    // Kopfzeile der Hauskarte: als Zeichen neben dem Stern, damit die Karte nicht höher wird (e2e/house-card.spec.ts)
    return (
      <button
        type="button"
        aria-label="Stimmt etwas nicht?"
        title="Stimmt etwas nicht?"
        className={`grid size-11 shrink-0 place-items-center rounded-full text-panel-soft hover:bg-panel-raise ${className}`}
        onClick={onClick}
      >
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 21V4h11l-1.5 4L16 12H5" />
        </svg>
      </button>
    );
  }
  return (
    <button type="button" className={`inline-flex min-h-11 items-center text-sm font-bold text-lime underline underline-offset-2 ${className}`} onClick={onClick}>
      Stimmt etwas nicht?
    </button>
  );
}
