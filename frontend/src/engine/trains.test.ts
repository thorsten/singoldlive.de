import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodeTile } from './decode';
import { APPEAR, ARRIVE, LEAVE, Route, STATION, trackRoutes, trainLabel, trainPosition, trainStates, type TrainDeparture } from './trains';

function routes() {
  const bytes = readFileSync(join(__dirname, '..', '..', '..', 'public', 'city', 'osm', 'trains.bin'));
  const tile = decodeTile(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  return trackRoutes(tile.trains);
}

const NOW = new Date('2026-12-22T12:00:00Z');
const at = (seconds: number) => new Date(NOW.getTime() + seconds * 1000).toISOString();
// Selbst gebautes Beispiel in der Form von Departure aus /api/live
const departure = (seconds: number, extra: Partial<TrainDeparture> = {}): TrainDeparture => ({
  planned: at(seconds),
  expected: null,
  delayMin: 0,
  canceled: false,
  type: 'RE',
  destination: 'Augsburg Hbf',
  track: 'east',
  ...extra,
});

describe('Route', () => {
  it('measures, interpolates and finds the nearest point', () => {
    const route = new Route([
      [0, 0],
      [10, 0],
      [10, 10],
    ]);
    expect(route.length).toBe(20);
    expect(route.pointAt(15)).toEqual({ x: 10, z: 5, angle: Math.PI / 2 });
    expect(route.pointAt(-5)).toMatchObject({ x: 0, z: 0 });
    expect(route.pointAt(99)).toMatchObject({ x: 10, z: 10 });
    expect(route.nearest(4, 3)).toBeCloseTo(4, 6);
    expect(route.nearest(12, 8)).toBeCloseTo(18, 6);
  });
});

describe('trackRoutes', () => {
  it('puts northbound trains on the eastern track and southbound on the western one', () => {
    const tracks = routes();
    expect(tracks).not.toBeNull();
    const { east, west } = tracks as NonNullable<typeof tracks>;
    const eastAtStation = east.pointAt(east.nearest(STATION.x, STATION.z));
    const westAtStation = west.pointAt(west.nearest(STATION.x, STATION.z));
    expect(eastAtStation.x).toBeGreaterThan(westAtStation.x);
    // Beide Gleise liegen am Bahnsteig, wenige Meter auseinander
    expect(Math.hypot(eastAtStation.x - STATION.x, eastAtStation.z - STATION.z)).toBeLessThan(30);
    expect(Math.hypot(eastAtStation.x - westAtStation.x, eastAtStation.z - westAtStation.z)).toBeLessThan(15);
    // Fahrtrichtung: östlich nach Norden (z kleiner), westlich nach Süden
    expect(east.pointAt(east.length).z).toBeLessThan(east.pointAt(0).z);
    expect(west.pointAt(west.length).z).toBeGreaterThan(west.pointAt(0).z);
    // Der Halt liegt mitten auf der Strecke, Ein- und Ausfahrt sind lang genug
    expect(east.nearest(STATION.x, STATION.z)).toBeGreaterThan(500);
    expect(east.length - east.nearest(STATION.x, STATION.z)).toBeGreaterThan(500);
  });

  it('needs two routes', () => {
    expect(trackRoutes([])).toBeNull();
    // Schon richtig herum: bleibt, wie er ist
    const turned = trackRoutes([
      [0, 100, 0, -100],
      [100, -100, 100, 100],
    ]);
    expect(turned?.east.points[0]).toEqual([10, 10]);
    expect(turned?.west.points[0]).toEqual([0, -10]);
  });
});

describe('trainLabel', () => {
  it('names the kind of train, the destination and the delay, no operator', () => {
    expect(trainLabel(departure(0))).toEqual({ title: 'RE Augsburg Hbf', delay: 'pünktlich' });
    expect(trainLabel(departure(0, { delayMin: 6, type: 'BRB', destination: 'Füssen' }))).toEqual({ title: 'BRB Füssen', delay: '+6 min' });
    expect(trainLabel(departure(0, { canceled: true })).delay).toBe('fällt aus');
  });
});

describe('trainStates', () => {
  it('shows a train from 90 seconds before departure until it has left', () => {
    expect(trainStates([departure(APPEAR + 1)], NOW, false)).toEqual([]);
    expect(trainStates([departure(APPEAR)], NOW, false)[0]).toMatchObject({ phase: 'arriving', progress: 0 });
    expect(trainStates([departure(APPEAR - ARRIVE / 2)], NOW, false)[0]).toMatchObject({ phase: 'arriving', progress: 0.5 });
    expect(trainStates([departure(10)], NOW, false)[0]?.phase).toBe('standing');
    expect(trainStates([departure(-LEAVE / 2)], NOW, false)[0]).toMatchObject({ phase: 'leaving', progress: 0.5 });
    expect(trainStates([departure(-LEAVE - 1)], NOW, false)).toEqual([]);
  });

  it('uses the expected time, one train per track, the closest wins', () => {
    const late = departure(-600, { expected: at(30), delayMin: 10 });
    expect(trainStates([late], NOW, false)[0]?.departure).toBe(late);
    const states = trainStates([departure(60), departure(5), departure(20, { track: 'west' })], NOW, false);
    expect(states.map((s) => s.track)).toEqual(['east', 'west']);
    expect(states[0]?.phase).toBe('standing');
    expect(Date.parse(states[0]?.departure.planned ?? '')).toBe(NOW.getTime() + 5000);
  });

  it('shows no trains on stale data, skips broken times and keeps cancelled ones only as a sign', () => {
    expect(trainStates([departure(10)], NOW, true)).toEqual([]);
    expect(trainStates([departure(10, { planned: 'kaputt' })], NOW, false)).toEqual([]);
    const cancelled = trainStates([departure(10, { canceled: true })], NOW, false)[0];
    expect(cancelled?.canceled).toBe(true);
    // Ausgefallen: nach der Abfahrtszeit verschwindet auch das Schild
    expect(trainStates([departure(-1, { canceled: true })], NOW, false)).toEqual([]);
  });
});

describe('trainPosition', () => {
  const state = (phase: 'arriving' | 'standing' | 'leaving', progress: number, canceled = false) => ({
    track: 'east' as const,
    departure: departure(0),
    canceled,
    phase,
    progress,
  });

  it('brakes into the platform, stands and speeds out past the end', () => {
    expect(trainPosition(state('arriving', 0), 1000, 3000, false)).toBe(0);
    expect(trainPosition(state('arriving', 0.5), 1000, 3000, false)).toBe(750);
    expect(trainPosition(state('arriving', 1), 1000, 3000, false)).toBe(1000);
    expect(trainPosition(state('standing', 0.3), 1000, 3000, false)).toBe(1000);
    expect(trainPosition(state('leaving', 1), 1000, 3000, false)).toBe(3120);
    expect(trainPosition(state('standing', 0.3, true), 1000, 3000, false)).toBeNull();
  });

  it('jumps instead of driving with reduced motion', () => {
    expect(trainPosition(state('arriving', 0.1), 1000, 3000, true)).toBe(1000);
    expect(trainPosition(state('leaving', 0.1), 1000, 3000, true)).toBeNull();
  });
});

describe('cars on the track height', () => {
  it('sits between the axles, lifted and tilted with the track', async () => {
    const { Route, carPlacement, CAR_LIFT, AXLE } = await import('./trains');
    const route = new Route([[0, 0], [100, 0]]);
    const flat = carPlacement(route, 50);
    expect(flat).toEqual({ x: 50, y: CAR_LIFT, z: 0, yaw: -0, pitch: 0 });
    const rising = carPlacement(route, 50, (x) => x / 100);
    expect(rising.y).toBeCloseTo(0.5 + CAR_LIFT);
    expect(rising.pitch).toBeCloseTo(Math.atan2((2 * AXLE) / 100, 2 * AXLE));
  });
});
