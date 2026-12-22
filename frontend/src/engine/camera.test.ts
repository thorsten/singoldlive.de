import { describe, expect, it } from 'vitest';
import { BOUNDS, cameraPosition, clampView, easeInOutCubic, fitDistance, flight, focusAlongView, houseView, PLACES, startView, targetCorrection, tileCentre, tileRadius, viewAt } from './camera';

describe('camera', () => {
  it('starts on the station on a phone and on the whole town elsewhere', () => {
    expect(startView(0.5)).toMatchObject({ x: 448, distance: 290 });
    expect(startView(1.6)).toMatchObject({ x: 10, distance: 1010 });
  });

  it('keeps the target inside the town and the camera inside its limits', () => {
    const v = clampView({ x: 9999, y: -5, z: -9999, distance: 1, azimuth: 400, elevation: 90 });
    expect(v).toEqual({ x: BOUNDS.x1, y: 0, z: BOUNDS.z0, distance: 20, azimuth: 400, elevation: 84 });
  });

  it('pulls a wandering target back into the town and down to the ground', () => {
    expect(targetCorrection(0, 10, 0)).toEqual({ dx: 0, dy: 0, dz: 0 });
    expect(targetCorrection(BOUNDS.x1 + 300, -40, BOUNDS.z0 - 5)).toEqual({ dx: -300, dy: 40, dz: 5 });
    expect(targetCorrection(BOUNDS.x0 - 1, 500, BOUNDS.z1 + 2)).toEqual({ dx: 1, dy: -420, dz: -2 });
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

  it('moves the loading circle ahead of the target when looking flat', () => {
    // Von Süden flach nach Norden: Mitte rückt nach Norden (z kleiner)
    const flat = tileCentre({ x: 0, y: 0, z: 0, distance: 1000, azimuth: 0, elevation: 0 });
    expect(flat.x).toBeCloseTo(0, 6);
    expect(flat.z).toBeCloseTo(-1100, 6);
    // Von Osten: Mitte rückt nach Westen
    expect(tileCentre({ x: 0, y: 0, z: 0, distance: 1000, azimuth: 90, elevation: 60 }).x).toBeCloseTo(-550, 6);
    // Von oben bleibt sie fast beim Blickpunkt
    expect(Math.abs(tileCentre({ x: 5, y: 0, z: 5, distance: 1000, azimuth: 0, elevation: 89.9 }).z - 5)).toBeLessThan(2);
  });
});

describe('focusAlongView', () => {
  it('puts the target on the view axis at the depth of the surface under the pointer', () => {
    const camera = { x: 0, y: 100, z: 0 };
    const target = { x: 0, y: 0, z: 100 };
    // Treffer genau auf der Achse, halbe Strecke: Blickpunkt rückt heran
    const near = focusAlongView(camera, target, { x: 0, y: 50, z: 50 });
    expect(near?.y).toBeCloseTo(50, 6);
    expect(near?.z).toBeCloseTo(50, 6);
    // Treffer neben der Achse: zählt seine Tiefe entlang der Achse
    const side = focusAlongView(camera, target, { x: 30, y: 50, z: 50 });
    expect(side?.x).toBeCloseTo(0, 6);
    expect(side?.y).toBeCloseTo(50, 6);
    // Blickpunkt schwebt vor dem Boden: rückt weiter weg, auf den Boden
    const far = focusAlongView(camera, { x: 0, y: 80, z: 20 }, { x: 0, y: 0, z: 100 });
    expect(far?.y).toBeCloseTo(0, 6);
    expect(far?.z).toBeCloseTo(100, 6);
  });

  it('leaves the target alone without a hit or when the surface is closer than the minimum distance', () => {
    const camera = { x: 0, y: 100, z: 0 };
    const target = { x: 0, y: 0, z: 100 };
    expect(focusAlongView(camera, target, null)).toBeNull();
    expect(focusAlongView(camera, target, { x: 0, y: 95, z: 5 }, 20)).toBeNull();
  });
});
