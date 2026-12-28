import { describe, expect, it } from 'vitest';
import { cameraPosition, clampView, fitDistance, PLACES, startView, type View } from './camera';
import { TOUR, TOUR_SECONDS, tourFrom, tourView } from './tour';

const WIDE = 16 / 9;

function gap(a: View, b: View): number {
  const p = cameraPosition(a);
  const q = cameraPosition(b);
  return Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) + Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

describe('tourView', () => {
  it('starts with the whole town as the start page shows it', () => {
    expect(tourView(0, WIDE)).toEqual(fitDistance(startView(WIDE), WIDE));
  });

  it('shows the whole town on an upright screen too, from further away', () => {
    const view = tourView(0, 0.5625);
    expect(view.x).toBe(startView(WIDE).x);
    expect(view.distance).toBeGreaterThan(startView(WIDE).distance);
  });

  it('turns once around the town per loop', () => {
    const quarter = tourView(TOUR_SECONDS / 4, WIDE);
    expect(quarter.azimuth - tourView(0, WIDE).azimuth).toBeCloseTo(90, 6);
  });

  it('comes close to the station in the first half and to the town centre in the second', () => {
    const station = tourView(TOUR.town + TOUR.blend + TOUR.near / 2, WIDE);
    expect(station.x).toBeCloseTo(PLACES.station.x, 6);
    expect(station.z).toBeCloseTo(PLACES.station.z, 6);
    expect(station.distance).toBeCloseTo(PLACES.station.distance, 6);
    const centre = tourView(TOUR_SECONDS / 2 + TOUR.town + TOUR.blend + TOUR.near / 2, WIDE);
    expect(centre.x).toBeLessThan(-200);
    expect(centre.distance).toBeLessThan(400);
  });

  it('is back at the whole town between the two places', () => {
    const view = tourView(TOUR_SECONDS / 2 + 1, WIDE);
    expect(view.distance).toBeCloseTo(tourView(0, WIDE).distance, 6);
  });

  it('never jumps, also not where the loop starts again', () => {
    const step = 1 / 30;
    let previous = tourView(-step, WIDE);
    let longest = 0;
    for (let t = 0; t <= TOUR_SECONDS + 1; t += step) {
      const view = tourView(t, WIDE);
      longest = Math.max(longest, gap(previous, view));
      previous = view;
    }
    // 30 Bilder je Sekunde: höchstens 6 m je Bild, also unter 180 m/s auch im Übergang
    expect(longest).toBeLessThan(6);
  });

  it('stays inside the limits of the free camera', () => {
    for (let t = 0; t < TOUR_SECONDS; t += 0.5) {
      const view = tourView(t, WIDE);
      expect(clampView(view)).toEqual(view);
    }
  });
});

describe('tourFrom', () => {
  const from: View = { x: 448, y: 512, z: -55, distance: 290, azimuth: 28, elevation: 32 };
  const height = () => 500;

  it('starts at the view the camera has', () => {
    expect(tourFrom(from, 0, WIDE, height)).toEqual(from);
  });

  it('follows the tour above the ground once it has caught up', () => {
    const view = tourFrom(from, TOUR.lead + 20, WIDE, height);
    expect(view).toEqual({ ...tourView(TOUR.lead + 20, WIDE), y: tourView(TOUR.lead + 20, WIDE).y + 500 });
  });

  it('takes the short way round while it catches up', () => {
    const behind = { ...from, azimuth: 350 };
    const view = tourFrom(behind, TOUR.lead / 2, WIDE, height);
    const goal = tourView(TOUR.lead / 2, WIDE).azimuth;
    const apart = Math.abs(((((view.azimuth - goal + 180) % 360) + 360) % 360) - 180);
    expect(apart).toBeLessThan(30);
  });

  it('does not jump while it catches up', () => {
    const step = 1 / 30;
    let previous = tourFrom(from, 0, WIDE, height);
    for (let t = step; t <= TOUR.lead + 1; t += step) {
      const view = tourFrom(from, t, WIDE, height);
      expect(gap(previous, view)).toBeLessThan(12);
      previous = view;
    }
  });
});
