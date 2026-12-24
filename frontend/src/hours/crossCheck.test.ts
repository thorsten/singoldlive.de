// Cross-check against the reference implementation `opening_hours` (npm, LGPL-3.0). It is a devDependency and may
// only be imported from test files, never from shipped code.
import OpeningHours from 'opening_hours';
import { describe, expect, it } from 'vitest';
import fixture from './fixtures/osm-opening-hours.json';
import { berlinClock, dateKey } from './berlinTime';
import { bavarianHolidays } from './holidays';
import { parseHours } from './parse';
import { hoursState } from './state';

const NOMINATIM = { lat: '48.18', lon: '10.76', address: { country_code: 'de', state: 'Bayern' } };
const STEP = 15 * 60_000;
const WINDOWS = [
  // DST change on 28 March 2027 and Easter (Karfreitag 26.3., Ostermontag 29.3.)
  { from: '2027-03-22T00:00:00+01:00', days: 14 },
  // DST change on 25 October 2026 and Allerheiligen (Sunday 1.11.)
  { from: '2026-10-19T00:00:00+02:00', days: 14 },
  // Augsburger Friedensfest (8.8., library only) and Mariä Himmelfahrt (15.8.)
  { from: '2026-08-03T00:00:00+02:00', days: 14 },
];

/** Same Berlin wall time as a Date of the process time zone: the library reads local getters. */
function libraryDate(instant: Date): Date {
  const clock = berlinClock(instant);
  const { year, month, day } = clock.date;
  return new Date(year, month - 1, day, Math.floor(clock.minute / 60), clock.minute % 60);
}

type Verdict = 'open' | 'closed' | 'unknown';

let compared = 0;

function deviations(value: string): string[] {
  const library = new OpeningHours(value, NOMINATIM);
  const found: string[] = [];
  for (const window of WINDOWS) {
    const start = new Date(window.from).getTime();
    for (let time = start; time < start + window.days * 86_400_000; time += STEP) {
      const instant = new Date(time);
      const ours = hoursState(value, instant);
      // Our unknown (holiday, 24/31 December, open end) and open end are not compared.
      if (ours.kind === 'unknown' || (ours.kind === 'open' && ours.openEnd)) continue;
      const date = libraryDate(instant);
      const theirs: Verdict = library.getUnknown(date) ? 'unknown' : library.getState(date) ? 'open' : 'closed';
      compared += 1;
      const mine: Verdict = ours.kind === 'open' || ours.kind === 'closing' ? 'open' : 'closed';
      if (mine !== theirs) found.push(`${dateKey(berlinClock(instant).date)} ${instant.toISOString()} ours=${mine} lib=${theirs}`);
    }
  }
  return found;
}

const understood = fixture.filter((entry) => parseHours(entry.value) !== null);

/**
 * Deviations on purpose: value id → Berlin dates on which our result differs, with the reason.
 * Every other deviation fails the test, and every entry here must still occur.
 */
const FRIEDENSFEST =
  'The library counts the Augsburger Friedensfest (8.8.) as PH for these coordinates; it is a holiday only in the city of Augsburg, not in Schwabmünchen. PH off therefore closes there, we open by the Saturday rule.';
const EXPECTED_DEVIATIONS: Record<string, { readonly dates: readonly string[]; readonly reason: string }> = {
  n399107360: { dates: ['2026-08-08'], reason: FRIEDENSFEST },
  n11198331128: { dates: ['2026-08-08'], reason: FRIEDENSFEST },
  n12584949794: { dates: ['2026-08-08'], reason: FRIEDENSFEST },
  n13689089981: { dates: ['2026-08-08'], reason: FRIEDENSFEST },
};

describe('cross-check with opening_hours', () => {
  it('understands 133 of 141 values', () => {
    expect(fixture).toHaveLength(141);
    expect(understood).toHaveLength(133);
  });

  it('pins the values it does not understand', () => {
    expect(fixture.filter((entry) => parseHours(entry.value) === null)).toEqual([
      { id: 'n2959378716', value: 'Mo-Th 09:00-12:00,13:00-16:00; Fr 09:00-14:00 || "sowie nach Vereinbarung"' },
      { id: 'n4343226644', value: 'Fr' },
      { id: 'n6759585117', value: '"Nach Terminvereinbarung"' },
      { id: 'n8374428080', value: 'Dec-Mar off' },
      { id: 'n9935857208', value: 'Mo,Tu,Th 09:00-12:00,15:00-18:00; We 09:00-13:00||"nach Vereinbarung"' },
      { id: 'n11944895646', value: '"nach Vereinbarung"' },
      { id: 'w199343827', value: '24/7 open "Hotel" || Th-Sa 18:00+ open "Restaurant"' },
      { id: 'w370208545', value: '"Schönes Wetter"' },
    ]);
  });

  it('agrees on open and closed for every understood value, apart from the listed deviations', () => {
    const unexplained: Record<string, string[]> = {};
    const seen = new Set<string>();
    for (const entry of understood) {
      const expected = EXPECTED_DEVIATIONS[entry.id]?.dates ?? [];
      const found = deviations(entry.value);
      if (found.length > 0) seen.add(entry.id);
      const rest = found.filter((line) => !expected.some((date) => line.startsWith(date)));
      if (rest.length > 0) unexplained[entry.id] = [entry.value, ...rest.slice(0, 4), `(${String(rest.length)} total)`];
    }
    expect(unexplained).toEqual({});
    expect([...seen].sort()).toEqual(Object.keys(EXPECTED_DEVIATIONS).sort());
    expect(compared).toBeGreaterThan(400_000);
  }, 120_000);

  it('knows the same holidays except Augsburger Friedensfest', () => {
    const library = new OpeningHours('PH', NOMINATIM);
    for (let year = 2026; year <= 2035; year += 1) {
      const theirs: string[] = [];
      for (let day = 1; day <= 366; day += 1) {
        const date = new Date(year, 0, day, 12);
        if (date.getFullYear() === year && library.getState(date)) {
          theirs.push(`${String(year)}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`);
        }
      }
      // The library counts the Augsburger Friedensfest for these coordinates; it is a holiday only in the city of Augsburg.
      const expected = [...bavarianHolidays(year).keys(), `${String(year)}-08-08`].sort();
      expect(theirs).toEqual(expected);
    }
  });
});
