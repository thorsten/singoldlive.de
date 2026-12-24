import { describe, expect, it } from 'vitest';
import { WAYS } from '../geometry/ground';
import { BAND_LIFT, BAND_WIDTH, routeBand, routeView, walkerAt, walkerSeconds } from './draw';

// Selbst gebautes Beispiel: 100 m nach Osten, davon 20 m in einer Unterführung
const points = [
  { x: 0, z: 0, tunnel: false },
  { x: 80, z: 0, tunnel: true },
  { x: 100, z: 0, tunnel: false },
];

describe('band height', () => {
  it('lies above every street, path and track, so no street covers the route from close up', () => {
    const highest = Math.max(...Object.values(WAYS).map((way) => way.y));
    expect(BAND_LIFT).toBeGreaterThan(highest);
  });
});

describe('routeBand', () => {
  it('lies just above the ground and follows the terrain', () => {
    const flat = routeBand(points);
    expect(flat.solid.length).toBe(10 * 2 * 9);
    expect(flat.solid[1]).toBeCloseTo(BAND_LIFT);
    expect(flat.solid[2]).toBeCloseTo(-BAND_WIDTH / 2);
    const hilly = routeBand(points, (x) => x / 10);
    expect(hilly.solid[4]).toBeCloseTo(0.8 + BAND_LIFT);
  });

  it('faces up, so the camera above sees it', () => {
    const t = routeBand(points).solid;
    for (let k = 0; k < 18; k += 9) {
      const [ax, ay, az, bx, by, bz, cx, cy, cz] = [...t.slice(k, k + 9)] as number[];
      const ny = (bz! - az!) * (cx! - ax!) - (bx! - ax!) * (cz! - az!);
      expect(ny, `triangle ${k / 9}`).toBeGreaterThan(0);
      void ay;
      void by;
      void cy;
    }
  });

  it('is dashed in underpasses', () => {
    const band = routeBand(points);
    // 20 m: Striche bei 0, 7 und 14 m
    expect(band.dashed.length).toBe(3 * 2 * 9);
  });

  it('skips points on top of each other', () => {
    expect(routeBand([points[0]!, points[0]!]).solid.length).toBe(0);
  });
});

describe('routeView', () => {
  it('centres the route and keeps it in the picture', () => {
    const view = routeView(points, 1.6);
    expect(view.x).toBe(50);
    expect(view.z).toBe(0);
    expect(view.distance).toBeGreaterThanOrEqual(120);
    const long = routeView([{ x: 0, z: 0 }, { x: 0, z: 2000 }], 1.6);
    const narrow = routeView([{ x: 0, z: 0 }, { x: 2000, z: 0 }], 0.5);
    expect(long.distance).toBeGreaterThan(2000);
    expect(narrow.distance).toBeGreaterThan(long.distance);
    expect(routeView([], 1).distance).toBe(1000);
    // Die Tafel verdeckt links oder oben einen Teil: weiter weg, Blickpunkt zur Tafel hin verschoben
    const left = routeView([{ x: 0, z: 0 }, { x: 0, z: 2000 }], 1.6, 'left');
    expect(left.distance).toBeGreaterThan(long.distance);
    expect(left.x).toBeLessThan(0);
    const top = routeView([{ x: 0, z: 0 }, { x: 0, z: 2000 }], 0.5, 'top');
    expect(top.z).toBeLessThan(1000);
    expect(top.x).toBe(0);
  });
});

describe('walker', () => {
  it('walks the route once and then rests', () => {
    expect(walkerSeconds(100)).toBe(3);
    expect(walkerSeconds(5000)).toBe(9);
    expect(walkerAt(points, 0)).toMatchObject({ x: 0, z: 0 });
    expect(walkerAt(points, 1.5)?.x).toBeCloseTo(50);
    expect(walkerAt(points, 1.5, () => 2)?.y).toBe(2);
    expect(walkerAt(points, 3.1)).toBeNull();
    expect(walkerAt([{ x: 1, z: 1 }], 0)).toBeNull();
  });
});
