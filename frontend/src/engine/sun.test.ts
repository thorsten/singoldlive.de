import { describe, expect, it } from 'vitest';
import { mixLight, sunDirection, sunLight, sunPosition } from './sun';

const LAT = 48.1785;
const LON = 10.7625;

describe('sun', () => {
  it('follows the seasons at noon like the backend (SunCalculatorTest)', () => {
    const winter = sunPosition(new Date('2026-12-22T11:15:00Z'), LAT, LON);
    const summer = sunPosition(new Date('2026-06-21T11:15:00Z'), LAT, LON);
    expect(winter.elevation).toBeCloseTo(18.4, 0);
    expect(summer.elevation).toBeCloseTo(65.3, 0);
    expect(Math.abs(winter.azimuth - 180)).toBeLessThan(3);
    expect(sunPosition(new Date('2026-12-22T23:15:00Z'), LAT, LON).elevation).toBeLessThan(-50);
  });

  it('is in the east in the morning and points up at noon', () => {
    const morning = sunPosition(new Date('2026-06-21T05:00:00Z'), LAT, LON);
    expect(morning.azimuth).toBeGreaterThan(60);
    expect(morning.azimuth).toBeLessThan(120);

    const noon = sunDirection(new Date('2026-06-21T11:15:00Z'), LAT, LON);
    expect(Math.hypot(noon.x, noon.y, noon.z)).toBeCloseTo(1, 10);
    expect(noon.y).toBeGreaterThan(0.9);
    // Mittags steht die Sonne im Süden: z (Süden) positiv
    expect(noon.z).toBeGreaterThan(0);
    const evening = sunDirection(new Date('2026-06-21T18:00:00Z'), LAT, LON);
    // Abends im Westen: x (Osten) negativ
    expect(evening.x).toBeLessThan(0);
  });

  it('gives direction and elevation together for the light of the scene', () => {
    const time = new Date('2026-06-21T11:15:00Z');
    const light = sunLight(time, LAT, LON);
    expect(light).toMatchObject(sunDirection(time, LAT, LON));
    expect(light.elevation).toBe(sunPosition(time, LAT, LON).elevation);
  });

  it('mixes two positions of the sun for the short fade of the preview', () => {
    const morning = sunLight(new Date('2026-06-21T06:00:00Z'), LAT, LON);
    const noon = sunLight(new Date('2026-06-21T11:15:00Z'), LAT, LON);
    expect(mixLight(morning, noon, 0)).toMatchObject({ x: expect.closeTo(morning.x, 10), y: expect.closeTo(morning.y, 10), elevation: expect.closeTo(morning.elevation, 8) });
    expect(mixLight(morning, noon, 1).elevation).toBeCloseTo(noon.elevation, 8);
    expect(mixLight(morning, noon, 2).z).toBeCloseTo(noon.z, 10);
    const half = mixLight(morning, noon, 0.5);
    expect(Math.hypot(half.x, half.y, half.z)).toBeCloseTo(1, 10);
    expect(half.elevation).toBeGreaterThan(morning.elevation);
    expect(half.elevation).toBeLessThan(noon.elevation);
    // Genau entgegengesetzt gibt es keine Mitte: dann gleich das Ziel
    const up = { x: 0, y: 1, z: 0, elevation: 90 };
    const down = { x: 0, y: -1, z: 0, elevation: -90 };
    expect(mixLight(up, down, 0.5)).toBe(down);
  });
});
