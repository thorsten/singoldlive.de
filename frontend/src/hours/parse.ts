/** One time span of a rule in minutes since midnight. `end` above 1440 runs over midnight into the next day. */
export interface TimeSpan {
  readonly start: number;
  readonly end: number;
  /** `18:00+`: open since `start`, end unknown; `end` is then 1440. */
  readonly openEnd: boolean;
}

export interface HoursRule {
  /** Months 1–12, null = every month. */
  readonly months: readonly number[] | null;
  /** Weekdays 0 = Monday … 6 = Sunday, null = no weekday selector. */
  readonly weekdays: readonly number[] | null;
  /** `PH` in the selector. */
  readonly holiday: boolean;
  /** Empty = `off`/`closed`. */
  readonly times: readonly TimeSpan[];
  /** Joined with `,` to the rule before: adds times instead of replacing them. */
  readonly additional: boolean;
}

export type ParsedHours =
  | { readonly kind: 'always' }
  | { readonly kind: 'rules'; readonly rules: readonly HoursRule[]; readonly hasHolidayRule: boolean };

type Token =
  | { readonly type: 'weekday'; readonly value: number }
  | { readonly type: 'month'; readonly value: number }
  | { readonly type: 'holiday' }
  | { readonly type: 'off' }
  | { readonly type: 'time'; readonly value: number }
  | { readonly type: '-' | ',' | ';' | ':' | '+' };

const WEEKDAYS = ['mo', 'tu', 'we', 'th', 'fr', 'sa', 'su'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAY = 1440;

function tokenize(text: string): Token[] | null {
  const tokens: Token[] = [];
  const pattern = /\s+|(\d{1,2}):(\d{2})|([A-Za-z]+)|([-,;:+])|(.)/gy;
  for (const match of text.matchAll(pattern)) {
    const [whole, hours, minutes, word, punctuation] = match;
    if (/^\s+$/.test(whole)) continue;
    if (hours !== undefined && minutes !== undefined) {
      const h = Number(hours);
      const m = Number(minutes);
      if (m > 59 || h > 24 || (h === 24 && m !== 0)) return null;
      tokens.push({ type: 'time', value: h * 60 + m });
    } else if (word !== undefined) {
      const lower = word.toLowerCase();
      const weekday = WEEKDAYS.indexOf(lower);
      const month = MONTHS.indexOf(lower);
      if (weekday >= 0) tokens.push({ type: 'weekday', value: weekday });
      else if (month >= 0) tokens.push({ type: 'month', value: month + 1 });
      else if (lower === 'ph') tokens.push({ type: 'holiday' });
      else if (lower === 'off' || lower === 'closed') tokens.push({ type: 'off' });
      else return null;
    } else if (punctuation === '-' || punctuation === ',' || punctuation === ';' || punctuation === ':' || punctuation === '+') {
      tokens.push({ type: punctuation });
    } else {
      // Quotes (comments), `|` (fallback), `/`, digits without colon and everything else are not understood.
      return null;
    }
  }
  return tokens;
}

/** Inclusive range that wraps around (Fr-Mo, Nov-Feb). */
function range(from: number, to: number, size: number): number[] {
  const values: number[] = [];
  for (let value = from; ; value = (value + 1) % size) {
    values.push(value);
    if (value === to) return values;
  }
}

class RuleParser {
  private position = 0;

  constructor(private readonly tokens: readonly Token[]) {}

  private peek(offset = 0): Token | undefined {
    return this.tokens[this.position + offset];
  }

  private take(): Token | undefined {
    const token = this.tokens[this.position];
    this.position += 1;
    return token;
  }

  parse(): HoursRule[] | null {
    const rules: HoursRule[] = [];
    let additional = false;
    for (;;) {
      const rule = this.rule(additional);
      if (rule === null) return null;
      rules.push(rule);
      const separator = this.take();
      if (separator === undefined) return rules;
      if (separator.type === ';') additional = false;
      else if (separator.type === ',') additional = true;
      else return null;
    }
  }

  private rule(additional: boolean): HoursRule | null {
    const months = this.peek()?.type === 'month' ? this.months() : null;
    if (months !== null && this.peek()?.type === ':') this.take();
    let weekdays: number[] | null = null;
    let holiday = false;
    const next = this.peek()?.type;
    if (next === 'weekday' || next === 'holiday') {
      const days = this.days();
      if (days === null) return null;
      weekdays = days.weekdays;
      holiday = days.holiday;
    }
    if (this.peek()?.type === 'off') {
      this.take();
      return { months, weekdays, holiday, times: [], additional };
    }
    const times = this.times();
    if (times === null) return null;
    return { months, weekdays, holiday, times, additional };
  }

  private months(): number[] {
    const values: number[] = [];
    for (;;) {
      const from = this.take();
      const to = this.peek(1);
      if (from?.type !== 'month') return values;
      if (this.peek()?.type === '-' && to?.type === 'month') {
        this.position += 2;
        values.push(...range(from.value - 1, to.value - 1, 12).map((value) => value + 1));
      } else {
        values.push(from.value);
      }
      if (this.peek()?.type !== ',' || this.peek(1)?.type !== 'month') return values;
      this.take();
    }
  }

  private days(): { weekdays: number[] | null; holiday: boolean } | null {
    const weekdays: number[] = [];
    let holiday = false;
    for (;;) {
      const from = this.take();
      if (from?.type === 'holiday') {
        holiday = true;
      } else if (from?.type === 'weekday') {
        if (this.peek()?.type === '-') {
          this.take();
          const to = this.take();
          if (to?.type !== 'weekday') return null;
          weekdays.push(...range(from.value, to.value, 7));
        } else {
          weekdays.push(from.value);
        }
      } else {
        return null;
      }
      const after = this.peek(1)?.type;
      if (this.peek()?.type !== ',' || (after !== 'weekday' && after !== 'holiday')) break;
      this.take();
    }
    return { weekdays: weekdays.length > 0 ? [...new Set(weekdays)].sort((a, b) => a - b) : null, holiday };
  }

  private times(): TimeSpan[] | null {
    const spans: TimeSpan[] = [];
    for (;;) {
      const from = this.take();
      if (from?.type !== 'time' || from.value >= DAY) return null;
      const separator = this.take();
      if (separator?.type === '+') {
        spans.push({ start: from.value, end: DAY, openEnd: true });
      } else {
        const to = this.take();
        if (separator?.type !== '-' || to?.type !== 'time' || to.value === from.value) return null;
        spans.push({ start: from.value, end: to.value < from.value ? to.value + DAY : to.value, openEnd: false });
      }
      if (this.peek()?.type !== ',' || this.peek(1)?.type !== 'time') return spans;
      this.take();
    }
  }
}

/**
 * Small parser for the common part of the OSM `opening_hours` syntax. Returns null for every value it does not
 * understand completely (comments, fallback `||`, school holidays, sunrise, week numbers …): no partial guessing.
 */
export function parseHours(text: string): ParsedHours | null {
  const value = text.trim();
  if (value === '24/7') return { kind: 'always' };
  const tokens = tokenize(value);
  if (tokens === null || tokens.length === 0) return null;
  const rules = new RuleParser(tokens).parse();
  // A value without any opening time (`Dec-Mar off`) says nothing about the rest of the year.
  if (rules === null || rules.every((rule) => rule.times.length === 0)) return null;
  return { kind: 'rules', rules, hasHolidayRule: rules.some((rule) => rule.holiday) };
}
