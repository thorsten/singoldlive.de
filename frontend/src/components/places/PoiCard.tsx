import type { Ref } from 'react';
import { telHref } from '../../engine/busStops';
import { weekRows } from '../../hours';
import { kindLabel, poiName, type Poi } from '../../places/pois';
import { checkLabel, dayLabel, osmNoteUrl, poiStatus } from '../../places/status';
import { StageCard } from '../house/StageCard';
import { PharmacyNote } from './PlacesList';
import { ReportLink } from '../../report/ReportLink';
import { ExternalLink } from '../ExternalLink';

const LINK = 'text-lime underline underline-offset-2';

const TONE_CLASS = { open: 'text-lime', closing: 'text-train', closed: 'text-panel-soft', unknown: 'text-panel-ink', none: 'text-panel-ink' } as const;

/** Adresse ohne „https://“ und abschließenden Schrägstrich, für den sichtbaren Text */
export function websiteText(url: string): string {
  return url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
}

/**
 * Karte eines Orts (am Telefon im Blatt): Name, Art, Zustand groß, Zeiten der Woche mit hervorgehobenem Tag,
 * „Hierher laufen“, Telefon, Website (neuer Tab), „Rollstuhlgerecht“ nur bei wheelchair=yes. Unverstandene Zeiten
 * stehen wörtlich da. Fuß: Quelle, Prüfdatum und der Weg, einen Fehler in OpenStreetMap zu melden (ein Link, den man
 * selbst antippt; die Seite schickt nichts dorthin). Defibrillatoren mit Standortbeschreibung wörtlich aus OSM.
 */
export function PoiCard({
  poi,
  now,
  onClose,
  onBack,
  onWalk,
  onSun,
  cardRef,
}: {
  poi: Poi;
  now: Date;
  onClose: () => void;
  /** Zurück zur Liste; null, wenn die Karte aus der Suche kam */
  onBack: (() => void) | null;
  onWalk: () => void;
  /** „Wann habe ich Sonne?“ öffnen; ohne: kein Knopf */
  onSun?: (() => void) | undefined;
  cardRef?: Ref<HTMLElement> | undefined;
}) {
  const status = poiStatus(poi, now);
  const week = weekRows(poi.hours, now);
  // Rund um die Uhr an jedem Tag: Das sagt schon der Zustand darüber, die Woche wiederholt es nur
  const rows = week !== null && week.every((row) => row.times === 'rund um die Uhr') ? null : week;
  const checked = checkLabel(poi.check);
  const unparsed = poi.hours !== null && week === null;
  return (
    <StageCard
      cardRef={cardRef}
      label="Gewählter Ort"
      title={poiName(poi)}
      subtitle={[kindLabel(poi), poi.address].filter((part) => part !== null && part !== poiName(poi)).join(' · ')}
      closeLabel="Ort schließen"
      onClose={onClose}
      onEscape={onBack ?? onClose}
      onBack={onBack}
      backLabel="Zurück zur Liste"
      tall
    >
      {onBack === null ? null : (
        <button type="button" className="min-h-11 text-sm font-bold text-lime max-sm:hidden" onClick={onBack}>
          Zurück zur Liste
        </button>
      )}
      <p className={`mt-1.5 font-display text-xl font-semibold ${TONE_CLASS[status.tone]}`} data-testid="zustand">
        {status.label}
      </p>
      {unparsed ? (
        <p className="mt-1 text-sm">
          Eingetragen: <q>{poi.hours}</q>
        </p>
      ) : null}
      {rows === null ? null : (
        <table className="mt-2 w-full text-sm">
          <caption className="sr-only">Öffnungszeiten dieser Woche</caption>
          <tbody>
            {rows.map((row) => (
              <tr key={row.day} aria-current={row.today ? 'date' : undefined} className={row.today ? 'bg-panel-raise font-bold' : ''}>
                <th scope="row" className="w-28 py-0.5 pl-2 text-left font-normal">
                  <span className={row.today ? 'font-bold' : ''}>{row.label}</span>
                  {row.today ? <span className="sr-only"> (heute)</span> : null}
                </th>
                <td className="py-0.5 pr-2 tabular-nums">
                  {row.times}
                  {row.note === null ? null : <span className="block text-xs font-normal text-panel-soft">{row.note}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {poi.kind === 'defibrillator' ? (
        <div className="mt-2 text-sm" data-testid="defibrillator">
          {poi.note === null ? null : (
            <p>
              Standort laut OpenStreetMap: <q>{poi.note}</q>
            </p>
          )}
          {checked === null ? null : <p className="mt-1">In OpenStreetMap {checked}.</p>}
          {poi.indoor ? <p className="mt-1 text-panel-soft">Im Gebäude: vermutlich nur zu Öffnungszeiten erreichbar.</p> : null}
          {poi.confirmed === null ? null : <p className="mt-1 text-panel-soft">Vor Ort bestätigt am {dayLabel(poi.confirmed) ?? poi.confirmed}.</p>}
        </div>
      ) : null}
      {poi.kind === 'pharmacy' ? <div className="text-sm">
          <PharmacyNote />
        </div> : null}
      {poi.wheelchair === 'yes' ? <p className="mt-2 text-sm font-bold">Rollstuhlgerecht</p> : null}
      <button type="button" className="mt-2.5 flex min-h-[52px] w-full items-center rounded-xl bg-lime px-4 font-bold text-panel" onClick={onWalk}>
        Hierher laufen
      </button>
      {onSun === undefined ? null : (
        <button type="button" className="mt-2 flex min-h-12 w-full items-center justify-center rounded-xl border border-panel-line px-4 font-bold hover:bg-panel-raise" onClick={onSun}>
          Wann habe ich Sonne?
        </button>
      )}
      {poi.phone === null && poi.website === null ? null : (
        <p className="mt-1 flex flex-wrap gap-x-4 text-sm">
          {poi.phone === null ? null : (
            <a className={`${LINK} inline-flex min-h-11 items-center font-bold`} href={telHref(poi.phone)}>
              {poi.phone}
            </a>
          )}
          {poi.website === null ? null : (
            <ExternalLink className={`${LINK} inline-flex min-h-11 min-w-0 items-center break-all font-bold`} href={poi.website}>
              {websiteText(poi.website)}
            </ExternalLink>
          )}
        </p>
      )}
      <p className="mt-2 text-xs text-panel-soft">
        Zeiten laut OpenStreetMap, ohne Gewähr{checked === null ? '' : `, ${checked}`}.{' '}
        <ExternalLink className={LINK} href={osmNoteUrl(poi)}>
          Stimmt nicht? In OpenStreetMap melden
        </ExternalLink>
        . Karte ©{' '}
        <ExternalLink className={LINK} href="https://www.openstreetmap.org/copyright">
          OpenStreetMap-Mitwirkende
        </ExternalLink>
        .{' '}
        <a className={LINK} href="/methodik#orte">
          Was ist echt?
        </a>
      </p>
      {/* Lage, Schild oder Gruppe falsch: an uns. Zeiten und Name bleiben beim Link zu OpenStreetMap darüber */}
      <ReportLink about={`Ort: ${poiName(poi)}`} osm={osmNoteUrl(poi)} />
    </StageCard>
  );
}
