import { addDays, weekdayOf, type CivilDate } from './berlinTime';
import { holidayName } from './holidays';
import type { HoursRule, ParsedHours } from './parse';

export const DAY = 1440;

/** One span on a calendar day in minutes since midnight. */
export interface DaySpan {
  readonly start: number;
  /** Own spans may end after 1440 (over midnight); spans carried over from the day before end at most at 1440. */
  readonly end: number;
  readonly openEnd: boolean;
  /** Part after midnight of a span of the day before. */
  readonly fromPrevious: boolean;
}

function matches(rule: HoursRule, date: CivilDate): boolean {
  if (rule.months !== null && !rule.months.includes(date.month)) return false;
  if (rule.weekdays === null && !rule.holiday) return true;
  if (rule.weekdays?.includes(weekdayOf(date)) === true) return true;
  return rule.holiday && holidayName(date) !== null;
}

interface RuleSpan extends DaySpan {
  readonly rule: number;
}

function resolve(rules: readonly HoursRule[], date: CivilDate, withPrevious: boolean): RuleSpan[] {
  const carried = withPrevious ? resolve(rules, addDays(date, -1), false).filter((span) => span.end > DAY) : [];
  let spans: RuleSpan[] = [];
  rules.forEach((rule, index) => {
    if (matches(rule, date)) {
      const own = rule.times.map((time) => ({ ...time, fromPrevious: false, rule: index }));
      spans = rule.additional && own.length > 0 ? [...spans, ...own] : own;
    }
    for (const span of carried) {
      if (span.rule === index) spans.push({ start: 0, end: span.end - DAY, openEnd: false, fromPrevious: true, rule: index });
    }
  });
  return spans;
}

/**
 * Spans of one calendar day. A rule after `;` replaces everything the day had so far, a rule after `,` adds;
 * `off` closes the day in both cases. The part after midnight of a span that survives on the day before belongs to
 * the next day and is added there at the position of its rule, so a later `;` rule for that day replaces it.
 */
export function daySpans(rules: readonly HoursRule[], date: CivilDate): DaySpan[] {
  return resolve(rules, date, true)
    .map(({ rule: _rule, ...span }) => span)
    .sort((a, b) => a.start - b.start || a.end - b.end);
}

/** The day falls on a holiday for which the value has no own `PH` rule: then nothing is known. */
export function isUnknownHoliday(parsed: ParsedHours, date: CivilDate): boolean {
  return parsed.kind === 'rules' && !parsed.hasHolidayRule && holidayName(date) !== null;
}
