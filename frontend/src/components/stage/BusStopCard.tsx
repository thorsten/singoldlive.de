import { useState, type Ref } from 'react';
import { germanDate, lineDestination, rufbusToday, shownLines, stopSubtitle, telHref, timetableExpired, type BusStop, type Rufbus, type Timetable } from '../../engine/busStops';
import { StageCard } from '../house/StageCard';
import { ReportLink } from '../../report/ReportLink';
import { SourceText } from './SourceLine';
import { ExternalLink } from '../ExternalLink';

const LINK = 'text-lime underline-offset-2 hover:underline';

/**
 * Gewählte Bushaltestelle als Karte (am Telefon im Blatt von unten), wie die Hauskarte: Name, was an der Haltestelle
 * steht, Linien laut Fahrplan des AVV, der Rufbus AktiVVo und „Hierher laufen“. Ohne Fahrplan stehen keine Linien da,
 * mit abgelaufenem Fahrplan „Fahrplan abgelaufen“. Links zum Telefon und zur Buchung verlassen die Seite erst beim
 * Tippen. Abfahrtszeiten und Verspätungen kennt die Seite nicht; das sagt die Fußzeile.
 */
export function BusStopCard({
  stop,
  timetable,
  rufbus,
  now,
  onClose,
  onWalk,
  cardRef,
}: {
  stop: BusStop;
  timetable: Timetable | null;
  /** Rufbus aus /api/meta; null, solange nichts geladen ist oder die Angaben fehlen */
  rufbus: Rufbus | null;
  now: Date;
  onClose: () => void;
  onWalk: () => void;
  cardRef?: Ref<HTMLElement>;
}) {
  const [all, setAll] = useState(false);
  const expired = timetable !== null && timetableExpired(timetable, now);
  const lines = stop.lines ?? [];
  const { shown, more } = shownLines(lines, all);
  return (
    <StageCard
      cardRef={cardRef}
      label="Gewählte Bushaltestelle"
      closeLabel="Auswahl schließen"
      onClose={onClose}
      title={stop.name}
      subtitle={stopSubtitle(stop)}
      footer={<SourceText />}
    >
      <div className="mt-3 border-t border-panel-line pt-2.5 max-sm:mt-2 max-sm:border-0 max-sm:pt-0">
        <h3 className="text-sm font-bold text-panel-soft">Linien</h3>
        {timetable === null ? (
          <p className="mt-1 text-sm">Keine aktuellen Fahrplandaten.</p>
        ) : expired ? (
          <p className="mt-1 text-sm font-bold text-problem">Fahrplan abgelaufen.</p>
        ) : lines.length === 0 ? (
          <p className="mt-1 text-sm">Laut Fahrplan fährt hier keine Linie.</p>
        ) : (
          <>
            <ul className="mt-1 grid gap-1.5" aria-label="Linien">
              {shown.map((line) => (
                <li key={line.ref} className="flex items-baseline gap-2.5 text-sm">
                  <span className="min-w-11 shrink-0 rounded-md bg-train px-1.5 text-center font-bold tabular-nums text-panel">{line.ref}</span>
                  <span>
                    {lineDestination(line)}
                    {line.schoolOnly ? <span className="block text-xs text-panel-soft">nur an Schultagen</span> : null}
                  </span>
                </li>
              ))}
            </ul>
            {more === null ? null : (
              <button type="button" className="mt-1 min-h-11 font-bold text-lime" onClick={() => setAll(true)}>
                {more}
              </button>
            )}
          </>
        )}
      </div>
      {rufbus === null ? null : (
        <div className="mt-3 border-t border-panel-line pt-2.5" data-testid="rufbus">
          <h3 className="text-sm font-bold text-panel-soft">{rufbus.name}</h3>
          <p className="mt-1 text-sm">
            Hält hier auf Bestellung. {rufbusToday(rufbus, now)}
          </p>
          <p className="mt-1 flex flex-wrap gap-x-4 text-sm">
            <a className={`${LINK} inline-flex min-h-11 items-center font-bold`} href={telHref(rufbus.phone)}>
              {rufbus.phone}
            </a>
            <ExternalLink className={`${LINK} inline-flex min-h-11 items-center font-bold`} href={rufbus.bookingUrl}>
              Beim AVV buchen
            </ExternalLink>
          </p>
        </div>
      )}
      <button
        type="button"
        className="mt-2.5 flex min-h-[52px] w-full items-center justify-between gap-3 rounded-xl bg-lime px-4 font-bold text-panel max-sm:mt-2.5"
        onClick={onWalk}
      >
        Hierher laufen
      </button>
      <p className="mt-2 text-xs text-panel-soft">
        Laut Fahrplan, ohne Verspätungen und Ausfälle.
        {timetable === null ? null : ` Gültig vom ${germanDate(timetable.validFrom)} bis ${germanDate(timetable.validTo)}.`} Quelle: AVV, CC BY 4.0, bearbeitet;
        Lage: {stop.place === 'avv' ? 'Fahrplan des AVV (in OpenStreetMap nicht eingetragen)' : 'OpenStreetMap'}.{rufbus === null ? null : ` Rufbus geprüft am ${germanDate(rufbus.checked)}.`}{' '}
        <a className={LINK} href="/methodik#haltestellen">
          Was ist echt?
        </a>
      </p>
      <ReportLink about={`Haltestelle ${stop.name}`} />
    </StageCard>
  );
}
