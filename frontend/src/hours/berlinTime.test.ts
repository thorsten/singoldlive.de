import { describe, expect, it } from 'vitest';
import { addDays, berlinClock, berlinInstant, dateKey, weekdayOf } from './berlinTime';

describe('berlinClock', () => {
  it('reads the Berlin wall clock in winter and summer', () => {
    expect(berlinClock(new Date('2027-01-11T09:30:00Z'))).toEqual({ date: { year: 2027, month: 1, day: 11 }, minute: 10 * 60 + 30, offset: 60 });
    expect(berlinClock(new Date('2027-07-12T22:15:00Z'))).toEqual({ date: { year: 2027, month: 7, day: 13 }, minute: 15, offset: 120 });
  });

  it('follows the change to summer and winter time', () => {
    expect(berlinClock(new Date('2027-03-28T00:59:00Z'))).toMatchObject({ minute: 60 + 59, offset: 60 });
    expect(berlinClock(new Date('2027-03-28T01:00:00Z'))).toMatchObject({ minute: 3 * 60, offset: 120 });
    expect(berlinClock(new Date('2026-10-25T00:30:00Z'))).toMatchObject({ minute: 2 * 60 + 30, offset: 120 });
    expect(berlinClock(new Date('2026-10-25T01:30:00Z'))).toMatchObject({ minute: 2 * 60 + 30, offset: 60 });
  });
});

describe('berlinInstant', () => {
  const sunday = { year: 2026, month: 10, day: 25 };

  it('finds the instant of a wall time', () => {
    expect(berlinInstant({ year: 2027, month: 1, day: 11 }, 8 * 60, new Date(0)).toISOString()).toBe('2027-01-11T07:00:00.000Z');
    expect(berlinInstant({ year: 2027, month: 7, day: 12 }, 1440, new Date(0)).toISOString()).toBe('2027-07-12T22:00:00.000Z');
  });

  it('takes the first doubled autumn hour that is not past', () => {
    expect(berlinInstant(sunday, 150, new Date('2026-10-25T00:00:00Z')).toISOString()).toBe('2026-10-25T00:30:00.000Z');
    expect(berlinInstant(sunday, 150, new Date('2026-10-25T01:00:00Z')).toISOString()).toBe('2026-10-25T01:30:00.000Z');
    expect(berlinInstant(sunday, 150, new Date('2026-10-25T02:00:00Z')).toISOString()).toBe('2026-10-25T01:30:00.000Z');
  });

  it('reads a wall time in the spring gap with winter offset', () => {
    expect(berlinInstant({ year: 2027, month: 3, day: 28 }, 150, new Date(0)).toISOString()).toBe('2027-03-28T01:30:00.000Z');
  });
});

describe('calendar helpers', () => {
  it('adds days over month and year ends', () => {
    expect(addDays({ year: 2026, month: 12, day: 31 }, 1)).toEqual({ year: 2027, month: 1, day: 1 });
    expect(addDays({ year: 2028, month: 3, day: 1 }, -1)).toEqual({ year: 2028, month: 2, day: 29 });
  });

  it('numbers weekdays from Monday', () => {
    expect(weekdayOf({ year: 2027, month: 1, day: 11 })).toBe(0);
    expect(weekdayOf({ year: 2027, month: 1, day: 17 })).toBe(6);
  });

  it('formats a date key', () => {
    expect(dateKey({ year: 2027, month: 3, day: 5 })).toBe('2027-03-05');
  });
});
