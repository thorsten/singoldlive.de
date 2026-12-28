import { describe, expect, it } from 'vitest';
import { daySlots, NIGHT, SHADE, SUN, TREES, type SunDay, type SunState } from './day';
import { clock, dayText, durationText, periods, sentence, STATE_LABEL, totals } from './summary';

const DATE = { year: 2027, month: 6, day: 21 };

/** Ein Tag aus Zeiträumen „Zustand von–bis“ (Uhrzeiten in Berlin), der Rest Nacht */
function day(...spans: [SunState, string, string][]): SunDay {
  const { start, count } = daySlots(DATE);
  const slots = new Uint8Array(count).fill(NIGHT);
  const slot = (text: string) => (Number(text.split(':')[0]) * 60 + Number(text.split(':')[1])) / 5;
  for (const [state, from, to] of spans) {
    slots.fill(state, slot(from), slot(to));
  }
  return { start, slots };
}

describe('sun summary', () => {
  it('writes the clock in Berlin', () => {
    expect(clock(Date.UTC(2027, 5, 21, 8, 20))).toBe('10:20');
    expect(clock(Date.UTC(2026, 11, 21, 6, 5))).toBe('7:05');
  });

  it('joins slots into periods', () => {
    const list = periods(day([SHADE, '5:15', '10:20'], [SUN, '10:20', '14:05'], [TREES, '14:05', '15:00']));
    expect(list.map((period) => [period.state, period.start, period.end, period.minutes])).toEqual([
      [NIGHT, '0:00', '5:15', 315],
      [SHADE, '5:15', '10:20', 305],
      [SUN, '10:20', '14:05', 225],
      [TREES, '14:05', '15:00', 55],
      [NIGHT, '15:00', '0:00', 540],
    ]);
  });

  it('adds up the minutes per state', () => {
    expect(totals(day([SHADE, '5:15', '10:20'], [SUN, '10:20', '14:05'], [TREES, '14:05', '15:00']))).toEqual({ sun: 225, trees: 55, shade: 305 });
  });

  it('writes durations in words', () => {
    expect(durationText(225)).toBe('3 Stunden 45 Minuten');
    expect(durationText(60)).toBe('1 Stunde');
    expect(durationText(61)).toBe('1 Stunde 1 Minute');
    expect(durationText(5)).toBe('5 Minuten');
    expect(durationText(0)).toBe('0 Minuten');
  });

  it('names days and states', () => {
    expect(dayText(DATE)).toBe('21. Juni');
    expect(dayText({ year: 2026, month: 12, day: 21 })).toBe('21. Dezember');
    expect(STATE_LABEL[TREES]).toBe('hinter Bäumen');
  });

  it('puts one sentence first', () => {
    expect(sentence(day([SUN, '10:20', '14:05']), 'Heute')).toBe('Heute Sonne von 10:20 bis 14:05 Uhr, zusammen 3 Stunden 45 Minuten.');
    expect(sentence(day([SUN, '8:00', '9:00'], [SHADE, '9:00', '10:00'], [SUN, '10:00', '12:30']), 'Am 21. Juni')).toBe(
      'Am 21. Juni Sonne von 8:00 bis 9:00 Uhr und von 10:00 bis 12:30 Uhr, zusammen 3 Stunden 30 Minuten.',
    );
    expect(sentence(day([SUN, '8:00', '9:00'], [SUN, '10:00', '11:00'], [SUN, '12:00', '13:00']), 'Heute')).toBe(
      'Heute Sonne von 8:00 bis 9:00 Uhr, von 10:00 bis 11:00 Uhr und von 12:00 bis 13:00 Uhr, zusammen 3 Stunden.',
    );
    expect(sentence(day([SUN, '8:00', '9:00'], [SUN, '10:00', '11:00'], [SUN, '12:00', '13:00'], [SUN, '14:00', '15:00']), 'Heute')).toBe(
      'Heute Sonne zwischen 8:00 und 15:00 Uhr mit Unterbrechungen, zusammen 4 Stunden.',
    );
  });

  it('keeps time behind trees apart and says when there is no sun', () => {
    expect(sentence(day([SUN, '10:00', '11:00'], [TREES, '11:00', '11:40']), 'Heute')).toBe('Heute Sonne von 10:00 bis 11:00 Uhr, zusammen 1 Stunde. Dazu 40 Minuten hinter Bäumen.');
    expect(sentence(day([SHADE, '8:00', '16:00']), 'Heute')).toBe('Heute keine direkte Sonne an dieser Stelle.');
    expect(sentence(day([TREES, '8:00', '8:30'], [SHADE, '8:30', '16:00']), 'Heute')).toBe('Heute keine freie Sonne an dieser Stelle, aber 30 Minuten hinter Bäumen.');
  });
});
