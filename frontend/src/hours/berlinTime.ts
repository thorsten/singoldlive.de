/** Calendar date without time zone. */
export interface CivilDate {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

/** Wall clock in Europe/Berlin at one instant. */
export interface BerlinClock {
  readonly date: CivilDate;
  /** Minutes since local midnight. */
  readonly minute: number;
  /** Offset to UTC in minutes (60 in winter, 120 in summer). */
  readonly offset: number;
}

const formatter = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Europe/Berlin',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  hourCycle: 'h23',
});

const MINUTE = 60_000;

/** Wall clock in Europe/Berlin, independent of the time zone of the process. */
export function berlinClock(now: Date): BerlinClock {
  const parts: Record<string, number> = {};
  for (const part of formatter.formatToParts(now)) {
    if (part.type !== 'literal') parts[part.type] = Number(part.value);
  }
  const year = parts.year ?? 0;
  const month = parts.month ?? 0;
  const day = parts.day ?? 0;
  const hour = (parts.hour ?? 0) % 24;
  const minute = parts.minute ?? 0;
  const wallAsUtc = Date.UTC(year, month - 1, day, hour, minute);
  const offset = Math.round((wallAsUtc - Math.floor(now.getTime() / MINUTE) * MINUTE) / MINUTE);
  return { date: { year, month, day }, minute: hour * 60 + minute, offset };
}

/** Instant of a Berlin wall time; in the doubled autumn hour the first one at or after `notBefore`. */
export function berlinInstant(date: CivilDate, minute: number, notBefore: Date): Date {
  const wallAsUtc = Date.UTC(date.year, date.month - 1, date.day, 0, minute);
  const candidates = [120, 60]
    .map((offset) => wallAsUtc - offset * MINUTE)
    .filter((time) => berlinClock(new Date(time)).offset * MINUTE === wallAsUtc - time);
  // A wall time in the spring gap does not exist; it is read as the same time in winter offset.
  const later = candidates.find((time) => time >= notBefore.getTime());
  return new Date(later ?? candidates[candidates.length - 1] ?? wallAsUtc - 60 * MINUTE);
}

export function addDays(date: CivilDate, days: number): CivilDate {
  const shifted = new Date(Date.UTC(date.year, date.month - 1, date.day + days));
  return { year: shifted.getUTCFullYear(), month: shifted.getUTCMonth() + 1, day: shifted.getUTCDate() };
}

/** 0 = Monday … 6 = Sunday. */
export function weekdayOf(date: CivilDate): number {
  return (new Date(Date.UTC(date.year, date.month - 1, date.day)).getUTCDay() + 6) % 7;
}

/** 'YYYY-MM-DD'. */
export function dateKey(date: CivilDate): string {
  return `${String(date.year).padStart(4, '0')}-${String(date.month).padStart(2, '0')}-${String(date.day).padStart(2, '0')}`;
}
