import { describe, expect, it } from 'vitest';
import { inSpike, parseView, PLATE_BELOW, SPIKE_BOUNDS, SPIKE_VIEW, spikeFromUrl, spikeStatus } from './spike';

describe('terrain spike switch', () => {
  it('is off without the parameter and outside development and tests', () => {
    expect(spikeFromUrl('', true)).toBeNull();
    expect(spikeFromUrl('?gelaende=ja', true)).toBeNull();
    expect(spikeFromUrl('?gelaende=1', false)).toBeNull();
  });

  it('turns the terrain on for the whole town or shows the same town flat', () => {
    expect(spikeFromUrl('?gelaende=1', true)).toEqual({ terrain: true, cutout: false });
    expect(spikeFromUrl('?gelaende=0&blick=unsinn&ausschnitt=0', true)).toEqual({ terrain: false, cutout: false });
    expect(spikeFromUrl('?gelaende=1&blick=-700,100,420,-90,15', true)?.view).toEqual({ x: -700, y: 0, z: 100, distance: 420, azimuth: -90, elevation: 15 });
  });

  it('keeps the cutout of eight tiles for the picture pairs', () => {
    expect(spikeFromUrl('?gelaende=1&ausschnitt=1', true)).toEqual({ terrain: true, cutout: true, view: SPIKE_VIEW });
    expect(spikeFromUrl('?gelaende=0&ausschnitt=1&blick=unsinn', true)).toEqual({ terrain: false, cutout: true, view: SPIKE_VIEW });
    // Die Platte unter fernen Kacheln liegt unter dem tiefsten Boden der Stadt (540,4 m, also −11,6 m)
    expect(PLATE_BELOW).toBeLessThan(-11.6);
  });

  it('reads a view with or without the height of the target', () => {
    expect(parseView('1,2,3,4,5,6')).toEqual({ x: 1, y: 2, z: 3, distance: 4, azimuth: 5, elevation: 6 });
    expect(parseView(null)).toBeNull();
    expect(parseView('1,2,3')).toBeNull();
    expect(parseView('1,2,,4,5')).toBeNull();
    expect(parseView('1,2,0,4,5')).toBeNull();
    expect(parseView('1,2,x,4,5')).toBeNull();
  });

  it('covers eight tiles: i −3 to 0, j −1 to 0', () => {
    const tiles = [-4, -3, -2, -1, 0, 1].flatMap((i) => [-2, -1, 0, 1].map((j) => ({ i, j })));
    const inside = tiles.filter(inSpike);
    expect(inside.length).toBe(8);
    expect(Math.min(...inside.map((t) => t.i * 400))).toBe(SPIKE_BOUNDS.x0);
    expect(Math.max(...inside.map((t) => (t.i + 1) * 400))).toBe(SPIKE_BOUNDS.x1);
    expect(Math.min(...inside.map((t) => t.j * 400))).toBe(SPIKE_BOUNDS.z0);
    expect(Math.max(...inside.map((t) => (t.j + 1) * 400))).toBe(SPIKE_BOUNDS.z1);
  });

  it('writes the numbers for the screen', () => {
    expect(spikeStatus(true, { fps: '58', triangles: '412300', calls: '61', workerMs: '840', tiles: '8' })).toBe(
      'Gelände an · 58 Bilder/s · 412.300 Dreiecke · 61 Zeichenaufrufe · 8 Kacheln · Worker 840 ms',
    );
    expect(spikeStatus(false, {})).toBe('Gelände aus · – Bilder/s · – Dreiecke · – Zeichenaufrufe · – Kacheln · Worker – ms');
  });
});
