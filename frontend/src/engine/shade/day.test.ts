import { describe, expect, it } from 'vitest';
import type { ManifestTile } from '../tilePlan';
import type { Terrain } from '../terrain';
import { sunPosition } from '../sun';
import { ORIGIN } from '../geo';
import { wall } from './cast.test';
import { ABOVE_GROUND, atEdge, daySlots, neededTiles, NIGHT, rayLength, REACH, SCENE_TOP, SHADE, slotTime, spotOrigin, SUN, sunDay, sunRay, sunState, TREES, type Scene, type Spot } from './day';
import { buildTrees, solidsFrom } from './obstacles';
import { periods, totals } from './summary';

const JUNE = { year: 2027, month: 6, day: 21 };
const DECEMBER = { year: 2026, month: 12, day: 21 };
const OPEN: Scene = { ground: null, tiles: [] };

const ground = (x = 0, z = 0): Spot => ({ x, y: 0, z, normal: { x: 0, y: 1, z: 0 }, kind: 'ground' });
const solids = (...triangles: number[][]): Scene => ({ ground: null, tiles: [{ solids: solidsFrom(new Float32Array(triangles.flat())), trees: null }] });
/** Zeiträume mit Sonne als „von–bis“ */
const sunny = (scene: Scene, spot: Spot, date: typeof JUNE) =>
  periods(sunDay(scene, spot, date))
    .filter((period) => period.state === SUN)
    .map((period) => `${period.start}–${period.end}`);
/** Minuten seit Mitternacht aus „10:45“ */
const minutes = (text: string) => Number(text.split(':')[0]) * 60 + Number(text.split(':')[1]);

describe('the day in Berlin', () => {
  it('has 288 slots of five minutes, 276 and 300 on the days the clocks change', () => {
    expect(daySlots(JUNE).count).toBe(288);
    expect(daySlots({ year: 2027, month: 3, day: 28 }).count).toBe(276);
    expect(daySlots({ year: 2027, month: 10, day: 31 }).count).toBe(300);
    // Mitternacht in Berlin: 22 Uhr UTC im Sommer, 23 Uhr im Winter
    expect(new Date(daySlots(JUNE).start).toISOString()).toBe('2027-06-20T22:00:00.000Z');
    expect(new Date(daySlots(DECEMBER).start).toISOString()).toBe('2026-12-20T23:00:00.000Z');
    expect(slotTime(daySlots(JUNE).start, 0).toISOString()).toBe('2027-06-20T22:02:30.000Z');
  });

  it('keeps the wall clock right on the day summer time begins', () => {
    // Die Sonne geht am 28.3.2027 in Wahrheit zwei Minuten früher auf als am Vortag; auf der Uhr steht eine Stunde mehr
    const before = sunny(OPEN, ground(), { year: 2027, month: 3, day: 27 })[0]?.split('–')[0] ?? '';
    const after = sunny(OPEN, ground(), { year: 2027, month: 3, day: 28 })[0]?.split('–')[0] ?? '';
    expect(minutes(before)).toBeGreaterThanOrEqual(6 * 60);
    expect(minutes(before)).toBeLessThanOrEqual(6 * 60 + 15);
    expect(minutes(after) - minutes(before)).toBeGreaterThanOrEqual(55);
    expect(minutes(after) - minutes(before)).toBeLessThanOrEqual(60);
    // Und zurück am 31.10.2027: eine Stunde früher auf der Uhr
    const summer = sunny(OPEN, ground(), { year: 2027, month: 10, day: 30 })[0]?.split('–')[0] ?? '';
    const winter = sunny(OPEN, ground(), { year: 2027, month: 10, day: 31 })[0]?.split('–')[0] ?? '';
    expect(minutes(summer) - minutes(winter)).toBeGreaterThanOrEqual(55);
    expect(minutes(summer) - minutes(winter)).toBeLessThanOrEqual(60);
  });
});

describe('a free spot', () => {
  it('has sun from sunrise to sunset on 21 June and 21 December', () => {
    // Von Hand: cos H = −tan φ · tan δ mit φ = 48,1785° und δ = ±23,44° gibt H = 119,0° und 61,0°, also 15 h 52 min
    // und 8 h 08 min zwischen den Durchgängen der Sonnenmitte durch den Horizont (ohne Lichtbrechung)
    expect(Math.abs(totals(sunDay(OPEN, ground(), JUNE)).sun - (15 * 60 + 52))).toBeLessThanOrEqual(5);
    expect(Math.abs(totals(sunDay(OPEN, ground(), DECEMBER)).sun - (8 * 60 + 8))).toBeLessThanOrEqual(5);
    expect(sunny(OPEN, ground(), JUNE)).toHaveLength(1);
    expect(totals(sunDay(OPEN, ground(), JUNE))).toMatchObject({ trees: 0, shade: 0 });
  });

  it('is night when the sun is below the horizon', () => {
    expect(sunState(OPEN, ground(), new Date('2027-06-21T00:00:00Z'))).toBe(NIGHT);
    expect(sunRay(new Date('2027-06-21T00:00:00Z'))).toBeNull();
    expect(sunState(OPEN, ground(), new Date('2027-06-21T11:00:00Z'))).toBe(SUN);
  });
});

describe('a wall facing due south', () => {
  const spot: Spot = { x: 0, y: 3, z: 0, normal: { x: 0, y: 0, z: 1 }, kind: 'wall' };

  it('has sun all day in December and only between east and west in June', () => {
    // Im Dezember geht die Sonne im Südosten auf und im Südwesten unter: Die Wand hat den ganzen Tag Sonne
    expect(totals(sunDay(OPEN, spot, DECEMBER))).toEqual(totals(sunDay(OPEN, ground(), DECEMBER)));
    // Im Juni steht sie morgens und abends im Norden der Wand. Von Hand: genau im Osten und Westen bei
    // cos h = tan δ / tan φ = 0,4337 / 1,1176, h = ±67,2° = ±4 h 29 min um den wahren Mittag (13:19 Uhr Sommerzeit):
    // 8:50 und 17:48 Uhr
    const [span, ...more] = sunny(OPEN, spot, JUNE);
    expect(more).toEqual([]);
    const [from, to] = (span ?? '').split('–').map(minutes) as [number, number];
    expect(Math.abs(from - (8 * 60 + 50))).toBeLessThanOrEqual(5);
    expect(Math.abs(to - (17 * 60 + 48))).toBeLessThanOrEqual(5);
  });

  it('agrees with the azimuth of the sun slot by slot', () => {
    const { start, count } = daySlots(JUNE);
    for (let k = 0; k < count; k++) {
      const time = slotTime(start, k);
      const { elevation, azimuth } = sunPosition(time, ORIGIN.lat, ORIGIN.lon);
      const expected = elevation <= 0 ? NIGHT : azimuth > 90 && azimuth < 270 ? SUN : SHADE;
      expect(sunState(OPEN, spot, time)).toBe(expected);
    }
  });

  it('starts the ray 0.3 m before the wall and 1 m above the ground', () => {
    expect(spotOrigin(spot)).toEqual([0, 3, 0.3]);
    expect(spotOrigin(ground(4, 5))).toEqual([4, ABOVE_GROUND, 5]);
  });
});

describe('a single house with a shadow worked out by hand', () => {
  // Eine 10 m hohe, 400 m lange Wand von West nach Ost; die Stelle liegt 30 m nördlich davon am Boden, der Strahl
  // beginnt 1 m über dem Boden, bleiben 9 m. Der Schatten einer Ost-West-Wand reicht 9 / tan p nach Norden, mit dem
  // Profilwinkel p: tan p = (sin φ sin δ + cos φ cos δ cos h) / (sin φ cos δ cos h − cos φ sin δ).
  // 21.12., φ = 48,1785°, δ = −23,44°: tan p = (−0,2964 + 0,6117 cos h) / (0,6837 cos h + 0,2652).
  // Mittags (h = 0) ist tan p = 0,3323, der Schatten 27,1 m: Sonne. Sonne, solange tan p > 9 / 30 = 0,3:
  // 0,4066 cos h > 0,3760, cos h > 0,9247, |h| < 22,4° = 89,5 Minuten. Wahrer Mittag am 21.12. bei 10,7625° Ost:
  // 12:00 + 4 · (15 − 10,7625) min − 1,9 min Zeitgleichung = 12:15 Uhr. Sonne also von 10:45:30 bis 13:44:30 Uhr.
  const scene = solids(wall(-200, 200, 0, 10));

  it('has sun for three hours around noon in December', () => {
    const [span, ...more] = sunny(scene, ground(0, -30), DECEMBER);
    expect(more).toEqual([]);
    const [from, to] = (span ?? '').split('–').map(minutes) as [number, number];
    expect(Math.abs(from - (10 * 60 + 45.5))).toBeLessThanOrEqual(5);
    expect(Math.abs(to - (13 * 60 + 44.5))).toBeLessThanOrEqual(5);
    expect(totals(sunDay(scene, ground(0, -30), DECEMBER)).shade).toBeGreaterThan(5 * 60);
  });

  it('stays in the shadow all day closer to the wall and has sun all day south of it', () => {
    // 20 m nördlich: mittags reicht der Schatten 27,1 m
    expect(sunny(scene, ground(0, -20), DECEMBER)).toEqual([]);
    expect(totals(sunDay(scene, ground(0, 30), DECEMBER))).toEqual(totals(sunDay(OPEN, ground(), DECEMBER)));
    // Im Juni steht die Sonne mittags 65° hoch: Der Schatten reicht nur 4,2 m
    expect(sunState(scene, ground(0, -6), new Date('2027-06-21T11:19:00Z'))).toBe(SUN);
    expect(sunState(scene, ground(0, -3), new Date('2027-06-21T11:19:00Z'))).toBe(SHADE);
  });
});

describe('a tree', () => {
  // 15 m hoch, Krone 4 m, 10 m südlich der Stelle
  const tree = buildTrees({ officialTrees: new Int32Array([0, 100, 150, 40]) }, null);
  const noon = new Date('2026-12-21T11:15:00Z');

  it('puts the spot behind trees, not into shadow', () => {
    const scene: Scene = { ground: null, tiles: [{ solids: null, trees: tree }] };
    expect(sunState(scene, ground(), noon)).toBe(TREES);
    // 10 m neben dem Baum scheint die Sonne
    expect(sunState(scene, ground(10, 0), noon)).toBe(SUN);
    const day = totals(sunDay(scene, ground(), DECEMBER));
    expect(day.trees).toBeGreaterThan(0);
    expect(day.shade).toBe(0);
    expect(day.sun + day.trees).toBe(totals(sunDay(OPEN, ground(), DECEMBER)).sun);
  });

  it('is shadow when a house stands in the way as well', () => {
    const scene: Scene = { ground: null, tiles: [{ solids: solidsFrom(new Float32Array(wall(-200, 200, 20, 30))), trees: tree }] };
    expect(sunState(scene, ground(), noon)).toBe(SHADE);
  });
});

describe('a slope', () => {
  // Rücken 20 m hoch, ab 40 m südlich der Stelle: verdeckt die Sonne bis atan(19 / 40) = 25,4°
  const columns = 41;
  const heights = new Float64Array(columns * columns);
  for (let r = 0; r < columns; r++) {
    for (let c = 0; c < columns; c++) {
      heights[r * columns + c] = r >= 24 ? 20 : 0;
    }
  }
  const terrain: Terrain = { x0: -200, z0: -200, step: 10, columns, rows: columns, heights, bases: new Map() };
  const scene: Scene = { ground: terrain, tiles: [] };

  it('shades the spot at noon in December (sun at 18°) and not in June (65°)', () => {
    expect(sunState(scene, ground(), new Date('2026-12-21T11:15:00Z'))).toBe(SHADE);
    expect(sunState(scene, ground(), new Date('2027-06-21T11:19:00Z'))).toBe(SUN);
    expect(totals(sunDay(scene, ground(), DECEMBER)).sun).toBeLessThan(totals(sunDay(OPEN, ground(), DECEMBER)).sun);
  });
});

describe('a spot on a roof', () => {
  // Satteldach mit First von West nach Ost, 45° geneigt: Traufen bei z = ±5 in 6 m Höhe, First bei z = 0 in 11 m
  const southPlane = [-10, 6, 5, 10, 6, 5, 10, 11, 0, -10, 6, 5, 10, 11, 0, -10, 11, 0];
  const northPlane = [-10, 6, -5, 10, 6, -5, 10, 11, 0, -10, 6, -5, 10, 11, 0, -10, 11, 0];
  const scene = solids(southPlane, northPlane, wall(-10, 10, 5, 6), wall(-10, 10, -5, 6));
  const s = Math.SQRT1_2;
  const south: Spot = { x: 0, y: 8.5, z: 2.5, normal: { x: 0, y: s, z: s }, kind: 'roof' };
  const north: Spot = { x: 0, y: 8.5, z: -2.5, normal: { x: 0, y: s, z: -s }, kind: 'roof' };

  it('has sun on the south side and is not shaded by its own roof', () => {
    expect(sunState(scene, south, new Date('2026-12-21T11:15:00Z'))).toBe(SUN);
    expect(totals(sunDay(scene, south, DECEMBER))).toEqual(totals(sunDay(OPEN, ground(), DECEMBER)));
  });

  it('has no sun on the north side in December and sun around noon in June', () => {
    // Mittags im Dezember steht die Sonne 18° hoch, flacher als das Dach (45°): die Nordseite liegt im Schatten
    expect(totals(sunDay(scene, north, DECEMBER)).sun).toBe(0);
    expect(sunState(scene, north, new Date('2027-06-21T11:19:00Z'))).toBe(SUN);
  });
});

describe('tiles in the direction of the sun', () => {
  const tiles: ManifestTile[] = [];
  for (let i = -3; i <= 2; i++) {
    for (let j = -3; j <= 2; j++) {
      tiles.push({ i, j, bounds: [i * 400, j * 400, i * 400 + 400, j * 400 + 400] });
    }
  }
  const keys = (list: ManifestTile[]) => list.map((tile) => `${tile.i},${tile.j}`);

  it('reaches two tiles towards sunrise and sunset and none to the north in December', () => {
    const needed = keys(neededTiles(ground(200, 200), DECEMBER, tiles));
    expect(needed).toContain('0,0');
    // Südosten und Südwesten, 800 m weit
    expect(needed).toContain('2,1');
    expect(needed).toContain('-2,1');
    // Im Norden steht die Sonne im Dezember nie
    expect(needed).not.toContain('0,-2');
    expect(needed).not.toContain('2,-2');
  });

  it('looks north-east and north-west in June', () => {
    const needed = keys(neededTiles(ground(200, 200), JUNE, tiles));
    expect(needed).toContain('2,-1');
    expect(needed).toContain('-2,-1');
    expect(needed).not.toContain('0,2');
  });

  it('ends a ray above everything in town or after 800 m', () => {
    const low = sunRay(new Date('2026-12-21T07:15:00Z')) as [number, number, number];
    const high = sunRay(new Date('2027-06-21T11:19:00Z')) as [number, number, number];
    expect(rayLength([0, 1, 0], low) * Math.hypot(low[0], low[2])).toBeCloseTo(REACH, 5);
    expect(rayLength([0, 1, 0], high) * high[1]).toBeCloseTo(SCENE_TOP - 1, 5);
    expect(rayLength([0, SCENE_TOP + 5, 0], high)).toBe(0);
  });

  it('says so when a free ray leaves the known town while still low', () => {
    const middle = ground(-200, -200);
    expect(atEdge(middle, DECEMBER, sunDay(OPEN, middle, DECEMBER), tiles)).toBe(false);
    // Am Ostrand: Morgens kommt die Sonne über das, was dahinter steht
    const east = ground(1150, 0);
    expect(atEdge(east, DECEMBER, sunDay(OPEN, east, DECEMBER), tiles)).toBe(true);
    // Steht ein bekanntes Haus davor, ist das Unbekannte dahinter gleichgültig
    const day = sunDay(OPEN, east, DECEMBER);
    expect(atEdge(east, DECEMBER, { start: day.start, slots: day.slots.map((state) => (state === SUN ? SHADE : state)) }, tiles)).toBe(false);
  });
});
