import { describe, expect, it } from 'vitest';
import { BOUNDS, cameraPosition, clampView, easeInOutCubic, fitDistance, flight, houseView, PLACES, startView, tileRadius, viewAt } from './camera';

describe('camera', () => {
  it('starts on the station on a phone and on the whole town elsewhere', () => {
    expect(startView(0.5)).toMatchObject({ x: 448, distance: 290 });
    expect(startView(1.6)).toMatchObject({ x: 10, distance: 1010 });
  });

  it('keeps the target inside the town and the camera inside its limits', () => {
    const v = clampView({ x: 9999, y: -5, z: -9999, distance: 1, azimuth: 400, elevation: 90 });
    expect(v).toEqual({ x: BOUNDS.x1, y: 0, z: BOUNDS.z0, distance: 45, azimuth: 400, elevation: 84 });
  });

  it('places the camera south of the target for azimuth 0 and east for 90', () => {
    const south = cameraPosition({ x: 0, y: 0, z: 0, distance: 100, azimuth: 0, elevation: 0 });
    expect(south.z).toBeCloseTo(100, 6);
    expect(south.x).toBeCloseTo(0, 6);
    const east = cameraPosition({ x: 0, y: 0, z: 0, distance: 100, azimuth: 90, elevation: 30 });
    expect(east.x).toBeCloseTo(86.6, 1);
    expect(east.y).toBeCloseTo(50, 6);
  });

  it('moves back in narrow windows', () => {
    expect(fitDistance(PLACES.station, 2).distance).toBe(215);
    expect(fitDistance(PLACES.station, 0.5).distance).toBeCloseTo(215 * 1.9, 6);
  });

  it('flies the short way round, eases and arcs over long distances', () => {
    const from = { x: 0, y: 0, z: 0, distance: 300, azimuth: 350, elevation: 30 };
    const f = flight(from, { ...houseView(1000, 0), azimuth: 10 });
    expect(f.to.azimuth).toBe(370);
    expect(f.arc).toBeCloseTo(350, 6);
    expect(viewAt(f, 0)).toEqual(from);
    expect(viewAt(f, 99)).toMatchObject({ x: 1000, distance: 125, azimuth: 370 });
    const middle = viewAt(f, f.seconds / 2);
    expect(middle.distance).toBeGreaterThan(300);
    expect(easeInOutCubic(0.5)).toBe(0.5);
    expect(easeInOutCubic(0.25)).toBeLessThan(0.25);
  });

  it('loads more tiles the farther the camera is', () => {
    expect(tileRadius(PLACES.charging)).toBe(800);
    expect(tileRadius({ ...PLACES.sky, distance: 7500 })).toBe(5000);
  });
});
