import { describe, expect, it } from 'vitest';
import type { LiveResponse } from '../api/types';
import { fixture } from '../test/api';
import { asOutdated, isOutdated, OUTDATED_AFTER_MS } from './freshness';

const live = fixture<LiveResponse>('/api/live');
const generated = Date.parse(live.generatedAt);

describe('isOutdated', () => {
  it('holds an answer for current until five minutes have passed', () => {
    expect(isOutdated(live, generated)).toBe(false);
    expect(isOutdated(live, generated + OUTDATED_AFTER_MS)).toBe(false);
    expect(isOutdated(live, generated + OUTDATED_AFTER_MS + 1)).toBe(true);
  });

  it('does not judge an answer from the future or without a time', () => {
    expect(isOutdated(live, generated - 3_600_000)).toBe(false);
    expect(isOutdated({ generatedAt: 'gestern' }, generated)).toBe(false);
    expect(isOutdated({} as LiveResponse, generated)).toBe(false);
  });
});

describe('asOutdated', () => {
  const old = asOutdated(live);

  it('names the time in the headline and keeps the four values, marked as stale', () => {
    expect(old.headline.text).toBe('Keine neuen Daten. Stand vom 22.12., 18:17 Uhr.');
    expect(old.values.map((value) => value.value)).toEqual(live.values.map((value) => value.value));
    expect(old.values.every((value) => value.stale)).toBe(true);
  });

  it('turns the town neutral like stale sources', () => {
    expect(old.trains).toMatchObject({ stale: true, departures: [] });
    expect(old.solar).toMatchObject({ stale: true, glow: null, pvKw: live.solar.pvKw });
    expect(old.charging).toMatchObject({ stale: true, chargePoints: null, live: false, available: null, occupied: null, outOfService: null, unknown: null, withoutLive: null });
    expect(old.charging.sites.map((site) => site.state)).toEqual(live.charging.sites.map(() => 'unknown'));
    expect(old.weather.stale).toBe(true);
    expect(old.trains.updatedAt).toBe(live.trains.updatedAt);
  });

  it('marks the radar as stale too, and leaves an answer without radar as it is', () => {
    const { rain: _dry, ...withoutRadar } = live;
    expect(asOutdated(withoutRadar).rain).toBeUndefined();
    // Selbst gebaut in der Form des Blocks rain von /api/live
    const rain = { updatedAt: live.generatedAt, stale: false, source: 'Radar', state: 'falling', kind: 'rain', startsAt: null, endsAt: null, mmH: 3, peakMmH: 6, text: 'Es regnet.' } as const;
    expect(asOutdated({ ...live, rain }).rain).toEqual({ ...rain, stale: true, text: null });
  });

  it('leaves the answer itself untouched', () => {
    expect(live.headline.text).toBe('Der nächste Zug nach Kempten kommt in neun Minuten.');
    expect(live.trains.departures.length).toBeGreaterThan(0);
  });
});
