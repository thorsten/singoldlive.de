import { describe, expect, it } from 'vitest';
import { hoursState, isOpenState } from './state';

/** Instant with explicit offset, e.g. at('2027-01-11T10:00+01:00'). */
const at = (iso: string): Date => new Date(iso);
const open = (until: string, since: string | null = null) => ({ kind: 'open', until, openEnd: false, since });
const closed = (when: 'today' | 'tomorrow' | 'weekday', weekday: string, time: string) => ({ kind: 'closed', next: { when, weekday, time } });

// Week of Monday 11 January 2027: no holidays, winter time (+01:00).
describe('hoursState: simple values', () => {
  const text = 'Mo-Fr 08:00-12:00,14:00-18:00; Sa 08:00-12:00';

  it('is open with the closing time', () => {
    expect(hoursState(text, at('2027-01-11T10:00+01:00'))).toEqual(open('12:00', '08:00'));
    expect(hoursState(text, at('2027-01-11T08:00+01:00'))).toEqual(open('12:00', '08:00'));
  });

  it('closes soon in the last 30 minutes', () => {
    expect(hoursState(text, at('2027-01-11T17:29+01:00'))).toEqual(open('18:00', '14:00'));
    expect(hoursState(text, at('2027-01-11T17:30+01:00'))).toEqual({ kind: 'closing', until: '18:00' });
    expect(hoursState(text, at('2027-01-11T17:59+01:00'))).toEqual({ kind: 'closing', until: '18:00' });
  });

  it('is closed with the next opening today, tomorrow or on a weekday', () => {
    expect(hoursState(text, at('2027-01-11T07:00+01:00'))).toEqual(closed('today', 'Montag', '08:00'));
    expect(hoursState(text, at('2027-01-11T12:00+01:00'))).toEqual(closed('today', 'Montag', '14:00'));
    expect(hoursState(text, at('2027-01-11T18:00+01:00'))).toEqual(closed('tomorrow', 'Dienstag', '08:00'));
    expect(hoursState(text, at('2027-01-16T12:30+01:00'))).toEqual(closed('weekday', 'Montag', '08:00'));
    expect(hoursState(text, at('2027-01-17T09:00+01:00'))).toEqual(closed('tomorrow', 'Montag', '08:00'));
  });

  it('looks ahead at most seven days', () => {
    expect(hoursState('Mo 08:00-12:00', at('2027-01-11T12:00+01:00'))).toEqual(closed('weekday', 'Montag', '08:00'));
    expect(hoursState('Mar-Oct: Mo 08:00-12:00', at('2027-02-15T12:00+01:00'))).toEqual({ kind: 'closed', next: null });
  });

  it('is open around the clock for 24/7, also on holidays and on 24 December', () => {
    const always = { kind: 'open', until: null, openEnd: false, since: null };
    expect(hoursState('24/7', at('2027-01-11T03:00+01:00'))).toEqual(always);
    expect(hoursState('24/7', at('2027-03-26T10:00+01:00'))).toEqual(always);
    expect(hoursState('24/7', at('2026-12-24T15:00+01:00'))).toEqual(always);
  });

  it('treats a whole week without break like 24/7', () => {
    expect(hoursState('Mo-Su 00:00-24:00', at('2027-01-11T03:00+01:00'))).toEqual({ kind: 'open', until: null, openEnd: false, since: null });
  });

  it('applies times without day selector to every day', () => {
    expect(hoursState('11:30-14:30,17:30-23:30', at('2027-01-17T12:00+01:00'))).toEqual(open('14:30', '11:30'));
  });

  it('applies weekday lists and ranges over the end of the week', () => {
    expect(hoursState('Fr-Mo 10:00-12:00', at('2027-01-17T11:00+01:00'))).toEqual(open('12:00', '10:00'));
    expect(hoursState('Fr-Mo 10:00-12:00', at('2027-01-13T11:00+01:00'))).toEqual(closed('weekday', 'Freitag', '10:00'));
    expect(hoursState('Mo,We,Fr 10:00-12:00', at('2027-01-12T11:00+01:00'))).toEqual(closed('tomorrow', 'Mittwoch', '10:00'));
  });
});

describe('hoursState: comma and semicolon', () => {
  it('replaces the times of the day after a semicolon', () => {
    const text = 'Mo-Fr 08:00-18:00; We 08:00-12:00';
    expect(hoursState(text, at('2027-01-13T13:00+01:00'))).toEqual(closed('tomorrow', 'Donnerstag', '08:00'));
    expect(hoursState(text, at('2027-01-12T13:00+01:00'))).toEqual(open('18:00', '08:00'));
    const other = 'Mo-Fr 10:00-12:00; Mo-Th 13:00-16:00';
    expect(hoursState(other, at('2027-01-11T11:00+01:00'))).toEqual(closed('today', 'Montag', '13:00'));
    expect(hoursState(other, at('2027-01-15T11:00+01:00'))).toEqual(open('12:00', '10:00'));
  });

  it('adds the times after a comma', () => {
    const text = 'Mo-Fr 10:00-12:00, Mo-Th 13:00-16:00';
    expect(hoursState(text, at('2027-01-11T11:00+01:00'))).toEqual(open('12:00', '10:00'));
    expect(hoursState(text, at('2027-01-11T14:00+01:00'))).toEqual(open('16:00', '13:00'));
    expect(hoursState(text, at('2027-01-15T14:00+01:00'))).toEqual(closed('weekday', 'Montag', '10:00'));
    expect(hoursState('Mo-Fr 09:00-18:00,Sa 09:00-13:00', at('2027-01-16T10:00+01:00'))).toEqual(open('13:00', '09:00'));
  });

  it('closes the day with off, also after a comma', () => {
    expect(hoursState('Mo-Fr 08:00-12:00, We off', at('2027-01-13T09:00+01:00'))).toEqual(closed('tomorrow', 'Donnerstag', '08:00'));
    expect(hoursState('Mo off; Tu-Fr 08:30-18:00; Sa 08:30-13:00; Sa-Su off', at('2027-01-16T10:00+01:00'))).toEqual(
      closed('weekday', 'Dienstag', '08:30'),
    );
  });
});

describe('hoursState: over midnight', () => {
  const text = 'We-Sa 18:00-01:00';

  it('keeps the part after midnight on the next morning', () => {
    expect(hoursState(text, at('2027-01-13T23:00+01:00'))).toEqual(open('01:00', '18:00'));
    expect(hoursState(text, at('2027-01-14T00:10+01:00'))).toEqual(open('01:00', '18:00'));
    expect(hoursState(text, at('2027-01-14T00:30+01:00'))).toEqual({ kind: 'closing', until: '01:00' });
    expect(hoursState(text, at('2027-01-14T01:00+01:00'))).toEqual(closed('today', 'Donnerstag', '18:00'));
    expect(hoursState(text, at('2027-01-17T00:45+01:00'))).toEqual({ kind: 'closing', until: '01:00' });
  });

  it('runs from Sunday into Monday', () => {
    expect(hoursState('Su 20:00-02:00', at('2027-01-18T01:00+01:00'))).toEqual(open('02:00', '20:00'));
    expect(hoursState('Su 20:00-02:00', at('2027-01-18T03:00+01:00'))).toEqual(closed('weekday', 'Sonntag', '20:00'));
  });

  it('lets a later rule replace the part after midnight', () => {
    expect(hoursState('We-Sa 18:00-01:00; Th off', at('2027-01-14T00:30+01:00'))).toEqual(closed('tomorrow', 'Freitag', '18:00'));
  });

  it('carries only what survives on the day before', () => {
    // The library still opens Friday 0:00–1:00 here; Thursday ends at 20:00, so we do not.
    expect(hoursState('We-Sa 18:00-01:00; Th 18:00-20:00', at('2027-01-15T00:30+01:00'))).toEqual(closed('today', 'Freitag', '18:00'));
    expect(hoursState('Mo-Su 08:00-12:00; Fr 18:00-02:00', at('2027-01-16T01:00+01:00'))).toEqual(open('02:00', '18:00'));
  });

  it('closes at midnight with 24:00 and 00:00', () => {
    expect(hoursState('Tu-Su 17:00-24:00', at('2027-01-12T20:00+01:00'))).toEqual(open('24:00', '17:00'));
    expect(hoursState('Mo-Tu 09:00-00:00', at('2027-01-12T23:45+01:00'))).toEqual({ kind: 'closing', until: '24:00' });
  });
});

describe('hoursState: open end', () => {
  it('is open since the start without inventing an end', () => {
    expect(hoursState('Mo-Sa 09:00+; Su 10:00+', at('2027-01-11T10:00+01:00'))).toEqual({ kind: 'open', until: null, openEnd: true, since: '09:00' });
    expect(hoursState('Th-Sa 18:00+', at('2027-01-14T23:59+01:00'))).toEqual({ kind: 'open', until: null, openEnd: true, since: '18:00' });
  });

  it('is unknown after midnight until 6:00, then closed', () => {
    const text = 'Th-Sa 18:00+';
    expect(hoursState(text, at('2027-01-15T02:00+01:00'))).toEqual({ kind: 'unknown', reason: 'openEnd', text });
    expect(hoursState(text, at('2027-01-15T06:00+01:00'))).toEqual(closed('today', 'Freitag', '18:00'));
  });
});

describe('hoursState: seasons', () => {
  const text = 'Mar-Oct: Mo-Fr 07:00-17:00; Sa 08:00-12:00; Nov-Feb: Mo-Fr 07:30-12:00,13:00-17:00; Sa 08:00-12:00';

  it('uses the season of the date', () => {
    expect(hoursState(text, at('2027-07-12T07:15+02:00'))).toEqual(open('17:00', '07:00'));
    expect(hoursState(text, at('2027-01-11T07:15+01:00'))).toEqual(closed('today', 'Montag', '07:30'));
    expect(hoursState(text, at('2027-01-11T12:30+01:00'))).toEqual(closed('today', 'Montag', '13:00'));
  });
});

describe('hoursState: holidays', () => {
  it('is unknown on a holiday without PH rule', () => {
    const text = 'Mo-Fr 08:00-18:00';
    expect(hoursState(text, at('2027-03-26T10:00+01:00'))).toEqual({ kind: 'unknown', reason: 'holiday', text });
    expect(hoursState('Mo-Sa 08:00-20:00', at('2026-08-15T10:00+02:00'))).toMatchObject({ kind: 'unknown', reason: 'holiday' });
  });

  it('applies a PH rule', () => {
    expect(hoursState('Mo-Fr 08:00-18:00; PH 10:00-12:00', at('2027-03-26T11:00+01:00'))).toEqual(open('12:00', '10:00'));
    expect(hoursState('Mo-Fr 08:00-18:00; PH off', at('2027-03-26T11:00+01:00'))).toEqual(closed('weekday', 'Dienstag', '08:00'));
    expect(hoursState('Mo-Fr 06:00-23:00; Sa,Su,PH 09:00-13:00', at('2027-03-29T08:00+02:00'))).toEqual(closed('today', 'Montag', '09:00'));
  });

  it('does not count holidays without PH rule as next opening', () => {
    expect(hoursState('Mo-Fr 08:00-18:00', at('2027-03-25T19:00+01:00'))).toEqual(closed('weekday', 'Dienstag', '08:00'));
  });

  it('is unknown after midnight when the evening before was a holiday', () => {
    expect(hoursState('Mo-Su 18:00-02:00', at('2027-03-27T01:00+01:00'))).toMatchObject({ kind: 'unknown', reason: 'holiday' });
  });

  it('treats Buß- und Bettag and Augsburger Friedensfest as normal days', () => {
    expect(hoursState('Mo-Fr 08:00-18:00', at('2026-11-18T10:00+01:00'))).toEqual(open('18:00', '08:00'));
    expect(hoursState('Sa 08:00-12:00', at('2026-08-08T10:00+02:00'))).toEqual(open('12:00', '08:00'));
  });
});

describe('hoursState: 24 and 31 December', () => {
  it('is open before 12:00 and unknown from 12:00 when the rules say open', () => {
    const text = 'Mo-Fr 08:00-18:00';
    expect(hoursState(text, at('2026-12-24T11:00+01:00'))).toEqual(open('18:00', '08:00'));
    expect(hoursState(text, at('2026-12-24T11:59+01:00'))).toEqual(open('18:00', '08:00'));
    expect(hoursState(text, at('2026-12-24T12:00+01:00'))).toEqual({ kind: 'unknown', reason: 'early', text });
    expect(hoursState(text, at('2026-12-31T11:00+01:00'))).toEqual(open('18:00', '08:00'));
    expect(hoursState(text, at('2026-12-31T15:00+01:00'))).toEqual({ kind: 'unknown', reason: 'early', text });
  });

  it('closes soon before 12:00 as usual', () => {
    expect(hoursState('Mo-Fr 08:00-12:00', at('2026-12-24T11:45+01:00'))).toEqual({ kind: 'closing', until: '12:00' });
  });

  it('stays closed and does not announce an opening in the afternoon', () => {
    expect(hoursState('Mo-Fr 08:00-11:00', at('2026-12-24T13:00+01:00'))).toEqual(closed('weekday', 'Montag', '08:00'));
    expect(hoursState('Mo-Fr 08:00-11:00,14:00-18:00', at('2026-12-24T12:30+01:00'))).toEqual(closed('weekday', 'Montag', '08:00'));
    expect(hoursState('Mo-Fr 08:00-11:00,14:00-18:00', at('2026-12-31T12:30+01:00'))).toEqual(closed('weekday', 'Montag', '08:00'));
  });

  it('is unknown after midnight for an evening that began on 24 December', () => {
    expect(hoursState('Mo-Su 18:00-02:00, PH 10:00-12:00', at('2026-12-25T00:30+01:00'))).toMatchObject({ kind: 'unknown', reason: 'early' });
  });
});

describe('hoursState: daylight saving time', () => {
  // Last Sunday of March: 02:00 CET becomes 03:00 CEST.
  it.each(['2026-03-29', '2027-03-28'])('counts real minutes on %s in spring', (day) => {
    expect(hoursState('Sa 22:00-03:00', at(`${day}T01:29+01:00`))).toEqual(open('03:00', '22:00'));
    expect(hoursState('Sa 22:00-03:00', at(`${day}T01:30+01:00`))).toEqual({ kind: 'closing', until: '03:00' });
    expect(hoursState('Fr,Sa 22:00-05:00', at(`${day}T01:59+01:00`))).toEqual(open('05:00', '22:00'));
    expect(hoursState('Fr,Sa 22:00-05:00', at(`${day}T03:00+02:00`))).toEqual(open('05:00', '22:00'));
    expect(hoursState('Su 03:00-12:00', at(`${day}T01:59+01:00`))).toEqual(closed('today', 'Sonntag', '03:00'));
    expect(hoursState('Su 03:00-12:00', at(`${day}T03:00+02:00`))).toEqual(open('12:00', '03:00'));
  });

  // Last Sunday of October: 03:00 CEST becomes 02:00 CET, the hour from 2:00 to 3:00 comes twice.
  it.each(['2026-10-25', '2027-10-31'])('counts real minutes on %s in autumn', (day) => {
    expect(hoursState('Sa 22:00-03:00', at(`${day}T01:59+02:00`))).toEqual(open('03:00', '22:00'));
    expect(hoursState('Sa 22:00-03:00', at(`${day}T02:15+02:00`))).toEqual(open('03:00', '22:00'));
    expect(hoursState('Sa 22:00-03:00', at(`${day}T02:15+01:00`))).toEqual(open('03:00', '22:00'));
    expect(hoursState('Sa 22:00-03:00', at(`${day}T02:30+01:00`))).toEqual({ kind: 'closing', until: '03:00' });
    expect(hoursState('Sa 22:00-03:00', at(`${day}T03:00+01:00`))).toEqual(closed('weekday', 'Samstag', '22:00'));
    // 2:30 comes twice: the first one counts.
    expect(hoursState('Su 01:00-02:30', at(`${day}T01:50+02:00`))).toEqual(open('02:30', '01:00'));
    expect(hoursState('Su 01:00-02:30', at(`${day}T02:10+02:00`))).toEqual({ kind: 'closing', until: '02:30' });
  });
});

describe('hoursState: unknown', () => {
  it('is unknown without value', () => {
    expect(hoursState(null, at('2027-01-11T10:00+01:00'))).toEqual({ kind: 'unknown', reason: 'missing', text: null });
    expect(hoursState('  ', at('2027-01-11T10:00+01:00'))).toEqual({ kind: 'unknown', reason: 'missing', text: null });
  });

  it.each(['"nach Vereinbarung"', '"Schönes Wetter"', 'Mo-Th 09:00-12:00 || "sowie nach Vereinbarung"', 'Mo-Fr sunrise-sunset', 'Fr'])(
    'is unknown for %j and keeps the text',
    (text) => {
      expect(hoursState(text, at('2027-01-11T10:00+01:00'))).toEqual({ kind: 'unknown', reason: 'unparsed', text });
    },
  );
});

describe('isOpenState', () => {
  it('is true for open and closing only', () => {
    expect(isOpenState({ kind: 'open', until: '18:00', openEnd: false, since: null })).toBe(true);
    expect(isOpenState({ kind: 'closing', until: '18:00' })).toBe(true);
    expect(isOpenState({ kind: 'closed', next: null })).toBe(false);
    expect(isOpenState({ kind: 'unknown', reason: 'holiday', text: null })).toBe(false);
  });
});
