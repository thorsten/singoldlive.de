import { addDays, dateKey, type CivilDate } from './berlinTime';

/** Easter Sunday (Gregorian calendar, anonymous algorithm after Meeus/Jones/Butcher). */
export function easterSunday(year: number): CivilDate {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return { year, month, day };
}

/**
 * Public holidays in Bayern as they apply in Schwabmünchen: with Mariä Himmelfahrt (predominantly Catholic
 * municipality), without Augsburger Friedensfest (only the city of Augsburg) and without Buß- und Bettag
 * (school holiday only). Key 'YYYY-MM-DD', value the German name.
 */
export function bavarianHolidays(year: number): Map<string, string> {
  const easter = easterSunday(year);
  const fixed = (month: number, day: number): CivilDate => ({ year, month, day });
  const list: [CivilDate, string][] = [
    [fixed(1, 1), 'Neujahr'],
    [fixed(1, 6), 'Heilige Drei Könige'],
    [addDays(easter, -2), 'Karfreitag'],
    [addDays(easter, 1), 'Ostermontag'],
    [fixed(5, 1), 'Tag der Arbeit'],
    [addDays(easter, 39), 'Christi Himmelfahrt'],
    [addDays(easter, 50), 'Pfingstmontag'],
    [addDays(easter, 60), 'Fronleichnam'],
    [fixed(8, 15), 'Mariä Himmelfahrt'],
    [fixed(10, 3), 'Tag der Deutschen Einheit'],
    [fixed(11, 1), 'Allerheiligen'],
    [fixed(12, 25), '1. Weihnachtstag'],
    [fixed(12, 26), '2. Weihnachtstag'],
  ];
  return new Map(list.map(([date, name]) => [dateKey(date), name]));
}

const cache = new Map<number, Map<string, string>>();

/** Name of the holiday on that date, or null. */
export function holidayName(date: CivilDate): string | null {
  let holidays = cache.get(date.year);
  if (holidays === undefined) {
    holidays = bavarianHolidays(date.year);
    cache.set(date.year, holidays);
  }
  return holidays.get(dateKey(date)) ?? null;
}
