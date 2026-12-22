import { describe, expect, it } from 'vitest';
import { chargingMarkers, pinScale, type ChargingInput } from './charging';
import { ORIGIN } from './geo';

// Selbst gebaute Beispiele in der Form von ChargingSite aus /api/live
const sites: ChargingInput[] = [
  { id: 'b', lon: ORIGIN.lon, lat: ORIGIN.lat, state: 'occupied' },
  { id: 'a', lon: ORIGIN.lon + 0.001, lat: ORIGIN.lat - 0.001, state: 'free' },
  { id: 'c', lon: ORIGIN.lon, lat: ORIGIN.lat, state: 'unknown' },
  { id: 'd', lon: Number.NaN, lat: ORIGIN.lat, state: 'free' },
];

describe('chargingMarkers', () => {
  it('colours and names each site by its state and places it on the map', () => {
    const markers = chargingMarkers(sites, false);
    expect(markers.map((m) => [m.id, m.state, m.word, m.car])).toEqual([
      ['a', 'free', 'frei', false],
      ['b', 'occupied', 'belegt', true],
      ['c', 'unknown', 'kein Status', false],
    ]);
    expect(markers[1]).toMatchObject({ x: 0, z: 0, color: '#C93A32' });
    expect(markers[0]?.x).toBeCloseTo(74.2, 0);
    expect(markers[0]?.z).toBeCloseTo(110.6, 0);
  });

  it('turns every site grey on stale data', () => {
    expect(chargingMarkers(sites, true).every((m) => m.state === 'unknown' && !m.car)).toBe(true);
  });
});

describe('pinScale', () => {
  it('hides the pin near the station and lets it grow with the distance of the camera', () => {
    expect(pinScale(0)).toBe(0);
    expect(pinScale(300)).toBe(0);
    expect(pinScale(800)).toBe(2);
    expect(pinScale(1800)).toBe(6);
    expect(pinScale(5000)).toBe(6);
  });
});
