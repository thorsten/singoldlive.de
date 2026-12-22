import { describe, expect, it } from 'vitest';
import { ORIGIN, tileOf, toCity, toLonLat } from './geo';

describe('geo', () => {
  it('puts the origin at 0, 0 and keeps east and south positive', () => {
    expect(toCity(ORIGIN.lon, ORIGIN.lat)).toEqual({ x: 0, z: 0 });
    const east = toCity(10.7725, 48.1785);
    expect(east.x).toBeCloseTo(742.3, 1);
    expect(toCity(10.7625, 48.1685).z).toBeCloseTo(1105.74, 2);
  });

  it('converts back and forth', () => {
    const { x, z } = toCity(10.7689, 48.1786);
    const back = toLonLat(x, z);
    expect(back.lon).toBeCloseTo(10.7689, 9);
    expect(back.lat).toBeCloseTo(48.1786, 9);
  });

  it('finds the tile like the data pipeline', () => {
    expect(tileOf(0, 0)).toEqual({ i: 0, j: 0 });
    expect(tileOf(-0.1, 399.9)).toEqual({ i: -1, j: 0 });
    expect(tileOf(-323, -20)).toEqual({ i: -1, j: -1 });
  });
});
