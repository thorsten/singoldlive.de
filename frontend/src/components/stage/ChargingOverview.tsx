import type { Ref } from 'react';
import type { Block, ChargingSite, LiveResponse } from '../../api/types';
import { CHARGING_LOOK, type ChargingState } from '../../engine/charging';
import { chargingSummary, type OverviewSite } from '../../engine/overview';
import { lengthText } from '../../engine/route/station';
import { clock } from '../../lib/format';
import { StageCard } from '../house/StageCard';
import { SourceText } from './SourceLine';

type Entry = OverviewSite<ChargingSite> & { distance?: number | null };

/** Form je Zustand wie an den Säulen: Kreis frei, Quadrat belegt, Ring kein Status; nie die Farbe allein */
export function StateMark({ state }: { state: ChargingState }) {
  const { color, shape } = CHARGING_LOOK[state];
  return (
    <span
      aria-hidden="true"
      className={`inline-block size-3 shrink-0 ${shape === 'square' ? 'rounded-[3px]' : 'rounded-full'} ${shape === 'ring' ? 'border-[3px]' : ''}`}
      style={shape === 'ring' ? { borderColor: color } : { backgroundColor: color }}
    />
  );
}

/** „2 von 3 frei“, „belegt“ oder „kein Status“ für einen Standort; es zählen nur Ladepunkte mit Status */
export function siteWord(entry: Pick<Entry, 'state' | 'free' | 'taken'>): string {
  return entry.state === 'free' && entry.free + entry.taken > 1 ? `${entry.free} von ${entry.free + entry.taken} frei` : CHARGING_LOOK[entry.state].word;
}

function Row({ entry, onOpen }: { entry: Entry; onOpen?: ((site: Entry) => void) | undefined }) {
  const text = (
    <>
      <StateMark state={entry.state} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-bold">{entry.site.name ?? 'Ladesäule'}</span>
        <span className="block text-sm text-panel-soft">
          {siteWord(entry)}
          {entry.distance == null ? '' : ` · ${lengthText(entry.distance)}`}
          {entry.rough ? ' · Lage ungefähr' : ''}
        </span>
      </span>
    </>
  );
  return (
    <li data-site={entry.site.id}>
      {onOpen === undefined ? (
        <div className="flex min-h-11 items-center gap-2.5 py-1">{text}</div>
      ) : (
        <button type="button" className="flex min-h-11 w-full items-center gap-2.5 rounded-lg py-1 text-left hover:bg-panel-raise" onClick={() => onOpen(entry)}>
          {text}
        </button>
      )}
    </li>
  );
}

/**
 * Ansicht „Ladesäulen“ (data/raw/schilder/AUFTRAG.md): oben die Summen der Ladepunkte, wie Singoldstrom sie zählt (frei
 * von allen, der Rest getrennt; ohne aktuellen Status nur die Zahl der Ladepunkte), darunter die Standorte in
 * der Stadt (freie zuerst, dann belegte, ohne Status eingeklappt). Ein Tipp fliegt hin und öffnet die Karte des
 * Standorts. Standorte außerhalb der gebauten Stadt stehen eigens da, ohne Flug. Zahlen und Namen kommen aus /api/live;
 * fehlt etwas, steht das da.
 */
export function ChargingOverview({
  charging,
  inside,
  outside,
  at = null,
  fromHome,
  onOpen,
  onAll,
  onClose,
  cardRef,
}: {
  charging: LiveResponse['charging'] & Block;
  /** Standorte in der Stadt, schon sortiert (overview.ts, sortSites) */
  inside: readonly Entry[];
  outside: readonly Entry[];
  /** Nur diese Standorte (Tipp auf ein Schild mit mehreren Einträgen); null: alle */
  at?: readonly string[] | null;
  /** Die Entfernungen zählen vom gemerkten Haus */
  fromHome: boolean;
  onOpen: (site: Entry) => void;
  onAll: () => void;
  onClose: () => void;
  cardRef?: Ref<HTMLElement> | undefined;
}) {
  const empty = inside.length === 0 && outside.length === 0;
  const summary = charging.stale || empty ? null : chargingSummary(charging);
  const chosen = at === null ? null : new Set(at);
  const listed = chosen === null ? inside : inside.filter((entry) => chosen.has(entry.site.id));
  const known = listed.filter((entry) => entry.state !== 'unknown');
  const silent = listed.filter((entry) => entry.state === 'unknown');
  return (
    <StageCard
      cardRef={cardRef}
      label="Ansicht Ladesäulen"
      closeLabel="Ansicht schließen, ganze Stadt zeigen"
      onClose={onClose}
      title="Ladesäulen"
      subtitle={<span data-testid="lade-summe">{summary?.text ?? (empty ? 'Gerade sind keine Daten zu Ladesäulen da.' : 'Keine aktuellen Daten zum Status.')}</span>}
      footer={<SourceText />}
      tall
    >
      {summary === null || summary.parts.length === 0 ? null : (
        <p data-testid="lade-rest" className="mt-1 text-sm text-panel-soft">
          {summary.parts.join(' · ')}
        </p>
      )}
      {empty ? null : (
        <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-panel-soft">
          <span className="flex items-center gap-1.5">
            <StateMark state="free" /> frei
          </span>
          <span className="flex items-center gap-1.5">
            <StateMark state="occupied" /> belegt
          </span>
          <span className="flex items-center gap-1.5">
            <StateMark state="unknown" /> kein Status
          </span>
          <span>Je Standort zählen nur Ladepunkte mit Status.</span>
        </p>
      )}
      {chosen === null ? null : (
        <button type="button" className="mt-1 min-h-11 text-sm font-bold text-lime" onClick={onAll}>
          Alle Ladesäulen zeigen
        </button>
      )}
      {known.length === 0 ? null : (
        <ul className="mt-1.5" aria-label="Standorte mit Status">
          {known.map((entry) => (
            <Row key={entry.site.id} entry={entry} onOpen={onOpen} />
          ))}
        </ul>
      )}
      {silent.length === 0 ? null : (
        <details className="mt-1.5" open={chosen !== null && known.length === 0}>
          <summary className="min-h-11 cursor-pointer content-center text-sm font-bold">Ohne Status ({silent.length})</summary>
          <ul aria-label="Standorte ohne Status">
            {silent.map((entry) => (
              <Row key={entry.site.id} entry={entry} onOpen={onOpen} />
            ))}
          </ul>
        </details>
      )}
      {outside.length === 0 || chosen !== null ? null : (
        <details className="mt-1.5">
          <summary className="min-h-11 cursor-pointer content-center text-sm font-bold">Außerhalb der Karte ({outside.length})</summary>
          <p className="text-xs text-panel-soft">Diese Standorte liegen außerhalb der gebauten Stadt; die Kamera fliegt nicht hin.</p>
          <ul aria-label="Standorte außerhalb der Karte">
            {outside.map((entry) => (
              <Row key={entry.site.id} entry={entry} />
            ))}
          </ul>
        </details>
      )}
      <p className="mt-1.5 text-xs text-panel-soft">
        {fromHome && inside.length > 0 ? 'Entfernung von „Mein Haus“ (Luftlinie). ' : ''}Quelle: {charging.source}.{' '}
        {charging.updatedAt === null ? 'Keine aktuellen Daten.' : charging.stale ? `Veraltet, letzter Stand ${clock(charging.updatedAt)} Uhr.` : `Stand ${clock(charging.updatedAt)} Uhr.`}{' '}
        <a className="text-lime underline-offset-2 hover:underline" href="/methodik">
          Was ist echt?
        </a>
      </p>
    </StageCard>
  );
}
