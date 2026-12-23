import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BOUNDS } from './camera';
import { ORIGIN } from './geo';
import {
  blendAt,
  decodeRadar,
  gridPosition,
  MAX_GAP_MS,
  RAIN_AREA,
  radarLabel,
  townRain,
  VEIL_MARGIN,
  veilPosts,
  WET_SIZE,
  wetGrid,
  wetnessAt,
  type RadarResponse,
} from './radar';

/** Antwort von /api/radar aus dem Backend; die Front dahinter ist selbst gebaut (e2e/fixtures/README.md) */
const front = JSON.parse(readFileSync(join(__dirname, '..', '..', 'e2e', 'fixtures', 'radar-front.json'), 'utf8')) as RadarResponse;
const none = JSON.parse(readFileSync(join(__dirname, '..', '..', 'e2e', 'fixtures', 'radar-none.json'), 'utf8')) as RadarResponse;
const RUN = Date.parse('2026-12-21T18:15:00+00:00');
const MINUTE = 60_000;

function field() {
  const decoded = decodeRadar(front);
  if (decoded === null) {
    throw new Error('fixture does not decode');
  }
  return decoded;
}

describe('gridPosition', () => {
  it('finds the town at column 39.8 and row 40.2, as Bright Sky names it', () => {
    const town = gridPosition(front.corners, 81, 81, ORIGIN.lon, ORIGIN.lat);
    expect(town.x).toBeCloseTo(39.8, 1);
    expect(town.y).toBeCloseTo(40.2, 1);
    expect(front.town).toEqual({ x: 39.82, y: 40.16 });
  });

  it('puts the corners on the corners', () => {
    const [nw, , se] = front.corners as [number[], number[], number[]];
    expect(gridPosition(front.corners, 81, 81, nw[0] ?? 0, nw[1] ?? 0).x).toBeCloseTo(0, 6);
    expect(gridPosition(front.corners, 81, 81, se[0] ?? 0, se[1] ?? 0)).toEqual({ x: expect.closeTo(81, 6) as number, y: expect.closeTo(81, 6) as number });
  });
});

describe('decodeRadar', () => {
  it('reads all frames in order with the flag for the forecast', () => {
    const decoded = field();
    expect(decoded.frames).toHaveLength(31);
    expect(decoded.frames[0]?.time).toBe(RUN - 30 * MINUTE);
    expect(decoded.frames.filter((frame) => frame.forecast)).toHaveLength(24);
    expect(decoded.frames[6]?.forecast).toBe(false);
    expect(decoded.frames[7]?.forecast).toBe(true);
    expect(decoded.frames[0]?.levels).toHaveLength(81 * 81);
  });

  it('maps metres of the town to cells of about 935 m', () => {
    const { grid } = field();
    expect(grid.c).toBeCloseTo(39.82, 1);
    expect(grid.r).toBeCloseTo(40.16, 1);
    expect(1 / grid.cx).toBeGreaterThan(900);
    expect(1 / grid.cx).toBeLessThan(970);
    expect(1 / grid.rz).toBeGreaterThan(900);
    expect(1 / grid.rz).toBeLessThan(970);
  });

  it('says nothing without a usable answer', () => {
    expect(decodeRadar(null)).toBeNull();
    expect(decodeRadar(undefined)).toBeNull();
    expect(decodeRadar(none)).toBeNull();
    expect(decodeRadar({ ...front, stale: true })).toBeNull();
    expect(decodeRadar({ ...front, corners: [[10, 48]] })).toBeNull();
    expect(decodeRadar({ ...front, width: 1 })).toBeNull();
    expect(decodeRadar({ ...front, frames: [{ time: 'x', forecast: false, levels: '' }] })).toBeNull();
    expect(decodeRadar({ ...front, frames: [{ time: front.frames[0]?.time ?? '', forecast: false, levels: '%%%' }] })).toBeNull();
  });

  it('skips frames of the wrong size', () => {
    const decoded = decodeRadar({ ...front, frames: [...front.frames.slice(0, 2), { time: '2026-12-21T18:00:00+00:00', forecast: false, levels: 'AAAA' }] });
    expect(decoded?.frames).toHaveLength(2);
  });
});

describe('blendAt', () => {
  it('lets the clock pick the picture and blends to the next', () => {
    const decoded = field();
    const blend = blendAt(decoded, RUN + 2 * MINUTE);
    expect(blend?.from.time).toBe(RUN);
    expect(blend?.to.time).toBe(RUN + 5 * MINUTE);
    expect(blend?.share).toBeCloseTo(0.4);
    expect(blend?.to.forecast).toBe(true);
  });

  it('has no picture before the first, without a field, or long after the last', () => {
    const decoded = field();
    expect(blendAt(null, RUN)).toBeNull();
    expect(blendAt(decoded, RUN - 31 * MINUTE)).toBeNull();
    const last = RUN + 120 * MINUTE;
    expect(blendAt(decoded, last + MAX_GAP_MS)?.share).toBe(0);
    expect(blendAt(decoded, last + MAX_GAP_MS + 1)).toBeNull();
  });
});

describe('wetness over the town', () => {
  const at = (minutes: number) => {
    const decoded = field();
    const blend = blendAt(decoded, RUN + minutes * MINUTE);
    if (blend === null) {
      throw new Error('no picture');
    }
    return { decoded, blend };
  };

  it('is dry while the front is still west of the town', () => {
    const { decoded, blend } = at(-30);
    expect(townRain(decoded, blend)).toEqual({ west: 0, east: 0, max: expect.any(Number) as number });
    expect(wetnessAt(decoded, blend, 0, 0)).toBe(0);
  });

  it('is wet in the west first and everywhere once the front is through', () => {
    const arriving = at(15);
    const half = townRain(arriving.decoded, arriving.blend);
    expect(half.west).toBeGreaterThan(0.2);
    expect(half.east).toBeLessThan(0.1);
    expect(wetnessAt(arriving.decoded, arriving.blend, BOUNDS.x0, 0)).toBeGreaterThan(wetnessAt(arriving.decoded, arriving.blend, BOUNDS.x1, 0));

    const through = at(45);
    const whole = townRain(through.decoded, through.blend);
    expect(whole.west).toBeGreaterThan(0.4);
    expect(whole.east).toBeGreaterThan(0.4);
    expect(whole.max).toBeGreaterThanOrEqual(whole.west);
  });

  it('blends softly between two pictures and between neighbouring cells', () => {
    const before = at(15);
    const between = at(17.5);
    const after = at(20);
    const x = -700;
    const values = [before, between, after].map(({ decoded, blend }) => wetnessAt(decoded, blend, x, 0));
    expect(values[1]).toBeCloseTo(((values[0] ?? 0) + (values[2] ?? 0)) / 2, 6);
    // Über die Kante der Front hinweg steigt die Nässe in Schritten, nicht in einem Sprung
    const across = [-1400, -1100, -800, -500, -200].map((metres) => wetnessAt(before.decoded, before.blend, metres, 0));
    expect(new Set(across.map((value) => value.toFixed(3))).size).toBeGreaterThan(2);
    expect([...across].sort((a, b) => b - a)).toEqual(across);
  });

  it('fills the texture for the drops row by row from the north-west', () => {
    const { decoded, blend } = at(15);
    const grid = wetGrid(decoded, blend);
    expect(grid).toHaveLength(WET_SIZE * WET_SIZE);
    expect(grid[0]).toBeGreaterThan(0);
    expect(grid[WET_SIZE - 1]).toBe(0);
    const reused = new Uint8Array(WET_SIZE * WET_SIZE);
    expect(wetGrid(decoded, blend, reused)).toBe(reused);
    expect(RAIN_AREA.width).toBe(BOUNDS.x1 - BOUNDS.x0 + 2 * VEIL_MARGIN);
  });
});

describe('radarLabel', () => {
  it('names both halves of the town for tests', () => {
    expect(radarLabel(null)).toBe('none');
    expect(radarLabel({ west: 0.456, east: 0, max: 1 })).toBe('west:0.46 east:0.00');
  });
});

describe('veilPosts', () => {
  it('stand around the town, never further than the margin', () => {
    const posts = veilPosts();
    expect(posts.length).toBeGreaterThan(40);
    for (const post of posts) {
      const outside = post.x < BOUNDS.x0 || post.x > BOUNDS.x1 || post.z < BOUNDS.z0 || post.z > BOUNDS.z1;
      expect(outside).toBe(true);
      expect(post.x).toBeGreaterThanOrEqual(BOUNDS.x0 - VEIL_MARGIN);
      expect(post.x).toBeLessThanOrEqual(BOUNDS.x1 + VEIL_MARGIN);
      expect(post.z).toBeGreaterThanOrEqual(BOUNDS.z0 - VEIL_MARGIN);
      expect(post.z).toBeLessThanOrEqual(BOUNDS.z1 + VEIL_MARGIN);
      expect(Math.hypot(post.along.x, post.along.z)).toBe(1);
    }
  });
});
