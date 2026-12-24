import { describe, expect, it } from 'vitest';
import { parseHours, type HoursRule, type ParsedHours } from './parse';

const h = (time: string): number => {
  const [hours = 0, minutes = 0] = time.split(':').map(Number);
  return hours * 60 + minutes;
};

function rules(text: string): readonly HoursRule[] {
  const parsed: ParsedHours | null = parseHours(text);
  if (parsed?.kind !== 'rules') throw new Error(`not parsed as rules: ${text}`);
  return parsed.rules;
}

describe('parseHours', () => {
  it('reads 24/7', () => {
    expect(parseHours('24/7')).toEqual({ kind: 'always' });
    expect(parseHours(' 24/7 ')).toEqual({ kind: 'always' });
  });

  it('reads a simple value', () => {
    expect(rules('Mo-Fr 08:00-18:00; Sa 08:00-12:00')).toEqual([
      { months: null, weekdays: [0, 1, 2, 3, 4], holiday: false, times: [{ start: h('08:00'), end: h('18:00'), openEnd: false }], additional: false },
      { months: null, weekdays: [5], holiday: false, times: [{ start: h('08:00'), end: h('12:00'), openEnd: false }], additional: false },
    ]);
  });

  it('reads several times per day', () => {
    expect(rules('Mo-Fr 08:00-12:00, 13:00-18:00')[0]?.times).toEqual([
      { start: h('08:00'), end: h('12:00'), openEnd: false },
      { start: h('13:00'), end: h('18:00'), openEnd: false },
    ]);
  });

  it('reads a comma between rules as additional rule', () => {
    const [first, second] = rules('Mo-Fr 09:00-18:00,Sa 09:00-13:00');
    expect(first?.additional).toBe(false);
    expect(second).toMatchObject({ weekdays: [5], additional: true });
  });

  it('reads a comma inside the weekday selector as list', () => {
    expect(rules('Mo-Tu, Th-Fr 08:30-12:00')[0]?.weekdays).toEqual([0, 1, 3, 4]);
    expect(rules('Mo,We,Fr 08:00-12:00')[0]?.weekdays).toEqual([0, 2, 4]);
  });

  it('reads weekday ranges over the end of the week', () => {
    expect(rules('Fr-Mo 10:00-12:00')[0]?.weekdays).toEqual([0, 4, 5, 6]);
    expect(rules('Su-Th 11:00-23:00')[0]?.weekdays).toEqual([0, 1, 2, 3, 6]);
    expect(rules('Mo-Su 10:00-22:00')[0]?.weekdays).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it('reads times over midnight and up to midnight', () => {
    expect(rules('We-Sa 18:00-01:00')[0]?.times).toEqual([{ start: h('18:00'), end: h('25:00'), openEnd: false }]);
    expect(rules('Tu-Su 17:00-24:00')[0]?.times).toEqual([{ start: h('17:00'), end: 1440, openEnd: false }]);
    expect(rules('Mo-Tu 09:00-00:00')[0]?.times).toEqual([{ start: h('09:00'), end: 1440, openEnd: false }]);
  });

  it('reads an open end', () => {
    expect(rules('Mo-Sa 09:00+; Su 10:00+')[1]?.times).toEqual([{ start: h('10:00'), end: 1440, openEnd: true }]);
  });

  it('reads off, closed and Off', () => {
    expect(rules('Mo off; Tu-Fr 08:00-12:00')[0]?.times).toEqual([]);
    expect(rules('Mo closed; Tu-Fr 08:00-12:00')[0]?.times).toEqual([]);
    expect(rules('Mo-Th Off; Fr-Sa 09:30-17:00, Su Off; PH Off')[2]).toMatchObject({ weekdays: [6], times: [], additional: true });
  });

  it('reads public holidays', () => {
    const parsed = parseHours('Mo-Fr 08:00-18:00; PH 10:00-12:00');
    expect(parsed).toMatchObject({ kind: 'rules', hasHolidayRule: true });
    expect(rules('Mo-Fr 08:00-18:00; Su,PH off')[1]).toMatchObject({ weekdays: [6], holiday: true, times: [] });
    expect(rules('Sa,Su,PH 09:00-13:00')[0]).toMatchObject({ weekdays: [5, 6], holiday: true });
    expect(rules('PH off; Mo 08:00-12:00')[0]).toMatchObject({ weekdays: null, holiday: true });
    expect(parseHours('Mo-Fr 08:00-18:00')).toMatchObject({ hasHolidayRule: false });
  });

  it('reads seasons with and without colon', () => {
    const season = rules('Mar-Oct: Mo-Fr 07:00-17:00; Sa 08:00-12:00; Nov-Feb: Mo-Fr 07:30-12:00,13:00-17:00');
    expect(season[0]?.months).toEqual([3, 4, 5, 6, 7, 8, 9, 10]);
    expect(season[1]?.months).toBeNull();
    expect(season[2]?.months).toEqual([11, 12, 1, 2]);
    expect(rules('Nov-Feb Mo-Fr 08:00-12:00')[0]?.months).toEqual([11, 12, 1, 2]);
    expect(rules('Jan,Mar-Apr 10:00-12:00')[0]).toMatchObject({ months: [1, 3, 4], weekdays: null });
  });

  it('reads times without day selector and tolerates extra spaces', () => {
    expect(rules('11:30-14:30,17:30-23:30')[0]).toMatchObject({ weekdays: null, holiday: false });
    expect(rules('We  08:00-12:30')[0]?.weekdays).toEqual([2]);
    expect(rules('Mo 8:00-12:00')[0]?.times[0]?.start).toBe(h('08:00'));
  });

  it.each([
    ['', 'empty'],
    ['Fr', 'weekday without time'],
    ['Dec-Mar off', 'no opening time at all'],
    ['"Nach Terminvereinbarung"', 'comment'],
    ['Mo-Fr 08:00-12:00 "nach Vereinbarung"', 'comment after time'],
    ['Mo-Th 09:00-12:00 || "sowie nach Vereinbarung"', 'fallback'],
    ['24/7 open "Hotel" || Th-Sa 18:00+ open "Restaurant"', 'fallback with comments'],
    ['Mo-Fr sunrise-sunset', 'sunrise'],
    ['SH off; Mo-Fr 08:00-12:00', 'school holidays'],
    ['Mo-Fr 08:00-12:00; week 1-53/2 Sa 10:00-12:00', 'week numbers'],
    ['Mo-Fr 08:00-12:00;', 'empty rule at the end'],
    ['Mo-Fr 08:00-12:00 Sa 09:00-12:00', 'missing separator'],
    ['Mo-Fr 08:00', 'time without end'],
    ['Mo-Fr 08:00-08:00', 'empty span'],
    ['Mo-Fr 24:00-02:00', 'start at 24:00'],
    ['Mo-Fr 08:60-12:00', 'invalid minute'],
    ['Mo-Fr 25:00-26:00', 'invalid hour'],
    ['Mo-Fr 24:30-12:00', 'invalid 24 hour'],
    ['Mo- 08:00-12:00', 'open weekday range'],
    ['Mo,: 08:00-12:00', 'colon after weekday'],
    ['Mo-Fr 08:00-12:00, ;', 'comma before semicolon'],
    ['Mo-Fr 08:00-12:00:', 'trailing colon'],
    ['Mo-Fr 08:00-12:00 Mo', 'weekday after time'],
    ['Mo-Fr 08:00-12:00 2027', 'year'],
    ['Mo-Fr 08:00-12:00 /', 'slash'],
    ['Mo-Fr 08:00-12:00 open', 'open keyword'],
  ])('returns null for %j (%s)', (text) => {
    expect(parseHours(text)).toBeNull();
  });
});
