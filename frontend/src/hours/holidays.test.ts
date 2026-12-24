import { describe, expect, it } from 'vitest';
import { bavarianHolidays, easterSunday, holidayName } from './holidays';

describe('easterSunday', () => {
  it.each([
    [2024, 3, 31],
    [2025, 4, 20],
    [2026, 4, 5],
    [2027, 3, 28],
    [2028, 4, 16],
    [2038, 4, 25],
  ])('computes Easter %i', (year, month, day) => {
    expect(easterSunday(year)).toEqual({ year, month, day });
  });
});

describe('bavarianHolidays', () => {
  it('lists the 13 holidays of 2026 with Mariä Himmelfahrt', () => {
    expect([...bavarianHolidays(2026)]).toEqual([
      ['2026-01-01', 'Neujahr'],
      ['2026-01-06', 'Heilige Drei Könige'],
      ['2026-04-03', 'Karfreitag'],
      ['2026-04-06', 'Ostermontag'],
      ['2026-05-01', 'Tag der Arbeit'],
      ['2026-05-14', 'Christi Himmelfahrt'],
      ['2026-05-25', 'Pfingstmontag'],
      ['2026-06-04', 'Fronleichnam'],
      ['2026-08-15', 'Mariä Himmelfahrt'],
      ['2026-10-03', 'Tag der Deutschen Einheit'],
      ['2026-11-01', 'Allerheiligen'],
      ['2026-12-25', '1. Weihnachtstag'],
      ['2026-12-26', '2. Weihnachtstag'],
    ]);
  });

  it('computes the Easter-based holidays of 2027', () => {
    const holidays = bavarianHolidays(2027);
    expect(holidays.get('2027-03-26')).toBe('Karfreitag');
    expect(holidays.get('2027-03-29')).toBe('Ostermontag');
    expect(holidays.get('2027-05-06')).toBe('Christi Himmelfahrt');
    expect(holidays.get('2027-05-17')).toBe('Pfingstmontag');
    expect(holidays.get('2027-05-27')).toBe('Fronleichnam');
    expect(holidays.get('2027-08-15')).toBe('Mariä Himmelfahrt');
    expect(holidays.size).toBe(13);
  });

  it('does not count Buß- und Bettag, Augsburger Friedensfest, Easter Sunday or Whit Sunday', () => {
    expect(bavarianHolidays(2026).has('2026-11-18')).toBe(false);
    expect(bavarianHolidays(2027).has('2027-11-17')).toBe(false);
    expect(bavarianHolidays(2026).has('2026-08-08')).toBe(false);
    expect(bavarianHolidays(2027).has('2027-08-08')).toBe(false);
    expect(bavarianHolidays(2027).has('2027-03-28')).toBe(false);
    expect(bavarianHolidays(2027).has('2027-05-16')).toBe(false);
  });
});

describe('holidayName', () => {
  it('names the holiday of a date or returns null', () => {
    expect(holidayName({ year: 2027, month: 3, day: 26 })).toBe('Karfreitag');
    expect(holidayName({ year: 2027, month: 3, day: 26 })).toBe('Karfreitag');
    expect(holidayName({ year: 2027, month: 3, day: 27 })).toBeNull();
  });
});
