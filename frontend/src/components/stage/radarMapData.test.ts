import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodeRadar, type RadarResponse } from '../../engine/radar';
import { describeFrame, frameIndexAt, LEVEL_COLORS, levelPaths, levelRange, MAP_PLACES, mapPoint, reachKm, relativeTime } from './radarMapData';

/** Antwort von /api/radar aus dem Backend; die Front dahinter ist selbst gebaut (e2e/fixtures/README.md) */
const front = JSON.parse(readFileSync(join(__dirname, '..', '..', '..', 'e2e', 'fixtures', 'radar-front.json'), 'utf8')) as RadarResponse;
const RUN = Date.parse('2026-12-21T18:15:00+00:00');

function field() {
  const decoded = decodeRadar(front);
  if (decoded === null) {
    throw new Error('fixture does not decode');
  }
  return decoded;
}

describe('levelPaths', () => {
  it('joins cells of one level in a row to one strip', () => {
    const levels = Uint8Array.from([0, 1, 1, 0, 2, 2, 2, 2, 0, 0, 0, 7]);
    const paths = levelPaths(levels, 4, 3);
    expect(paths).toHaveLength(LEVEL_COLORS.length);
    expect(paths[0]).toBe('M1 0h2v1h-2z');
    expect(paths[1]).toBe('M0 1h4v1h-4z');
    expect(paths[6]).toBe('M3 2h1v1h-1z');
    expect(paths[2]).toBe('');
  });
});

describe('levelRange', () => {
  it('names the range of a level in mm per hour', () => {
    expect(levelRange(1, front.levelsMmH)).toBe('0,25 bis 1');
    expect(levelRange(3, front.levelsMmH)).toBe('2,5 bis 5');
    expect(levelRange(7, front.levelsMmH)).toBe('über 50');
    expect(levelRange(8, front.levelsMmH)).toBe('');
  });
});

describe('the map', () => {
  it('has Augsburg north and Landsberg south of the town, both on the map', () => {
    const decoded = field();
    const [augsburg, landsberg] = MAP_PLACES.map((place) => mapPoint(decoded, place.lon, place.lat));
    expect(augsburg?.y).toBeLessThan(40);
    expect(augsburg?.y).toBeGreaterThan(0);
    expect(landsberg?.y).toBeGreaterThan(41);
    expect(landsberg?.y).toBeLessThan(81);
    expect(augsburg?.x).toBeGreaterThan(40);
  });

  it('reaches about 37 km from the town to the nearest edge, the number on /methodik', () => {
    expect(reachKm(field())).toBe(37);
    expect(reachKm({ ...field(), corners: [] })).toBe(0);
  });
});

describe('describeFrame', () => {
  it('says where it falls and how hard', () => {
    const decoded = field();
    const now = decoded.frames[frameIndexAt(decoded, RUN)];
    if (now === undefined) {
      throw new Error('no frame');
    }
    expect(describeFrame(decoded, now, front.levelsMmH)).toBe(
      'Niederschlag auf 44 % der Karte, vor allem im Westen von Schwabmünchen, am stärksten 10 bis 25 mm je Stunde. Über Schwabmünchen selbst zeigt das Bild nichts.',
    );
    const later = decoded.frames[frameIndexAt(decoded, RUN + 45 * 60_000)];
    if (later === undefined) {
      throw new Error('no frame');
    }
    expect(describeFrame(decoded, later, front.levelsMmH)).toContain('Über Schwabmünchen 5 bis 10 mm je Stunde.');
  });

  it('names the reach when nothing falls, and small or central rain', () => {
    const decoded = field();
    const dry = { time: RUN, forecast: false, levels: new Uint8Array(81 * 81) };
    expect(describeFrame(decoded, dry, front.levelsMmH)).toBe('Kein Niederschlag im Umkreis von 40 km.');
    const shower = { ...dry, levels: new Uint8Array(81 * 81) };
    shower.levels[40 * 81 + 39] = 2;
    expect(describeFrame(decoded, shower, front.levelsMmH)).toBe(
      'Niederschlag auf weniger als 1 % der Karte, rund um Schwabmünchen, am stärksten 1 bis 2,5 mm je Stunde. Über Schwabmünchen 1 bis 2,5 mm je Stunde.',
    );
    const north = { ...dry, levels: new Uint8Array(81 * 81) };
    north.levels[5 * 81 + 40] = 1;
    expect(describeFrame(decoded, north, front.levelsMmH)).toContain('vor allem im Norden von Schwabmünchen');
    const southEast = { ...dry, levels: new Uint8Array(81 * 81) };
    southEast.levels[70 * 81 + 70] = 1;
    expect(describeFrame(decoded, southEast, front.levelsMmH)).toContain('vor allem im Südosten von Schwabmünchen');
  });
});

describe('time', () => {
  it('starts at the last picture before now', () => {
    const decoded = field();
    expect(frameIndexAt(decoded, RUN)).toBe(6);
    expect(frameIndexAt(decoded, RUN + 4 * 60_000)).toBe(6);
    expect(frameIndexAt(decoded, RUN - 3_600_000)).toBe(0);
    expect(frameIndexAt(decoded, RUN + 86_400_000)).toBe(30);
  });

  it('names times relative to now, rounded to five minutes', () => {
    expect(relativeTime(RUN, RUN + 60_000)).toBe('jetzt');
    expect(relativeTime(RUN - 15 * 60_000, RUN)).toBe('vor 15 Minuten');
    expect(relativeTime(RUN + 21 * 60_000, RUN)).toBe('in 20 Minuten');
  });
});
