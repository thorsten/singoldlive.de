import { useEffect, useId, useMemo, useRef, useState, type Ref } from 'react';
import { createPortal } from 'react-dom';
import { berlinClock, berlinInstant, dateKey, type CivilDate } from '../../hours/berlinTime';
import { createSunWorker, SunClient, turnedRoofs, type SunResult, type SunWorkerLike } from '../../engine/shade/client';
import { NIGHT, SHADE, SLOT_MINUTES, SUN, TREES, type Spot, type SunState } from '../../engine/shade/day';
import { SPOT_LABEL } from '../../engine/shade/spot';
import { clock, dayText, periods, sentence, STATE_LABEL, type Period } from '../../engine/shade/summary';
import { loadHome, loadHomeSettings } from '../../search/house';
import { StageCard } from '../house/StageCard';

/** Der Balken und der Regler zeigen 4 bis 22 Uhr: Früher oder später scheint die Sonne in Schwabmünchen nie */
export const BAR_FROM = 4 * 60;
export const BAR_TO = 22 * 60;
const HOURS = [6, 9, 12, 15, 18, 21];

type Choice = 'today' | 'june' | 'december' | 'custom';

const DAY = 'min-h-11 rounded-xl border border-panel-line px-2 text-sm font-bold aria-pressed:border-lime aria-pressed:bg-lime aria-pressed:text-panel';
const LINK = 'text-lime underline underline-offset-2';

/** Minute des Tags in Berlin, auf Abschnitte gerundet und in den Bereich des Reglers geholt */
export function sliderMinute(now: Date): number {
  const minute = Math.floor(berlinClock(now).minute / SLOT_MINUTES) * SLOT_MINUTES;
  return Math.min(BAR_TO - SLOT_MINUTES, Math.max(BAR_FROM, minute));
}

/** Zustand der Stelle zu einer Minute des Tags (Uhrzeit in Berlin) */
export function stateAt(result: Pick<SunResult, 'start' | 'slots'>, date: CivilDate, minute: number): SunState {
  const time = berlinInstant(date, minute, new Date(0)).getTime();
  const slot = Math.floor((time - result.start) / (SLOT_MINUTES * 60_000));
  return (result.slots[slot] ?? NIGHT) as SunState;
}

/** Minute des Tags aus „10:20“ */
const minuteOf = (text: string) => Number(text.split(':')[0]) * 60 + Number(text.split(':')[1]);

/** Lage eines Zeitraums im Balken, in Minuten ab BAR_FROM; null, wenn er außerhalb liegt */
export function barSpan(period: Period, last: boolean): { x: number; width: number } | null {
  const from = Math.max(BAR_FROM, minuteOf(period.start));
  // Der letzte Zeitraum endet um Mitternacht („0:00“ des nächsten Tags)
  const to = Math.min(BAR_TO, last ? 24 * 60 : minuteOf(period.end));
  return to > from ? { x: from - BAR_FROM, width: to - from } : null;
}

/** Zeichen je Zustand für Legende und Liste: Form und Höhe unterscheiden, nicht nur die Farbe */
function Mark({ state }: { state: SunState }) {
  return (
    <svg aria-hidden="true" width="18" height="14" viewBox="0 0 18 14" className="inline-block shrink-0 align-[-2px]">
      {state === SUN ? <rect x="0" y="0" width="18" height="14" rx="2" className="fill-sun" /> : null}
      {state === TREES ? (
        <>
          <rect x="0.75" y="0.75" width="16.5" height="12.5" rx="2" fill="none" strokeWidth="1.5" className="stroke-sun" />
          <path d="M1 9l8-8M5 13l12-12M11 13l6-6" fill="none" strokeWidth="1.5" className="stroke-sun" />
        </>
      ) : null}
      {state === SHADE ? <rect x="0" y="9" width="18" height="5" rx="1" className="fill-panel-soft" /> : null}
    </svg>
  );
}

/**
 * Balken über den Tag von 4 bis 22 Uhr. Sonne: volle Höhe, gefüllt. Hinter Bäumen: volle Höhe, schraffiert. Schatten:
 * flacher Streifen. Nacht: leer. Ein Strich zeigt die Uhrzeit des Reglers.
 */
function Bar({ list, minute, label }: { list: readonly Period[]; minute: number; label: string }) {
  const hatch = useId();
  return (
    <div className="mt-3">
      <svg role="img" aria-label={label} viewBox={`0 0 ${BAR_TO - BAR_FROM} 44`} preserveAspectRatio="none" className="block h-11 w-full rounded-md bg-panel-raise" data-testid="sonnenbalken">
        <defs>
          <pattern id={hatch} width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="6" height="14" className="fill-sun" />
          </pattern>
        </defs>
        {list.map((period, index) => {
          const span = barSpan(period, index === list.length - 1);
          if (span === null || period.state === NIGHT) {
            return null;
          }
          return period.state === SHADE ? (
            <rect key={period.from} data-state="shade" x={span.x} y="32" width={span.width} height="12" className="fill-panel-soft" />
          ) : period.state === TREES ? (
            <g key={period.from} data-state="trees">
              <rect x={span.x} y="0" width={span.width} height="44" fill={`url(#${hatch})`} />
              <rect x={span.x} y="0" width={span.width} height="3" className="fill-sun" />
            </g>
          ) : (
            <rect key={period.from} data-state="sun" x={span.x} y="0" width={span.width} height="44" className="fill-sun" />
          );
        })}
        <rect x={minute - BAR_FROM - 2} y="0" width="4" height="44" className="fill-panel-ink" stroke="var(--color-panel)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      </svg>
      <div aria-hidden="true" className="relative h-4 text-[11px] text-panel-soft">
        {HOURS.map((hour) => (
          <span key={hour} className="absolute -translate-x-1/2" style={{ left: `${((hour * 60 - BAR_FROM) / (BAR_TO - BAR_FROM)) * 100}%` }}>
            {hour}
          </span>
        ))}
      </div>
    </div>
  );
}

export interface SunFeatureProps {
  /** Die gewählte Stelle; null, solange noch keine angetippt ist */
  spot: Spot | null;
  now: Date;
  cardRef?: Ref<HTMLElement> | undefined;
  /** Die Bühne der Stadt: Dort steht oben „Vorschau: …“ */
  bannerHost: HTMLElement | null;
  onClose: () => void;
  /** Zurück zur Karte, aus der die Frage kam; null ohne */
  onBack: (() => void) | null;
  backLabel?: string;
  /** Licht und Schatten der Stadt zu diesem Zeitpunkt zeigen; null: wieder jetzt */
  onPreview: (time: Date | null) => void;
  /** Die Stelle in der Bildmitte wählen (Tastatur, Screenreader) */
  onCentre: () => void;
  /** Nur für Tests: Ersatz für den Worker */
  createWorker?: () => SunWorkerLike;
}

/**
 * „Wann habe ich Sonne?“ als eigenes Paket (React.lazy in HomePage): Karte, Rechnung im Worker und Vorschau des Lichts
 * laden erst mit dem ersten Öffnen. Erst die Stelle antippen, dann stehen ein Satz, der Balken über den Tag, die Wahl
 * des Tags und der Regler der Uhrzeit da. Die Stelle bleibt im Zustand der Seite: nicht gespeichert, nicht gesendet.
 */
export function SunFeature({ spot, now, cardRef, bannerHost, onClose, onBack, backLabel = 'Zurück', onPreview, onCentre, createWorker = createSunWorker }: SunFeatureProps) {
  const [choice, setChoice] = useState<Choice>('today');
  const today = berlinClock(now).date;
  const [custom, setCustom] = useState<CivilDate>(today);
  // null: jetzt (nur heute); sonst die Minute des Reglers
  const [minute, setMinute] = useState<number | null>(null);
  const [answer, setAnswer] = useState<{ key: string; result: SunResult | 'error' } | null>(null);
  const client = useRef<SunClient | null>(null);
  const slider = useId();

  const date: CivilDate = choice === 'today' ? today : choice === 'june' ? { year: today.year, month: 6, day: 21 } : choice === 'december' ? { year: today.year, month: 12, day: 21 } : custom;
  const day = dateKey(date);
  const key = spot === null ? null : `${spot.x} ${spot.y} ${spot.z} ${spot.kind} ${day}`;

  useEffect(
    () => () => {
      client.current?.dispose();
      client.current = null;
    },
    [],
  );

  useEffect(() => {
    if (spot === null || key === null) {
      return undefined;
    }
    let current = true;
    client.current ??= new SunClient(createWorker);
    const home = loadHome();
    client.current
      .day(spot, date, { terrain: import.meta.env['VITE_TERRAIN'] !== '0', turned: turnedRoofs(home, loadHomeSettings().roofTurned) })
      .then((result) => current && setAnswer({ key, result }))
      .catch(() => current && setAnswer({ key, result: 'error' }));
    return () => {
      current = false;
    };
    // key trägt Stelle und Tag
  }, [key]);

  // Vorschau: sobald ein anderer Tag gewählt oder der Regler bewegt ist; heute ohne Regler bleibt es jetzt
  const shownMinute = minute ?? sliderMinute(now);
  const previewing = spot !== null && (choice !== 'today' || minute !== null);
  const previewAt = previewing ? berlinInstant(date, shownMinute, new Date(0)).getTime() : null;
  useEffect(() => {
    onPreview(previewAt === null ? null : new Date(previewAt));
  }, [previewAt]);
  useEffect(() => () => onPreview(null), []);

  const choose = (next: Choice) => {
    setChoice(next);
    // Ein anderer Tag zeigt sein Licht zur Uhrzeit des Reglers; die bleibt dann stehen
    setMinute((previous) => (next === 'today' ? previous : (previous ?? sliderMinute(now))));
  };
  const backToNow = () => {
    setChoice('today');
    setMinute(null);
  };

  const result = answer !== null && answer.key === key && answer.result !== 'error' ? answer.result : null;
  const failed = answer !== null && answer.key === key && answer.result === 'error';
  const list = useMemo(() => (result === null ? [] : periods(result)), [result]);
  const lit = list.filter((period) => period.state !== NIGHT);
  const when = choice === 'today' ? 'Heute' : `Am ${dayText(date)}`;
  const timeText = `${clock(berlinInstant(date, shownMinute, new Date(0)).getTime())} Uhr`;

  const banner =
    previewAt === null || bannerHost === null
      ? null
      : createPortal(
          <div
            role="status"
            data-block=""
            data-testid="vorschau"
            // Telefon: mittig unter dem Kopf. Desktop: oben in der Lücke zwischen Kopf (bis 392 px) und Knöpfen (ab 262 px
            // vor dem rechten Rand); ist das Fenster dafür zu schmal (unter 1100 px), rechts unter den Knöpfen, neben der Karte
            className="absolute z-30 flex items-center gap-1 rounded-xl border-2 border-sun bg-panel py-0.5 pl-3.5 pr-1 font-bold text-panel-ink group-data-[pure=true]:hidden max-sm:left-1/2 max-sm:top-[var(--below-head,78px)] max-sm:w-max max-sm:max-w-[calc(100vw-1rem)] max-sm:-translate-x-1/2 max-sm:text-sm sm:right-4 sm:top-[124px] sm:max-w-[calc(100vw-424px)] sm:gap-2 sm:pl-[18px] sm:pr-2 min-[1100px]:left-[calc(50%+65px)] min-[1100px]:right-auto min-[1100px]:top-4 min-[1100px]:w-max min-[1100px]:max-w-none min-[1100px]:-translate-x-1/2"
          >
            <span>
              Vorschau: {dayText(date)}, {timeText}
            </span>
            <button type="button" className="min-h-11 px-2.5 text-lime underline underline-offset-2" onClick={backToNow}>
              Zurück zu jetzt
            </button>
          </div>,
          bannerHost,
        );

  return (
    <StageCard
      cardRef={cardRef}
      label="Wann habe ich Sonne?"
      title="Wann habe ich Sonne?"
      subtitle={spot === null ? 'Erst die Stelle wählen' : `Stelle ${SPOT_LABEL[spot.kind]} · Tippen wählt eine andere`}
      closeLabel="Sonne schließen"
      onClose={onClose}
      onEscape={onBack ?? onClose}
      onBack={onBack}
      backLabel={backLabel}
      tall
    >
      {banner}
      {onBack === null ? null : (
        <button type="button" className="min-h-11 text-sm font-bold text-lime max-sm:hidden" onClick={onBack}>
          {backLabel}
        </button>
      )}
      {spot === null ? (
        <div className="mt-2">
          <p className="font-display text-lg font-semibold">Tippen Sie auf die Stelle.</p>
          <p className="mt-1 text-sm text-panel-soft">Boden, Wand oder Dach: Terrasse, Fenster, Spielplatz oder Bank. Ein gelber Punkt markiert sie.</p>
        </div>
      ) : (
        <div className="mt-2">
          {/* data-…: für Tests und Messungen (Kacheln, Dauer von Laden und Rechnen in ms) */}
          <p
            role="status"
            className="font-display text-lg font-semibold leading-snug"
            data-testid="sonnensatz"
            data-tiles={result?.tiles}
            data-load-ms={result === null ? undefined : Math.round(result.loadMs)}
            data-compute-ms={result === null ? undefined : Math.round(result.computeMs * 10) / 10}
          >
            {failed ? 'Die Rechnung ist gerade nicht möglich. Bitte später noch einmal versuchen.' : result === null ? 'Rechne …' : sentence(result, when)}
          </p>
          {result === null ? null : (
            <>
              <Bar
                list={list}
                minute={shownMinute}
                label={`Balken von 4 bis 22 Uhr. ${lit.length === 0 ? 'Die Sonne geht nicht auf.' : lit.map((period) => `${period.start} bis ${period.end} Uhr ${STATE_LABEL[period.state]}`).join(', ')}`}
              />
              <div className="mt-1 flex items-baseline justify-between gap-2 text-sm">
                <label htmlFor={slider}>Licht und Schatten um</label>
                <output htmlFor={slider} className="font-bold tabular-nums" data-testid="sonnenzeit">
                  {timeText}: {STATE_LABEL[stateAt(result, date, shownMinute)]}
                </output>
              </div>
              <input
                id={slider}
                type="range"
                min={BAR_FROM}
                max={BAR_TO - SLOT_MINUTES}
                step={SLOT_MINUTES}
                value={shownMinute}
                aria-valuetext={`${timeText}, ${STATE_LABEL[stateAt(result, date, shownMinute)]}`}
                className="block h-11 w-full accent-[var(--color-sun)]"
                onChange={(event) => setMinute(Number(event.target.value))}
              />
              <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-panel-soft">
                {([SUN, TREES, SHADE] as const).map((state) => (
                  <span key={state} className="inline-flex items-center gap-1">
                    <Mark state={state} /> {STATE_LABEL[state]}
                  </span>
                ))}
              </p>
            </>
          )}
          <div role="group" aria-label="Welcher Tag" className="mt-3 grid grid-cols-2 gap-2">
            {(
              [
                ['today', 'Heute'],
                ['june', '21. Juni'],
                ['december', '21. Dezember'],
                ['custom', 'Tag wählen'],
              ] as const
            ).map(([value, text]) => (
              <button key={value} type="button" aria-pressed={choice === value} className={DAY} onClick={() => choose(value)}>
                {text}
              </button>
            ))}
          </div>
          {choice === 'custom' ? (
            <label className="mt-2 flex items-center justify-between gap-2 text-sm">
              Datum
              <input
                type="date"
                value={dateKey(custom)}
                className="min-h-11 rounded-xl border border-panel-line bg-panel-field px-3 text-panel-ink [color-scheme:dark]"
                onChange={(event) => {
                  const [year, month, dayOfMonth] = event.target.value.split('-').map(Number);
                  if (year !== undefined && month !== undefined && dayOfMonth !== undefined && year > 0) {
                    setCustom({ year, month, day: dayOfMonth });
                  }
                }}
              />
            </label>
          ) : null}
          {lit.length === 0 ? null : (
            <details className="mt-2 text-sm">
              <summary className="min-h-11 cursor-pointer content-center font-bold text-lime">Zeiten einzeln</summary>
              <ul className="tabular-nums" data-testid="sonnenzeiten">
                {lit.map((period) => (
                  <li key={period.from} className="flex items-center gap-2 py-0.5">
                    <Mark state={period.state} />
                    <span>
                      {period.start} bis {period.end} Uhr: {STATE_LABEL[period.state]}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          )}
          {result?.edge === true ? (
            <p className="mt-2 text-sm" data-testid="stadtrand">
              Am Rand der Stadt: Was dahinter steht, kennt die Seite nicht. Bei tiefer Sonne kann dort etwas Schatten werfen.
            </p>
          ) : null}
        </div>
      )}
      <button type="button" className="mt-2 min-h-11 w-full rounded-xl border border-panel-line px-3 text-sm font-bold hover:bg-panel-raise" onClick={onCentre}>
        Stelle in der Bildmitte wählen
      </button>
      <p className="mt-2 text-xs text-panel-soft">
        {spot === null ? 'Mit der Tastatur: die Stadt verschieben, dann gilt die Bildmitte. ' : null}
        Bei freiem Himmel. Berechnet aus Gebäuden, Gelände und Bäumen, auf einige Minuten genau. Balkone, Zäune, Markisen und Bäume unter etwa 5,5 m kennt die Seite nicht. Die Stelle bleibt in
        diesem Browser.{' '}
        <a className={LINK} href="/methodik#sonne">
          Was ist echt?
        </a>
      </p>
    </StageCard>
  );
}

export default SunFeature;
