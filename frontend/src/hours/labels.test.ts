import { describe, expect, it } from 'vitest';
import { shortTime, stateLabel, weekRows } from './labels';
import { hoursState } from './state';

const at = (iso: string): Date => new Date(iso);

describe('stateLabel', () => {
  it.each([
    [{ kind: 'open', until: '18:00', openEnd: false, since: '08:00' }, 'offen bis 18:00'],
    [{ kind: 'open', until: '01:00', openEnd: false, since: '18:00' }, 'offen bis 1:00'],
    [{ kind: 'open', until: null, openEnd: true, since: '18:00' }, 'offen ab 18 Uhr'],
    [{ kind: 'open', until: null, openEnd: true, since: '09:30' }, 'offen ab 9:30 Uhr'],
    [{ kind: 'open', until: null, openEnd: false, since: null }, 'rund um die Uhr offen'],
    [{ kind: 'closing', until: '18:00' }, 'schließt bald, um 18:00'],
    [{ kind: 'closed', next: { when: 'tomorrow', weekday: 'Dienstag', time: '08:00' } }, 'zu, öffnet morgen um 8:00'],
    [{ kind: 'closed', next: { when: 'today', weekday: 'Montag', time: '14:00' } }, 'zu, öffnet heute um 14:00'],
    [{ kind: 'closed', next: { when: 'weekday', weekday: 'Montag', time: '08:00' } }, 'zu, öffnet Montag um 8:00'],
    [{ kind: 'closed', next: null }, 'zu'],
    [{ kind: 'unknown', reason: 'holiday', text: 'Mo-Fr 08:00-18:00' }, 'Heute ist Feiertag, bitte nachfragen'],
    [{ kind: 'unknown', reason: 'early', text: 'Mo-Fr 08:00-18:00' }, 'kann heute früher schließen'],
    [{ kind: 'unknown', reason: 'openEnd', text: 'Th-Sa 18:00+' }, 'Ende der Öffnungszeit unbekannt'],
    [{ kind: 'unknown', reason: 'missing', text: null }, 'Zeiten unbekannt'],
    [{ kind: 'unknown', reason: 'unparsed', text: '"nach Vereinbarung"' }, 'Zeiten unbekannt'],
  ] as const)('labels %j', (state, label) => {
    expect(stateLabel(state)).toBe(label);
  });

  it('labels a computed state', () => {
    expect(stateLabel(hoursState('Mo-Fr 08:00-18:00', at('2027-01-11T19:00+01:00')))).toBe('zu, öffnet morgen um 8:00');
  });

  it('shortens times only in the hour', () => {
    expect(shortTime('08:00')).toBe('8:00');
    expect(shortTime('10:05')).toBe('10:05');
    expect(shortTime('00:30')).toBe('0:30');
  });
});

describe('weekRows', () => {
  it('lists Monday to Sunday of the current week', () => {
    const rows = weekRows('Mo-Fr 08:00-12:00, 13:00-18:00; Sa 08:00-12:00', at('2027-01-13T10:00+01:00'));
    expect(rows?.map((row) => [row.day, row.label, row.times, row.note, row.today])).toEqual([
      ['Mo', 'Montag', '08:00–12:00, 13:00–18:00', null, false],
      ['Di', 'Dienstag', '08:00–12:00, 13:00–18:00', null, false],
      ['Mi', 'Mittwoch', '08:00–12:00, 13:00–18:00', null, true],
      ['Do', 'Donnerstag', '08:00–12:00, 13:00–18:00', null, false],
      ['Fr', 'Freitag', '08:00–12:00, 13:00–18:00', null, false],
      ['Sa', 'Samstag', '08:00–12:00', null, false],
      ['So', 'Sonntag', 'zu', null, false],
    ]);
  });

  it('shows over midnight, open end and joined duplicates at the day of the rule', () => {
    const rows = weekRows('We-Sa 18:00-01:00; Su 10:00+; Mo,Fr 08:30-12:30,14:30-17:00, Fr 08:30-12:30', at('2027-01-11T10:00+01:00'));
    expect(rows?.map((row) => row.times)).toEqual(['08:30–12:30, 14:30–17:00', 'zu', '18:00–01:00', '18:00–01:00', '08:30–12:30, 14:30–17:00', '18:00–01:00', 'ab 10:00']);
    expect(weekRows('Tu-Su 17:00-24:00', at('2027-01-11T10:00+01:00'))?.[1]?.times).toBe('17:00–24:00');
  });

  it('marks holidays and asks without PH rule', () => {
    const plain = weekRows('Mo-Fr 08:00-18:00', at('2027-03-24T10:00+01:00'));
    expect(plain?.[4]).toMatchObject({ times: 'bitte nachfragen', note: 'Karfreitag' });
    expect(plain?.[2]).toMatchObject({ times: '08:00–18:00', note: null, today: true });
    const withRule = weekRows('Mo-Fr 08:00-18:00; PH 10:00-12:00', at('2027-03-24T10:00+01:00'));
    expect(withRule?.[4]).toMatchObject({ times: '10:00–12:00', note: 'Karfreitag' });
  });

  it('notes possible early closing on 24 and 31 December', () => {
    const rows = weekRows('Mo-Fr 08:00-18:00; Sa 08:00-11:00; PH off', at('2026-12-24T10:00+01:00'));
    expect(rows?.[3]).toMatchObject({ label: 'Donnerstag', times: '08:00–18:00', note: 'kann früher schließen', today: true });
    expect(rows?.[4]).toMatchObject({ times: 'zu', note: '1. Weihnachtstag' });
    expect(weekRows('Mo-Fr 08:00-11:00', at('2026-12-31T10:00+01:00'))?.[3]).toMatchObject({ times: '08:00–11:00', note: null });
  });

  it('shows 24/7 around the clock', () => {
    expect(weekRows('24/7', at('2027-03-24T10:00+01:00'))?.[4]).toMatchObject({ times: 'rund um die Uhr', note: 'Karfreitag' });
  });

  it('is null for missing or not understood values', () => {
    expect(weekRows(null, at('2027-01-11T10:00+01:00'))).toBeNull();
    expect(weekRows('"nach Vereinbarung"', at('2027-01-11T10:00+01:00'))).toBeNull();
  });
});
