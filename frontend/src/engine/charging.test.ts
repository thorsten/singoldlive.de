import { describe, expect, it } from 'vitest';
import { chargingMarkers, chargingSign, LABEL_DISTANCE, type ChargingInput } from './charging';
import { ORIGIN } from './geo';

// Selbst gebaute Beispiele in der Form von ChargingSite aus /api/live
const sites: ChargingInput[] = [
  { id: 'b', lon: ORIGIN.lon, lat: ORIGIN.lat, state: 'occupied' },
  { id: 'a', name: 'Musterstraße 1', lon: ORIGIN.lon + 0.001, lat: ORIGIN.lat - 0.001, state: 'free' },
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
    expect(markers[1]).toMatchObject({ x: 0, z: 0, color: '#C93A32', title: 'Ladesäule: belegt' });
    expect(markers[0]?.title).toBe('Ladesäule Musterstraße 1: frei');
    expect(markers[0]?.x).toBeCloseTo(74.2, 0);
    expect(markers[0]?.z).toBeCloseTo(110.6, 0);
  });

  it('turns every site grey on stale data', () => {
    expect(chargingMarkers(sites, true).every((m) => m.state === 'unknown' && !m.car)).toBe(true);
  });
});

describe('chargingSign', () => {
  it('shows the word near the site and a small sign from afar', () => {
    expect(chargingSign(0)).toBe('label');
    expect(chargingSign(LABEL_DISTANCE - 1)).toBe('label');
    expect(chargingSign(LABEL_DISTANCE)).toBe('dot');
    expect(chargingSign(5000)).toBe('dot');
  });

  it('gives every state its own shape, so colour is never the only cue', () => {
    expect(chargingMarkers(sites, false).map((m) => m.shape)).toEqual(['circle', 'square', 'ring']);
  });
});

describe('charging sites on the ground', () => {
  it('stand at the height of the ground', async () => {
    const { chargingMarkers } = await import('./charging');
    const [marker] = chargingMarkers([{ id: 'a', name: null, lon: 10.7625, lat: 48.1785, state: 'free' }], false, () => 4.5);
    expect(marker?.y).toBe(4.5);
    expect(chargingMarkers([{ id: 'a', name: null, lon: 10.7625, lat: 48.1785, state: 'free' }], false)[0]?.y).toBe(0);
  });
});
