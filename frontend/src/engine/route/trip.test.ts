import { describe, expect, it } from 'vitest';
import { encodeTestPaths } from '../../test/paths';
import type { TrainDeparture } from '../trains';
import { decodePaths } from './graph';
import { OUTSIDE, planTrip, platformTarget, UNREACHABLE, type TripRequest } from './trip';

// Selbst gebautes Beispiel: ein Weg von West nach Ost zum Bahnsteig 3 (bei x = 400), Bahnsteig 1 bei x = 380, abseits ein
// Stück ohne Verbindung
const graph = decodePaths(
  encodeTestPaths(
    [
      [0, 0],
      [400, 0],
      [900, 900],
      [950, 900],
    ],
    [
      { a: 0, b: 1, name: 'Bahnhofstraße' },
      { a: 2, b: 3 },
    ],
    [
      [1, 380, 0],
      [3, 400, 0],
    ],
  ),
);

const home = { label: 'Am Bach 1', x: 0, z: 5 };
const request = (extra: Partial<TripRequest>): TripRequest => ({ from: home, to: null, station: false, direction: 'east', ...extra });
const departure = (planned: string, extra: Partial<TrainDeparture> = {}): TrainDeparture => ({
  planned,
  expected: null,
  delayMin: 0,
  canceled: false,
  type: 'RE',
  destination: 'Augsburg Hbf',
  track: 'east',
  ...extra,
});
const now = new Date('2026-12-23T10:20:00Z');

describe('planTrip', () => {
  it('needs a start and a target', () => {
    expect(planTrip(graph, 'foot', request({ from: null, station: true }), null, now)).toEqual({ status: 'incomplete' });
    expect(planTrip(graph, 'foot', request({}), null, now)).toEqual({ status: 'incomplete' });
  });

  it('walks to the platform and says when to leave for the next train', () => {
    const trip = planTrip(graph, 'foot', request({ station: true }), { departures: [departure('2026-12-23T10:48:00Z')], stale: false }, now);
    expect(trip.status).toBe('ok');
    if (trip.status !== 'ok') {
      return;
    }
    expect(trip.target).toBe('Gleis 3, Richtung Augsburg');
    expect(trip.route.length).toBeCloseTo(405, 0);
    // 405 m bei 4,8 km/h = 5 Minuten, dazu 3 Minuten Puffer: 11:48 − 8:04 → 11:39
    expect(trip.train?.text).toBe('Geh um 11:39 Uhr los für den Zug um 11:48 Uhr nach Augsburg Hbf.');
  });

  it('shows only way and time when the train data are stale, and says when no train is left', () => {
    const stale = planTrip(graph, 'foot', request({ station: true }), { departures: [departure('2026-12-23T10:48:00Z')], stale: true }, now);
    expect(stale.status === 'ok' && stale.train).toBeNull();
    const late = planTrip(graph, 'foot', request({ station: true, direction: 'west' }), { departures: [departure('2026-12-23T10:48:00Z')], stale: false }, now);
    expect(late.status === 'ok' && late.target).toBe('Gleis 1, Richtung Süden');
    expect(late.status === 'ok' && late.train?.text).toBe('In den gemeldeten Abfahrten ist kein Zug Richtung Süden mehr zu schaffen.');
  });

  it('explains when there is no way or the point lies outside', () => {
    expect(planTrip(graph, 'foot', request({ to: { label: 'Feld', x: 925, z: 901 } }), null, now)).toEqual({ status: 'none', text: UNREACHABLE });
    expect(planTrip(graph, 'foot', request({ to: { label: 'Augsburg', x: 0, z: -5000 } }), null, now)).toEqual({ status: 'none', text: OUTSIDE });
    expect(planTrip(graph, 'foot', request({ to: home }), null, now)).toEqual({ status: 'same' });
  });

  it('has no platform target when the network does not know it', () => {
    const bare = decodePaths(encodeTestPaths([[0, 0], [10, 0]], [{ a: 0, b: 1 }]));
    expect(platformTarget(bare, 'east')).toBeNull();
    expect(planTrip(bare, 'foot', request({ station: true }), null, now)).toEqual({ status: 'incomplete' });
  });
});
