import { addDays, berlinClock, berlinInstant, weekdayOf, type CivilDate } from './berlinTime';
import { parseHours, type ParsedHours } from './parse';
import { DAY, daySpans, isUnknownHoliday } from './schedule';

export type UnknownReason = 'missing' | 'unparsed' | 'holiday' | 'early' | 'openEnd';

export type HoursState =
  /** `until` null: around the clock or open end (`openEnd`). Times as 'HH:MM'. */
  | { readonly kind: 'open'; readonly until: string | null; readonly openEnd: boolean; readonly since: string | null }
  | { readonly kind: 'closing'; readonly until: string }
  | {
      readonly kind: 'closed';
      readonly next: { readonly when: 'today' | 'tomorrow' | 'weekday'; readonly weekday: string; readonly time: string } | null;
    }
  | { readonly kind: 'unknown'; readonly reason: UnknownReason; readonly text: string | null };

export const WEEKDAY_NAMES = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];

/** Minutes before closing that count as „schließt bald“. */
export const CLOSING_SOON = 30;
/** After an open end (`18:00+`) the night until this time of the next day is unknown. */
export const OPEN_END_NIGHT = 6 * 60;
/** From this time on 24 and 31 December an opening may end early. */
export const EARLY_FROM = 12 * 60;
const LOOK_AHEAD_DAYS = 7;
const FIRST_DAY = -1;
const LAST_DAY = LOOK_AHEAD_DAYS + 1;

interface Segment {
  start: number;
  end: number;
  openEnd: boolean;
}

/** Times relative to midnight of `today` in wall minutes, from the day before to eight days ahead. */
interface Timeline {
  readonly open: readonly Segment[];
  readonly holiday: readonly Segment[];
  readonly openEndNight: readonly Segment[];
  readonly early: readonly Segment[];
}

function buildTimeline(parsed: ParsedHours, today: CivilDate): Timeline {
  const open: Segment[] = [];
  const holiday: Segment[] = [];
  const openEndNight: Segment[] = [];
  const early: Segment[] = [];
  if (parsed.kind === 'always') {
    return { open: [{ start: FIRST_DAY * DAY, end: (LAST_DAY + 1) * DAY, openEnd: false }], holiday, openEndNight, early };
  }
  for (let offset = FIRST_DAY; offset <= LAST_DAY; offset += 1) {
    const date = addDays(today, offset);
    const base = offset * DAY;
    if (date.month === 12 && (date.day === 24 || date.day === 31)) early.push({ start: base + EARLY_FROM, end: base + DAY, openEnd: false });
    if (isUnknownHoliday(parsed, date)) {
      holiday.push({ start: base, end: base + DAY, openEnd: false });
      continue;
    }
    const previousUnknown = isUnknownHoliday(parsed, addDays(date, -1));
    for (const span of daySpans(parsed.rules, date)) {
      const segment = { start: base + span.start, end: base + Math.min(span.end, DAY), openEnd: span.openEnd };
      if (span.fromPrevious && previousUnknown) holiday.push(segment);
      else open.push(segment);
      if (span.openEnd) openEndNight.push({ start: base + DAY, end: base + DAY + OPEN_END_NIGHT, openEnd: false });
    }
  }
  return { open: mergeRuns(open), holiday, openEndNight, early };
}

function mergeRuns(segments: Segment[]): Segment[] {
  const runs: Segment[] = [];
  for (const segment of [...segments].sort((a, b) => a.start - b.start)) {
    const last = runs[runs.length - 1];
    if (last !== undefined && segment.start <= last.end) {
      if (segment.end >= last.end) {
        last.openEnd = segment.end > last.end ? segment.openEnd : last.openEnd || segment.openEnd;
        last.end = segment.end;
      }
    } else {
      runs.push({ ...segment });
    }
  }
  return runs;
}

const contains = (segment: Segment, minute: number): boolean => segment.start <= minute && minute < segment.end;

/** 'HH:MM' of a wall minute; midnight at the end of a span is '24:00'. */
export function clockTime(minute: number, isEnd = false): string {
  const inDay = ((minute % DAY) + DAY) % DAY;
  const value = isEnd && inDay === 0 ? DAY : inDay;
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
}

const parseCache = new Map<string, ParsedHours | null>();

/** Cached `parseHours`, the UI asks every minute. */
export function cachedParse(text: string): ParsedHours | null {
  if (!parseCache.has(text)) {
    if (parseCache.size > 1000) parseCache.clear();
    parseCache.set(text, parseHours(text));
  }
  return parseCache.get(text) ?? null;
}

/** State of an `opening_hours` value at `now`, always in Europe/Berlin. */
export function hoursState(text: string | null, now: Date): HoursState {
  if (text === null || text.trim() === '') return { kind: 'unknown', reason: 'missing', text: null };
  const parsed = cachedParse(text);
  if (parsed === null) return { kind: 'unknown', reason: 'unparsed', text };
  const clock = berlinClock(now);
  const timeline = buildTimeline(parsed, clock.date);
  const minute = clock.minute;

  const run = timeline.open.find((segment) => contains(segment, minute));
  if (run !== undefined) {
    if (parsed.kind === 'always') return { kind: 'open', until: null, openEnd: false, since: null };
    if (timeline.early.some((window) => minute >= window.start && run.start < window.end)) {
      return { kind: 'unknown', reason: 'early', text };
    }
    const since = run.start > FIRST_DAY * DAY ? clockTime(run.start) : null;
    if (run.openEnd) return { kind: 'open', until: null, openEnd: true, since };
    if (run.end >= (LAST_DAY + 1) * DAY) return { kind: 'open', until: null, openEnd: false, since };
    const until = clockTime(run.end, true);
    const endDay = Math.floor((run.end - 1) / DAY);
    const end = berlinInstant(addDays(clock.date, endDay), run.end - endDay * DAY, now);
    if (end.getTime() - now.getTime() <= CLOSING_SOON * 60_000) return { kind: 'closing', until };
    return { kind: 'open', until, openEnd: false, since };
  }
  if (timeline.holiday.some((segment) => contains(segment, minute))) return { kind: 'unknown', reason: 'holiday', text };
  if (timeline.openEndNight.some((segment) => contains(segment, minute))) return { kind: 'unknown', reason: 'openEnd', text };

  // Openings that start in the afternoon of 24 or 31 December are uncertain and are not announced.
  const next = timeline.open.find(
    (segment) =>
      segment.start > minute &&
      segment.start <= minute + LOOK_AHEAD_DAYS * DAY &&
      !timeline.early.some((window) => contains(window, segment.start)),
  );
  if (next === undefined) return { kind: 'closed', next: null };
  const offset = Math.floor(next.start / DAY);
  const weekday = WEEKDAY_NAMES[weekdayOf(addDays(clock.date, offset))] ?? '';
  return {
    kind: 'closed',
    next: { when: offset === 0 ? 'today' : offset === 1 ? 'tomorrow' : 'weekday', weekday, time: clockTime(next.start) },
  };
}

export function isOpenState(state: HoursState): boolean {
  return state.kind === 'open' || state.kind === 'closing';
}
