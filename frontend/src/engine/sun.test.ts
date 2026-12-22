import { describe, expect, it } from 'vitest';
import { sunDirection, sunPosition } from './sun';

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
});
