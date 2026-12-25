import { openReport, type ReportOrigin } from './report';

/**
 * „Stimmt etwas nicht?“ in den Karten von Haus, Ort und Haltestelle: öffnet dasselbe Formular wie das Menü. about
 * nennt, worum es geht, nie eine Adresse (die geht nur mit ihrem eigenen Schalter im Formular mit).
 */
export function ReportLink({ about, osm }: Omit<ReportOrigin, 'returnFocus'>) {
  return (
    <button
      type="button"
      className="inline-flex min-h-11 items-center text-sm font-bold text-lime underline underline-offset-2"
      onClick={(event) => openReport({ ...(about === undefined ? {} : { about }), ...(osm === undefined ? {} : { osm }), returnFocus: event.currentTarget })}
    >
      Stimmt etwas nicht?
    </button>
  );
}
