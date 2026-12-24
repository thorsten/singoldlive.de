import { useState, type Ref } from 'react';
import { PHARMACY_FINDER } from '../../places/config';
import { GROUPS, poiName, kindLabel, type Group, type Poi } from '../../places/pois';
import { distanceText, emptyText, isOpen, type Entry } from '../../places/status';
import { telHref } from '../../engine/busStops';
import { StageCard } from '../house/StageCard';
import { Glyph } from './Glyph';

const LINK = 'text-lime underline underline-offset-2';
const PILL =
  'min-h-11 rounded-full border border-panel-line px-3.5 text-sm font-bold text-panel-ink aria-pressed:border-lime aria-pressed:bg-lime aria-pressed:text-panel max-sm:min-h-11';
/** So viele Zeilen zeigt die Liste zuerst; „Alle … zeigen“ holt den Rest */
export const ROWS_SHOWN = 40;

/** Zustand in der Zeile: hell, wenn offen; sonst gedämpft, und der Satz trägt „zu“ oder „unbekannt“ */
export function stateClass(entry: Pick<Entry, 'status'>): string {
  switch (entry.status.tone) {
    case 'open':
      return 'text-lime';
    case 'closing':
      return 'text-train';
    default:
      return 'text-panel-soft';
  }
}

/** Oben in der Gruppe Notfall, immer: 112 und der Hinweis zum Notdienst der Apotheken */
export function EmergencyNote() {
  return (
    <div className="mt-3 rounded-xl border border-problem bg-panel-field p-3 text-sm" data-testid="notfall">
      <p className="font-bold text-panel-ink">
        Im Notfall zuerst{' '}
        <a className="inline-flex min-h-11 items-center text-lg text-lime underline underline-offset-2" href="tel:112">
          112 anrufen
        </a>
        .
      </p>
      <PharmacyNote />
    </div>
  );
}

/** Notdienst der Apotheken kennt die Seite nicht: Hinweis auf den offiziellen Finder (Adresse, Nummer nur geprüft) */
export function PharmacyNote() {
  return (
    <p className="mt-1 text-panel-soft">
      Welche Apotheke Notdienst hat, steht hier nicht. Das sagt die {PHARMACY_FINDER.name}
      {PHARMACY_FINDER.url === null ? null : (
        <>
          {' '}
          unter{' '}
          <a className={LINK} href={PHARMACY_FINDER.url} target="_blank" rel="noopener">
            {PHARMACY_FINDER.url.replace(/^https:\/\/(www\.)?/, '')}
          </a>
        </>
      )}
      {PHARMACY_FINDER.phone === null ? null : (
        <>
          {' '}
          und am Telefon unter{' '}
          <a className={LINK} href={telHref(PHARMACY_FINDER.phone)}>
            {PHARMACY_FINDER.phone}
          </a>
        </>
      )}
      ; außerdem hängt der Notdienst an jeder Apotheke aus.
    </p>
  );
}

/**
 * Karte „Orte“ (am Telefon das Blatt): „Nur offene“ im Kopf, oben die fünf Gruppen, darunter die Liste, offene zuerst,
 * dann nach Entfernung. Eine Zeile: Zeichen, Name, Zustand, Entfernung; ein Tipp fliegt hin und öffnet die Karte des
 * Orts. at: nur die Orte einer Gruppe in der Stadt, die auch aus der Nähe ein Schild bleiben.
 */
export function PlacesList({
  entries,
  all,
  group,
  onlyOpen,
  from,
  at,
  now,
  loading,
  onGroup,
  onOnlyOpen,
  onChoose,
  onAll,
  onClose,
  cardRef,
}: {
  entries: readonly Entry[];
  /** Alle Orte der Gruppe, für den Satz bei leerer Liste */
  all: readonly Poi[];
  group: Group | null;
  onlyOpen: boolean;
  /** Woher die Entfernung zählt */
  from: 'home' | 'centre';
  at: readonly string[] | null;
  now: Date;
  loading: boolean;
  onGroup: (group: Group | null) => void;
  onOnlyOpen: (onlyOpen: boolean) => void;
  onChoose: (poi: Poi) => void;
  onAll: () => void;
  onClose: () => void;
  cardRef?: Ref<HTMLElement> | undefined;
}) {
  const [more, setMore] = useState(false);
  const shown = more ? entries : entries.slice(0, ROWS_SHOWN);
  return (
    <StageCard
      cardRef={cardRef}
      label="Orte"
      title="Orte"
      subtitle={from === 'home' ? 'Entfernung von Mein Haus' : 'Entfernung von der Bildmitte'}
      closeLabel="Orte schließen"
      onClose={onClose}
      tall
      actions={
        <button type="button" aria-pressed={onlyOpen} className={`${PILL} py-0`} onClick={() => onOnlyOpen(!onlyOpen)}>
          Nur offene
        </button>
      }
    >
      <div role="group" aria-label="Gruppe" className="mt-2.5 flex flex-wrap gap-1.5">
        {GROUPS.map(({ key, label }) => (
          <button key={key} type="button" aria-pressed={group === key} className={PILL} onClick={() => onGroup(group === key ? null : key)}>
            {label}
          </button>
        ))}
      </div>
      {group === null ? <p className="mt-1.5 text-xs text-panel-soft">Eine Gruppe zeigt ihre Orte in der Stadt.</p> : null}
      {group === 'emergency' ? <EmergencyNote /> : null}
      {at === null ? null : (
        <p className="mt-3 flex items-center justify-between gap-2 text-sm text-panel-soft">
          {entries.length === 1 ? '1 Ort' : `${entries.length} Orte`} an dieser Stelle
          <button type="button" className="min-h-11 font-bold text-lime" onClick={onAll}>
            Alle zeigen
          </button>
        </p>
      )}
      {loading ? <p className="mt-3 text-sm text-panel-soft">Orte laden …</p> : null}
      {!loading && entries.length === 0 ? <p className="mt-3 text-sm text-panel-soft">{emptyText(onlyOpen, now, all)}</p> : null}
      <ul aria-label="Liste der Orte" className="mt-2">
        {shown.map((entry) => (
          <li key={entry.poi.id} className="border-t border-panel-line first:border-0">
            <button
              type="button"
              data-poi-row={entry.poi.id}
              className="flex min-h-12 w-full items-center gap-2.5 py-1.5 text-left hover:bg-panel-raise"
              onClick={() => onChoose(entry.poi)}
            >
              <Glyph kind={entry.poi.kind} group={group} className={isOpen(entry.status) ? '' : 'opacity-70'} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-bold">{poiName(entry.poi)}</span>
                <span className="block truncate text-sm">
                  <span className="text-panel-soft">{kindLabel(entry.poi)} · </span>
                  <span className={stateClass(entry)}>{entry.status.label}</span>
                </span>
              </span>
              <span className="shrink-0 text-sm tabular-nums text-panel-soft">{distanceText(entry.distance)}</span>
            </button>
          </li>
        ))}
      </ul>
      {!more && entries.length > ROWS_SHOWN ? (
        <button type="button" className="min-h-11 font-bold text-lime" onClick={() => setMore(true)}>
          Alle {entries.length} zeigen
        </button>
      ) : null}
      <p className="mt-2 text-xs text-panel-soft">
        Zeiten laut OpenStreetMap, ohne Gewähr. Karte ©{' '}
        <a className={LINK} href="https://www.openstreetmap.org/copyright">
          OpenStreetMap-Mitwirkende
        </a>
        .{' '}
        <a className={LINK} href="/methodik#orte">
          Was ist echt?
        </a>
      </p>
    </StageCard>
  );
}
