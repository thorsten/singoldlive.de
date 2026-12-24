import { addDays, berlinClock, weekdayOf } from './berlinTime';
import { holidayName } from './holidays';
import { daySpans, isUnknownHoliday, type DaySpan } from './schedule';
import { cachedParse, clockTime, EARLY_FROM, WEEKDAY_NAMES, type HoursState } from './state';

/** '08:00' → '8:00' for running text; tables keep 'HH:MM'. */
export function shortTime(time: string): string {
  return time.replace(/^0(\d)/, '$1');
}

/** '18:00' → '18 Uhr', '09:30' → '9:30 Uhr'. */
function hourText(time: string): string {
  const short = shortTime(time);
  return `${short.endsWith(':00') ? short.slice(0, -3) : short} Uhr`;
}

const UNKNOWN_LABELS: Record<Extract<HoursState, { kind: 'unknown' }>['reason'], string> = {
  missing: 'Zeiten unbekannt',
  unparsed: 'Zeiten unbekannt',
  holiday: 'Heute ist Feiertag, bitte nachfragen',
  early: 'kann heute früher schließen',
  openEnd: 'Ende der Öffnungszeit unbekannt',
};

const WHEN_LABELS = { today: 'heute', tomorrow: 'morgen' } as const;

/** German one-liner for a state. */
export function stateLabel(state: HoursState): string {
  switch (state.kind) {
    case 'open':
      if (state.openEnd && state.since !== null) return `offen ab ${hourText(state.since)}`;
      if (state.until === null) return 'rund um die Uhr offen';
      return `offen bis ${shortTime(state.until)}`;
    case 'closing':
      return `schließt bald, um ${shortTime(state.until)}`;
    case 'closed': {
      if (state.next === null) return 'zu';
      const when = state.next.when === 'weekday' ? state.next.weekday : WHEN_LABELS[state.next.when];
      return `zu, öffnet ${when} um ${shortTime(state.next.time)}`;
    }
    case 'unknown':
      return UNKNOWN_LABELS[state.reason];
  }
}

export interface WeekRow {
  /** 'Mo' … 'So'. */
  readonly day: string;
  /** 'Montag' … 'Sonntag'. */
  readonly label: string;
  /** '08:00–12:00, 14:00–18:00', 'ab 18:00', 'zu', 'rund um die Uhr' or 'bitte nachfragen'. */
  readonly times: string;
  /** Name of the holiday or „kann früher schließen“ (24 and 31 December). */
  readonly note: string | null;
  readonly today: boolean;
}

/** Joins overlapping or repeated spans (`Mo,Fr 08:30-12:30, Fr 08:30-12:30`), input sorted by start. */
function mergeSpans(spans: readonly DaySpan[]): DaySpan[] {
  const merged: DaySpan[] = [];
  for (const span of spans) {
    const last = merged[merged.length - 1];
    if (last !== undefined && span.start <= last.end) {
      merged[merged.length - 1] = span.end > last.end ? { ...last, end: span.end, openEnd: span.openEnd } : last;
    } else {
      merged.push(span);
    }
  }
  return merged;
}

/** Monday to Sunday of the current week in Berlin; null if the value is missing or not understood. */
export function weekRows(text: string | null, now: Date): WeekRow[] | null {
  if (text === null) return null;
  const parsed = cachedParse(text);
  if (parsed === null) return null;
  const today = berlinClock(now).date;
  const monday = addDays(today, -weekdayOf(today));
  return WEEKDAY_NAMES.map((label, index) => {
    const date = addDays(monday, index);
    const holiday = holidayName(date);
    const row = { day: label.slice(0, 2), label, today: index === weekdayOf(today) };
    if (parsed.kind === 'always') return { ...row, times: 'rund um die Uhr', note: holiday };
    if (isUnknownHoliday(parsed, date)) return { ...row, times: 'bitte nachfragen', note: holiday };
    const own = mergeSpans(daySpans(parsed.rules, date).filter((span) => !span.fromPrevious));
    const times =
      own.length === 0
        ? 'zu'
        : own.map((span) => (span.openEnd ? `ab ${clockTime(span.start)}` : `${clockTime(span.start)}–${clockTime(span.end, true)}`)).join(', ');
    const early = date.month === 12 && (date.day === 24 || date.day === 31) && own.some((span) => span.end > EARLY_FROM);
    return { ...row, times, note: early ? 'kann früher schließen' : holiday };
  });
}

