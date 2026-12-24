import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  germanDate,
  lineDestination,
  loadBusStops,
  localDay,
  nameShownElsewhere,
  parseBusStops,
  parseRufbus,
  resetBusStops,
  rufbusToday,
  shownLines,
  stopSign,
  stopSubtitle,
  telHref,
  timetableExpired,
  type BusLine,
} from './busStops';

// Selbst gebaute Beispiele im Aufbau von public/city/stops-osm.json und stops-avv.json (scripts/city/FORMAT.md)
const OSM = {
  fields: ['id', 'name', 'x', 'z', 'shelter', 'bench', 'wheelchair'],
  entries: [
    ['de:09772:7203', 'Krankenhaus', -11588, 3435, 'yes', 'yes', null],
    ['de:09772:7200', 'Bahnhof', 3855, -50, 'no', 'no', 'limited'],
    ['name:Teststraße', 'Teststraße', 100, 200, 'kaputt', null, 'vielleicht'],
    ['ohne Lage', 'Irgendwo'],
    ['de:1', '', 0, 0],
    'kein Eintrag',
  ],
};
const AVV = {
  validFrom: '2025-09-15',
  validTo: '2025-12-14',
  entries: [
    ['de:09772:7203', 'Krankenhaus', -12160, 3720, [['704', ['Gessertshausen Bahnhof', 'Schwabmünchen Bahnhof'], 0], ['702', ['Gennach'], 1], 'kaputt', [7, []]], null],
    ['de:09772:7299', 'Teststraße', 110, 210, [['799', ['Augsburg Hauptbahnhof'], 0]], 'name:Teststraße'],
    ['de:09772:7200', 'Bahnhof', 3907, -123, 'keine Liste', null],
  ],
};

afterEach(() => {
  resetBusStops();
  vi.useRealTimers();
});

describe('parseBusStops', () => {
  it('joins both files by stop number and by the osm link', () => {
    const { stops, timetable } = parseBusStops(OSM, AVV);
    expect(timetable).toEqual({ validFrom: '2025-09-15', validTo: '2025-12-14' });
    expect(stops.map((stop) => stop.name)).toEqual(['Bahnhof', 'Krankenhaus', 'Teststraße']);
    const hospital = stops[1];
    expect(hospital).toMatchObject({ id: 'de:09772:7203', x: -1158.8, z: 343.5, shelter: 'yes', bench: 'yes', wheelchair: null });
    expect(hospital?.lines).toEqual([
      { ref: '704', to: ['Gessertshausen Bahnhof', 'Schwabmünchen Bahnhof'], schoolOnly: false },
      { ref: '702', to: ['Gennach'], schoolOnly: true },
    ]);
    expect(stops[0]).toMatchObject({ wheelchair: 'limited', lines: [] });
    expect(stops[2]).toMatchObject({ shelter: null, wheelchair: null, lines: [{ ref: '799', to: ['Augsburg Hauptbahnhof'], schoolOnly: false }] });
  });

  it('adds stops with lines that only the timetable knows, at the place of the timetable', () => {
    const avv = {
      ...AVV,
      entries: [...AVV.entries, ['de:09772:7236', 'Breitweg', 1810, -6010, [['711', ['Bobingen Bahnhof'], 0]], null], ['de:09772:7298', 'Ohne Linie', 0, 0, [], null]],
    };
    const { stops } = parseBusStops(OSM, avv);
    expect(stops.map((stop) => [stop.name, stop.place])).toEqual([
      ['Bahnhof', 'osm'],
      ['Breitweg', 'avv'],
      ['Krankenhaus', 'osm'],
      ['Teststraße', 'osm'],
    ]);
    expect(stops[1]).toEqual({ id: 'de:09772:7236', name: 'Breitweg', x: 181, z: -601, shelter: null, bench: null, wheelchair: null, lines: [{ ref: '711', to: ['Bobingen Bahnhof'], schoolOnly: false }], place: 'avv' });
    // Ohne Gültigkeit (kaputter Kopf) keine Linien, also auch keine Haltestellen nur aus dem Fahrplan
    expect(parseBusStops(OSM, { ...avv, validTo: undefined }).stops.some((stop) => stop.place === 'avv')).toBe(false);
  });

  it('shows the stops without lines when the timetable is missing', () => {
    const { stops, timetable } = parseBusStops(OSM, null);
    expect(timetable).toBeNull();
    expect(stops).toHaveLength(3);
    expect(stops.every((stop) => stop.lines === null)).toBe(true);
    expect(parseBusStops(OSM, { entries: [], validTo: 'morgen', validFrom: '2025-01-01' }).timetable).toBeNull();
  });

  it('copes with missing or broken files', () => {
    expect(parseBusStops(null, null)).toEqual({ stops: [], timetable: null });
    expect(parseBusStops({ entries: 'nein' }, 'nein').stops).toEqual([]);
  });
});

describe('timetable', () => {
  it('expires after its last day in Schwabmünchen', () => {
    const timetable = { validFrom: '2025-09-15', validTo: '2025-12-14' };
    expect(timetableExpired(timetable, new Date('2025-12-14T22:59:00Z'))).toBe(false);
    // 23 Uhr UTC ist in Schwabmünchen schon der 15.
    expect(timetableExpired(timetable, new Date('2025-12-14T23:00:00Z'))).toBe(true);
    expect(localDay(new Date('2026-12-24T12:00:00Z'))).toBe('2026-12-24');
    expect(germanDate('2025-12-31')).toBe('31.12.2025');
  });
});

describe('card texts', () => {
  it('names shelter, bench and wheelchair access only as mapped', () => {
    expect(stopSubtitle({ shelter: 'yes', bench: 'no', wheelchair: null })).toBe('Bushaltestelle · mit Wartehäuschen');
    expect(stopSubtitle({ shelter: 'yes', bench: 'yes', wheelchair: 'yes' })).toBe('Bushaltestelle · mit Wartehäuschen und Bank · rollstuhlgerecht');
    expect(stopSubtitle({ shelter: 'some', bench: 'yes', wheelchair: 'limited' })).toBe('Bushaltestelle · Wartehäuschen nicht an jedem Steig · eingeschränkt rollstuhlgerecht');
    expect(stopSubtitle({ shelter: 'no', bench: 'yes', wheelchair: 'no' })).toBe('Bushaltestelle · mit Bank · nicht rollstuhlgerecht');
    expect(stopSubtitle({ shelter: null, bench: null, wheelchair: null })).toBe('Bushaltestelle');
  });

  it('writes the destinations', () => {
    expect(lineDestination({ ref: '700', to: ['Augsburg Hauptbahnhof'], schoolOnly: false })).toBe('nach Augsburg Hauptbahnhof');
    expect(lineDestination({ ref: '702', to: ['Gennach', 'Schwabmünchen Schulzentrum'], schoolOnly: true })).toBe('nach Gennach oder Schwabmünchen Schulzentrum');
    expect(lineDestination({ ref: '1', to: [], schoolOnly: false })).toBe('');
  });

  it('folds long lists to five lines', () => {
    const lines: BusLine[] = Array.from({ length: 11 }, (_, k) => ({ ref: String(700 + k), to: [], schoolOnly: false }));
    expect(shownLines(lines, false)).toEqual({ shown: lines.slice(0, 5), more: 'Alle 11 Linien' });
    expect(shownLines(lines, true)).toEqual({ shown: lines, more: null });
    expect(shownLines(lines.slice(0, 5), false)).toEqual({ shown: lines.slice(0, 5), more: null });
    expect(shownLines(lines.slice(0, 6), false).more).toBe('Alle 6 Linien');
  });
});

describe('rufbus', () => {
  const meta = {
    name: 'Rufbus AktiVVo',
    area: 'Schwabmünchen-Stauden',
    checked: '2026-12-24',
    checkedAt: 'https://www.avv-augsburg.de/verbindungen/aktivvo/schwabmuenchen',
    hours: { weekdays: [6, 24], weekend: [7, 24] },
    phone: '0800 288 2222',
    bookingUrl: 'https://www.avv-augsburg.de/aktivvo-buchung',
  };

  it('reads the config from /api/meta', () => {
    expect(parseRufbus(meta)).toEqual(meta);
    const { area: _area, checkedAt: _at, ...short } = meta;
    expect(parseRufbus(short)).toEqual(short);
    expect(parseRufbus(null)).toBeNull();
    expect(parseRufbus({ ...meta, bookingUrl: 'javascript:alert(1)' })).toBeNull();
    expect(parseRufbus({ ...meta, hours: { weekdays: [6], weekend: [7, 24] } })).toBeNull();
    expect(parseRufbus({ ...meta, hours: null })).toBeNull();
  });

  it('gives the hours of today', () => {
    const rufbus = parseRufbus(meta);
    expect(rufbus).not.toBeNull();
    if (rufbus === null) {
      return;
    }
    // Donnerstag, 24.12.2026
    expect(rufbusToday(rufbus, new Date('2026-12-24T10:00:00+01:00'))).toBe('Heute 6 bis 24 Uhr, an Feiertagen 7 bis 24 Uhr.');
    // Samstag und Sonntag
    expect(rufbusToday(rufbus, new Date('2026-12-26T10:00:00+01:00'))).toBe('Heute 7 bis 24 Uhr.');
    expect(rufbusToday(rufbus, new Date('2026-12-27T23:30:00+01:00'))).toBe('Heute 7 bis 24 Uhr.');
    expect(telHref('0800 288 2222')).toBe('tel:08002882222');
  });
});

describe('signs and loading', () => {
  it('leaves the name off when a fixed sign of the same name stands next to the stop', () => {
    const landmarks = [{ name: 'Bahnhof', x: 401, z: 4 }];
    expect(nameShownElsewhere({ name: 'Bahnhof', x: 385.5, z: -5 }, landmarks)).toBe(true);
    expect(nameShownElsewhere({ name: 'Bahnhof', x: 900, z: -5 }, landmarks)).toBe(false);
    expect(nameShownElsewhere({ name: 'Krankenhaus', x: 401, z: 4 }, landmarks)).toBe(false);
  });

  it('shows the name up to the distance of the places, then only the symbol', () => {
    expect(stopSign(1599)).toBe('label');
    expect(stopSign(1600)).toBe('icon');
  });

  it('keeps the current sign within 100 m of the border, so it does not flicker', () => {
    expect(stopSign(1650, 'label')).toBe('label');
    expect(stopSign(1700, 'label')).toBe('icon');
    expect(stopSign(1550, 'icon')).toBe('icon');
    expect(stopSign(1499, 'icon')).toBe('label');
  });

  it('loads both files once and lets the timetable be missing', async () => {
    const fetcher = vi.fn((url: string) =>
      Promise.resolve(url.endsWith('stops-osm.json') ? new Response(JSON.stringify(OSM)) : new Response('fehlt', { status: 404 })),
    );
    const first = await loadBusStops('/city', fetcher as unknown as typeof fetch);
    await loadBusStops('/city', fetcher as unknown as typeof fetch);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(first.timetable).toBeNull();
    expect(first.stops).toHaveLength(3);
  });

  it('survives a failing network', async () => {
    const fetcher = vi.fn(() => Promise.reject(new Error('offline')));
    expect(await loadBusStops('/city', fetcher as unknown as typeof fetch)).toEqual({ stops: [], timetable: null });
    await loadBusStops('/city', fetcher as unknown as typeof fetch);
    expect(fetcher).toHaveBeenCalledTimes(4);
  });
});
