import { describe, expect, it } from 'vitest';
import type { TrainDeparture } from '../trains';
import { catchableTrain, catchText, durationText, lengthText, PLATFORMS } from './station';

// Selbst gebautes Beispiel im Format von /api/live (Teil TrainDeparture)
const train = (planned: string, track: 'east' | 'west', extra: Partial<TrainDeparture> = {}): TrainDeparture => ({
  planned,
  expected: null,
  delayMin: 0,
  canceled: false,
  type: 'RE',
  destination: track === 'east' ? 'Augsburg Hbf' : 'Buchloe',
  track,
  ...extra,
});

describe('catchableTrain', () => {
  const now = new Date('2026-12-23T10:20:00Z'); // 11:20 Uhr in Schwabmünchen

  it('picks the next train per direction that is still reachable with 3 minutes to spare', () => {
    const list = [train('2026-12-23T10:30:00Z', 'east'), train('2026-12-23T10:48:00Z', 'east'), train('2026-12-23T10:35:00Z', 'west')];
    const found = catchableTrain(list, 'east', now, 14 * 60);
    expect(found?.departure.planned).toBe('2026-12-23T10:48:00Z');
    expect(found?.leaveAt.toISOString()).toBe('2026-12-23T10:31:00.000Z');
    expect(catchText(found!)).toEqual({ text: 'Geh um 11:31 Uhr los für den Zug um 11:48 Uhr nach Augsburg Hbf.', delay: null });
    expect(catchableTrain(list, 'west', now, 5 * 60)?.departure.destination).toBe('Buchloe');
  });

  it('does not count delays in, only names them, and skips cancelled trains', () => {
    const list = [
      train('2026-12-23T10:30:00Z', 'east', { canceled: true }),
      train('2026-12-23T10:40:00Z', 'east', { delayMin: 6, expected: '2026-12-23T10:46:00Z' }),
    ];
    const found = catchableTrain(list, 'east', now, 10 * 60);
    expect(found?.leaveAt.toISOString()).toBe('2026-12-23T10:27:00.000Z');
    expect(catchText(found!).delay).toBe('Zurzeit 6 min später gemeldet; Verspätungen können schrumpfen.');
  });

  it('rounds the time to leave down to the minute', () => {
    const found = catchableTrain([train('2026-12-23T10:48:00Z', 'east')], 'east', now, 14 * 60 + 20);
    expect(found?.leaveAt.toISOString()).toBe('2026-12-23T10:30:00.000Z');
  });

  it('has nothing after the last train of the day', () => {
    const late = new Date('2026-12-23T22:10:00Z');
    const list = [train('2026-12-23T22:20:00Z', 'east'), train('bad', 'east')];
    expect(catchableTrain(list, 'east', late, 8 * 60)).toBeNull();
    expect(catchableTrain(list, 'east', late, 5 * 60)?.leaveAt.toISOString()).toBe('2026-12-23T22:12:00.000Z');
    expect(catchableTrain([], 'west', late, 60)).toBeNull();
  });

  it('knows which platform serves which direction', () => {
    expect(PLATFORMS.east).toEqual({ platform: 3, label: 'Richtung Augsburg' });
    expect(PLATFORMS.west.platform).toBe(1);
  });
});

describe('texts', () => {
  it('says how long it takes', () => {
    expect(durationText(10)).toBe('etwa 1 Minute');
    expect(durationText(14 * 60 + 10)).toBe('etwa 14 Minuten');
    expect(durationText(60 * 60)).toBe('etwa 1 Stunde');
    expect(durationText(125 * 60)).toBe('etwa 2 Stunden 5 Minuten');
    expect(durationText(61 * 60)).toBe('etwa 1 Stunde 1 Minute');
  });

  it('says how far it is', () => {
    expect(lengthText(3)).toBe('10 m');
    expect(lengthText(846)).toBe('850 m');
    expect(lengthText(2091)).toBe('2,1 km');
  });
});
