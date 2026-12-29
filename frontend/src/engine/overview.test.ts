import { describe, expect, it } from 'vitest';
import { BOUNDS, startView } from './camera';
import { toLonLat } from './geo';
import { chargingSigns, chargingSummary, chargingWord, fitView, inTown, kwText, projectPoint, roofSigns, roughLocation, sortSites, splitSites, spots, type SiteInput } from './overview';

const SCREEN = { width: 1280, height: 800, fov: 30 };
const FREE = { left: 440, top: 110, right: 1230, bottom: 660 };
const at = (x: number, z: number) => ({ x, y: 9, z });
const site = (id: string, x: number, z: number, extra: Partial<SiteInput> = {}): SiteInput => ({ id, name: `Straße ${id}`, ...toLonLat(x, z), state: 'unknown', ...extra });

describe('inTown and roughLocation', () => {
  it('knows the built part of the town', () => {
    expect(inTown({ x: 0, z: 0 })).toBe(true);
    expect(inTown({ x: BOUNDS.x1 + 1, z: 0 })).toBe(false);
    expect(inTown({ x: 0, z: BOUNDS.z0 - 1 })).toBe(false);
  });

  it('marks coordinates with only three decimals', () => {
    expect(roughLocation(10.754, 48.194)).toBe(true);
    expect(roughLocation(10.759928, 48.165685)).toBe(false);
    expect(roughLocation(10.754, 48.19708)).toBe(false);
  });
});

describe('projectPoint', () => {
  it('puts the target in the middle of the picture', () => {
    const view = { x: 100, y: 0, z: -50, distance: 900, azimuth: 14, elevation: 34 };
    const middle = projectPoint(view, SCREEN, { x: 100, y: 0, z: -50 });
    expect(middle?.sx).toBeCloseTo(640);
    expect(middle?.sy).toBeCloseTo(400);
  });

  it('shows east on the right and north at the top when looking from the south', () => {
    const view = { x: 0, y: 0, z: 0, distance: 900, azimuth: 0, elevation: 40 };
    expect(projectPoint(view, SCREEN, { x: 100, y: 0, z: 0 })?.sx).toBeGreaterThan(640);
    expect(projectPoint(view, SCREEN, { x: 0, y: 0, z: -100 })?.sy).toBeLessThan(400);
    expect(projectPoint(view, SCREEN, { x: 0, y: 50, z: 0 })?.sy).toBeLessThan(400);
  });

  it('returns null behind the camera', () => {
    expect(projectPoint({ x: 0, y: 0, z: 0, distance: 100, azimuth: 0, elevation: 10 }, SCREEN, { x: 0, y: 0, z: 500 })).toBeNull();
  });
});

describe('fitView', () => {
  const inside = (points: { x: number; y: number; z: number }[], screen = SCREEN, free = FREE, look = { azimuth: 14, elevation: 38 }) => {
    const view = fitView(points, screen, free, look);
    expect(view).not.toBeNull();
    for (const point of points) {
      const p = view === null ? null : projectPoint(view, screen, point);
      expect(p).not.toBeNull();
      expect(p?.sx).toBeGreaterThanOrEqual(free.left - 1);
      expect(p?.sx).toBeLessThanOrEqual(free.right + 1);
      expect(p?.sy).toBeGreaterThanOrEqual(free.top - 1);
      expect(p?.sy).toBeLessThanOrEqual(free.bottom + 1);
    }
    return view;
  };

  it('puts all points into the free part, as close as possible', () => {
    const points = [at(-2000, -2000), at(900, 1900), at(-300, 0), at(600, -1500), at(-2400, 1500)];
    const view = inside(points);
    const xs = points.map((point) => (view === null ? 0 : (projectPoint(view, SCREEN, point)?.sx ?? 0)));
    const ys = points.map((point) => (view === null ? 0 : (projectPoint(view, SCREEN, point)?.sy ?? 0)));
    // Eine der beiden Richtungen füllt den freien Teil
    const fill = Math.max((Math.max(...xs) - Math.min(...xs)) / (FREE.right - FREE.left), (Math.max(...ys) - Math.min(...ys)) / (FREE.bottom - FREE.top));
    expect(fill).toBeGreaterThan(0.97);
  });

  it('fits a phone with an open sheet from steeper above', () => {
    inside([at(-2000, -2000), at(900, 1900), at(-300, 0)], { width: 390, height: 844, fov: 30 }, { left: 40, top: 130, right: 350, bottom: 440 }, { azimuth: 14, elevation: 56 });
  });

  it('centres a single point and stays at the nearest distance', () => {
    const view = fitView([at(-500, 700)], SCREEN, FREE, { azimuth: 14, elevation: 38 });
    const p = view === null ? null : projectPoint(view, SCREEN, at(-500, 700));
    expect(view?.distance).toBe(420);
    expect(p?.sx).toBeCloseTo((FREE.left + FREE.right) / 2, 0);
    expect(p?.sy).toBeCloseTo((FREE.top + FREE.bottom) / 2, 0);
  });

  it('has no view without points', () => {
    expect(fitView([], SCREEN, FREE, startView(1.6))).toBeNull();
  });
});

describe('splitSites and sortSites', () => {
  const sites = [
    site('a', 0, 0, { state: 'occupied', available: 0, occupied: 2 }),
    site('b', 100, 100, { state: 'free', available: 3, occupied: 1 }),
    site('far', 5000, 0, { state: 'free', available: 9, occupied: 0 }),
    site('c', -200, 0),
    { id: 'broken', lon: Number.NaN, lat: 48, state: 'free' as const },
  ];

  it('keeps sites outside the town apart and drops broken ones', () => {
    const { inside, outside } = splitSites(sites, false);
    expect(inside.map((entry) => entry.site.id)).toEqual(['a', 'b', 'c']);
    expect(outside.map((entry) => entry.site.id)).toEqual(['far']);
  });

  it('greys everything when the data is stale', () => {
    const { inside } = splitSites(sites, true);
    expect(inside.every((entry) => entry.state === 'unknown' && entry.free === 0 && entry.taken === 0)).toBe(true);
  });

  it('counts one point for answers without numbers (old cache)', () => {
    const { inside } = splitSites([site('x', 0, 0, { state: 'free' }), site('y', 50, 0, { state: 'occupied' })], false);
    expect(inside.map((entry) => [entry.free, entry.taken])).toEqual([
      [1, 0],
      [0, 1],
    ]);
  });

  it('lists free first, then occupied, then without status, nearest first', () => {
    const { inside } = splitSites([...sites, site('d', 20, 0, { state: 'free', available: 1, occupied: 0 })], false);
    expect(sortSites(inside, { x: 0, z: 0 }).map((entry) => entry.site.id)).toEqual(['d', 'b', 'a', 'c']);
    expect(sortSites(inside, null).map((entry) => [entry.site.id, entry.distance])).toEqual([
      ['b', null],
      ['d', null],
      ['a', null],
      ['c', null],
    ]);
  });
});

describe('charging words', () => {
  it('names free points, else occupied, else no status', () => {
    expect(chargingWord(3, 5)).toBe('3 frei');
    expect(chargingWord(0, 2)).toBe('belegt');
    expect(chargingWord(0, 0)).toBe('kein Status');
  });

  it('reads the totals of the answer and keeps the kinds of points apart', () => {
    const totals = { chargePoints: 47, live: true, available: 12, occupied: 5, outOfService: 1, unknown: 2, withoutLive: 27 };
    expect(chargingSummary(totals)).toEqual({ text: '12 von 47 Ladepunkten frei', parts: ['belegt: 5', 'außer Betrieb: 1', 'Status veraltet: 2', 'kein Status verfügbar: 27'] });
    expect(chargingSummary({ chargePoints: 2, live: true, available: 2, occupied: 0, outOfService: 0, unknown: 0, withoutLive: 0 })).toEqual({ text: '2 von 2 Ladepunkten frei', parts: [] });
    expect(chargingSummary({ chargePoints: 1, live: true, available: 0, occupied: 1, outOfService: 0, unknown: 0, withoutLive: 0 })).toEqual({ text: '0 von 1 Ladepunkt frei', parts: ['belegt: 1'] });
  });

  it('claims no free points when no point says free or taken', () => {
    expect(chargingSummary({ chargePoints: 27, live: true, available: 0, occupied: 0, outOfService: 0, unknown: 0, withoutLive: 27 })).toEqual({ text: '27 Ladepunkte', parts: ['kein Status verfügbar: 27'] });
  });

  it('shows only the number of points without a current live state', () => {
    const gone = { text: '47 Ladepunkte. Status gerade nicht abrufbar.', parts: [] };
    expect(chargingSummary({ chargePoints: 47, live: false, available: null, occupied: null, outOfService: null, unknown: null, withoutLive: null })).toEqual(gone);
    // Auch wenn die Zahlen noch da wären: ohne „live“ gelten sie nicht
    expect(chargingSummary({ chargePoints: 47, live: false, available: 12, occupied: 5, outOfService: 1, unknown: 2, withoutLive: 27 })).toEqual(gone);
    expect(chargingSummary({ chargePoints: 1, live: false, available: null, occupied: null })).toEqual({ text: '1 Ladepunkt. Status gerade nicht abrufbar.', parts: [] });
  });

  it('has nothing to say without the number of points', () => {
    // Antwort aus einem alten Cache: noch ohne chargePoints
    expect(chargingSummary({ available: 1, occupied: 3 })).toBeNull();
    expect(chargingSummary({ chargePoints: null, live: false, available: null, occupied: null })).toBeNull();
  });
});

describe('spots', () => {
  it('makes one spot of entries at the same point', () => {
    const result = spots([{ id: 'a', x: 0, z: 0 }, { id: 'b', x: 500, z: 0 }, { id: 'c', x: 5, z: 5 }], (entry) => entry.id);
    expect(result.map((spot) => [spot.id, spot.members.map((member) => member.id)])).toEqual([
      ['a', ['a', 'c']],
      ['b', ['b']],
    ]);
  });
});

describe('chargingSigns', () => {
  const { inside } = splitSites(
    [
      site('1', 0, 0, { state: 'free', available: 2, occupied: 1 }),
      site('2', 0, 0, { state: 'occupied', available: 0, occupied: 4 }),
      site('3', 0, 0),
      site('4', 800, 0, { state: 'occupied', available: 0, occupied: 2 }),
      site('5', -900, 300, { name: null }),
    ],
    false,
  );
  const { signs, spots: list, group } = chargingSigns(inside);

  it('puts one sign at a place with several entries and counts only points with a status', () => {
    expect(signs).toHaveLength(3);
    expect(list[0]?.members.map((member) => member.site.id)).toEqual(['1', '2', '3']);
    expect(signs[0]).toMatchObject({ id: '1', name: '2 frei', tone: 'open', kind: 'Ladesäule Straße 1', state: '2 von 7 Ladepunkten mit Status frei' });
    expect(signs[1]).toMatchObject({ id: '4', name: 'belegt', tone: 'closed' });
    expect(signs[2]).toMatchObject({ id: '5', name: 'kein Status', tone: 'unknown', kind: 'Ladesäule', state: 'kein Ladepunkt meldet seinen Status' });
  });

  it('never relies on colour alone: each state has its own shape', () => {
    expect(new Set(signs.map((sign) => sign.glyph)).size).toBe(3);
    expect(signs[0]?.glyph).toContain('<circle');
    expect(signs[1]?.glyph).toContain('<rect');
  });

  it('labels a group in its own words', () => {
    expect(group(signs)).toMatchObject({ count: null, text: '2 frei', label: '2 frei, 3 Orte mit Ladesäulen: hineinzoomen' });
    expect(group(signs.slice(1))).toMatchObject({ text: 'belegt' });
    expect(group(signs.slice(2)).text).toBe('kein Status');
  });
});

describe('roofSigns', () => {
  const plants = [
    { id: 'b', x: 0, z: 0, kw: 287, name: 'Beispiel GmbH' },
    { id: 'a', x: 3, z: 2, kw: 457.4, name: 'Beispiel GmbH' },
    { id: 'c', x: -700, z: 900, kw: 744.4, name: 'Andere AG' },
    { id: 'out', x: 4000, z: 0, kw: 99, name: null },
  ];
  const { signs, spots: list, group } = roofSigns(plants);

  it('adds up plants on one roof and leaves out plants outside the town', () => {
    expect(signs.map((sign) => [sign.id, sign.name, sign.kind])).toEqual([
      ['a', '744 kW', '2 Dachanlagen auf einem Dach'],
      ['c', '744 kW', 'Dachanlage'],
    ]);
    expect(list.flatMap((spot) => spot.members.map((plant) => plant.id))).toEqual(['a', 'b', 'c']);
  });

  it('never writes a company name on a sign', () => {
    const text = JSON.stringify([signs, group(signs)]);
    expect(text).not.toContain('Beispiel');
    expect(text).not.toContain('Andere');
  });

  it('labels a group with roofs and installed power', () => {
    expect(group(signs)).toEqual({ count: '2', text: 'Dächer, 1\u202f489 kW', label: '2 Dächer, 1\u202f489 kW installiert: hineinzoomen' });
  });

  it('writes kilowatts without decimals', () => {
    expect(kwText(744.4)).toBe('744 kW');
    expect(kwText(21480)).toBe('21\u202f480 kW');
  });
});
