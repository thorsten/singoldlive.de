/**
 * Aus den Abschnitten eines Tags (day.ts) wird, was die Karte zeigt: Zeiträume, Summen und der eine Satz zuerst. Rein;
 * Uhrzeiten in Europe/Berlin.
 */
import { berlinClock, type CivilDate } from '../../hours/berlinTime';
import { NIGHT, SHADE, SLOT_MINUTES, SUN, TREES, type SunDay, type SunState } from './day';

const SLOT_MS = SLOT_MINUTES * 60_000;

export interface Period {
  state: SunState;
  /** Erster Abschnitt und der erste danach */
  from: number;
  to: number;
  /** Uhrzeit in Berlin, „10:20“ */
  start: string;
  end: string;
  minutes: number;
}

/** Uhrzeit in Berlin zu einem Zeitpunkt, ohne führende Null der Stunde: „7:05“ */
export function clock(time: number): string {
  const { minute } = berlinClock(new Date(time));
  return `${Math.floor(minute / 60)}:${String(minute % 60).padStart(2, '0')}`;
}

/** Zusammenhängende Zeiträume gleichen Zustands, der Reihe nach */
export function periods(day: SunDay): Period[] {
  const result: Period[] = [];
  let from = 0;
  for (let k = 1; k <= day.slots.length; k++) {
    if (k === day.slots.length || day.slots[k] !== day.slots[from]) {
      result.push({
        state: day.slots[from] as SunState,
        from,
        to: k,
        start: clock(day.start + from * SLOT_MS),
        end: clock(day.start + k * SLOT_MS),
        minutes: (k - from) * SLOT_MINUTES,
      });
      from = k;
    }
  }
  return result;
}

/** Minuten je Zustand */
export function totals(day: SunDay): { sun: number; trees: number; shade: number } {
  let sun = 0;
  let trees = 0;
  let shade = 0;
  for (const state of day.slots) {
    sun += state === SUN ? SLOT_MINUTES : 0;
    trees += state === TREES ? SLOT_MINUTES : 0;
    shade += state === SHADE ? SLOT_MINUTES : 0;
  }
  return { sun, trees, shade };
}

/** „3 Stunden 45 Minuten“, „1 Stunde“, „5 Minuten“ */
export function durationText(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const parts = [hours === 0 ? null : `${hours} ${hours === 1 ? 'Stunde' : 'Stunden'}`, rest === 0 && hours > 0 ? null : `${rest} ${rest === 1 ? 'Minute' : 'Minuten'}`];
  return parts.filter((part) => part !== null).join(' ');
}

const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

/** „21. Juni“ */
export function dayText(date: CivilDate): string {
  return `${date.day}. ${MONTHS[date.month - 1] ?? ''}`;
}

/** Name des Zustands, wie er in Balken, Liste und Legende steht */
export const STATE_LABEL: Record<SunState, string> = { [NIGHT]: 'Nacht', [SUN]: 'Sonne', [TREES]: 'hinter Bäumen', [SHADE]: 'Schatten' };

/** Mehr Zeiträume zählt der Satz nicht einzeln auf */
const LISTED = 3;

/**
 * Der eine Satz zuerst: „Heute Sonne von 10:20 bis 14:05 Uhr, zusammen 3 Stunden 45 Minuten.“ Mehrere Zeiträume stehen
 * mit „und“, mehr als drei als „zwischen … und … mit Unterbrechungen“. Zeit hinter Bäumen steht als eigener Satz
 * dahinter und zählt nicht zur Sonne. when: „Heute“ oder „Am 21. Juni“.
 */
export function sentence(day: SunDay, when: string): string {
  const sunny = periods(day).filter((period) => period.state === SUN);
  const { sun, trees } = totals(day);
  const behind = trees === 0 ? '' : ` Dazu ${durationText(trees)} hinter Bäumen.`;
  const first = sunny[0];
  const last = sunny[sunny.length - 1];
  if (first === undefined || last === undefined) {
    return trees === 0 ? `${when} keine direkte Sonne an dieser Stelle.` : `${when} keine freie Sonne an dieser Stelle, aber ${durationText(trees)} hinter Bäumen.`;
  }
  const spans =
    sunny.length > LISTED
      ? `zwischen ${first.start} und ${last.end} Uhr mit Unterbrechungen`
      : sunny
          .map((period) => `von ${period.start} bis ${period.end} Uhr`)
          .join(', ')
          .replace(/, (?=[^,]*$)/, ' und ');
  return `${when} Sonne ${spans}, zusammen ${durationText(sun)}.${behind}`;
}
