import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { toCity } from '../engine/geo';
import { parsePois, type Poi } from './pois';
import { checkLabel, dayLabel, distanceText, emptyText, entries, isOpen, osmNoteUrl, poiStatus, signsOf } from './status';

const file = JSON.parse(readFileSync(join(__dirname, '..', '..', '..', 'public', 'city', 'pois-osm.json'), 'utf8')) as { entries: unknown[][] };
const pois = parsePois(file);
/** Montag, 21.12.2026, 19:15 Uhr: eigene Uhr dieser Tests, nicht die der Fixtures */
const EVENING = new Date('2026-12-21T19:15:00+01:00');
const MORNING = new Date('2026-12-21T10:00:00+01:00');

// Selbst gebaute Beispiele
const poi = (patch: Partial<Poi>): Poi => ({
  id: 'n1',
  kind: 'cafe',
  detail: null,
  name: 'Café',
  x: 0,
  z: 0,
  address: null,
  hours: 'Mo-Fr 08:00-18:00',
  check: null,
  wheelchair: null,
  phone: null,
  website: null,
  indoor: false,
  place: null,
  note: null,
  confirmed: null,
  ...patch,
});

describe('state of a place', () => {
  it('is bright when open, muted with a word when closed or unknown', () => {
    expect(poiStatus(poi({}), MORNING)).toMatchObject({ tone: 'open', label: 'offen bis 18:00', sign: null });
    expect(poiStatus(poi({}), new Date('2026-12-21T17:45:00+01:00'))).toMatchObject({ tone: 'closing', sign: 'bald zu' });
    expect(poiStatus(poi({}), EVENING)).toMatchObject({ tone: 'closed', label: 'zu, öffnet morgen um 8:00', sign: 'zu' });
    expect(poiStatus(poi({ hours: 'nach Vereinbarung' }), EVENING)).toMatchObject({ tone: 'unknown', label: 'Zeiten unbekannt', sign: '?' });
    expect(poiStatus(poi({ hours: null }), EVENING)).toMatchObject({ tone: 'unknown', sign: '?' });
    expect(poiStatus(poi({ hours: null, kind: 'post_box' }), EVENING)).toMatchObject({ tone: 'none', label: 'keine Zeiten eingetragen', sign: null });
    // Heiligabend am Nachmittag: kann früher schließen, also nicht offen
    const christmasEve = poiStatus(poi({}), new Date('2026-12-24T14:00:00+01:00'));
    expect(christmasEve).toMatchObject({ tone: 'unknown', label: 'kann heute früher schließen' });
    expect(isOpen(christmasEve)).toBe(false);
  });
});

describe('list of places', () => {
  it('shows only open food places in the evening, open first, then by distance', () => {
    const list = entries(pois, 'food', true, EVENING, { x: -330, z: -630 });
    expect(list.length).toBeGreaterThan(3);
    expect(list.every((entry) => isOpen(entry.status))).toBe(true);
    const distances = list.map((entry) => entry.distance);
    expect([...distances].sort((a, b) => a - b)).toEqual(distances);
  });

  it('keeps places without hours of their kind with „nur offene“ and sorts the open ones first', () => {
    const all = entries(pois, 'everyday', true, EVENING, { x: 0, z: 0 });
    expect(all.some((entry) => entry.poi.kind === 'post_box')).toBe(true);
    const mixed = entries(pois, null, false, EVENING, { x: 0, z: 0 });
    expect(mixed).toHaveLength(pois.length);
    const firstClosed = mixed.findIndex((entry) => !isOpen(entry.status));
    expect(mixed.slice(firstClosed).some((entry) => isOpen(entry.status))).toBe(false);
  });

  it('sorts equal distances by name', () => {
    const list = entries([poi({ id: 'b', name: 'Bert' }), poi({ id: 'a', name: 'Anna' })], 'food', false, EVENING, { x: 0, z: 0 });
    expect(list.map((entry) => entry.poi.name)).toEqual(['Anna', 'Bert']);
  });

  it('turns entries into signs, with the place sign of a supermarket', () => {
    const list = entries(pois, 'shopping', true, MORNING, { x: 0, z: 0 });
    const signs = signsOf(list, 'shopping');
    expect(signs).toHaveLength(list.length);
    const rewe = signs.find((sign) => sign.name === 'REWE');
    expect(rewe).toMatchObject({ place: 35, tone: 'open', kind: 'Supermarkt', suffix: null });
    expect(rewe?.glyph).toMatch(/^<svg aria-hidden="true"/);
    expect(signs.filter((sign) => sign.place !== null).every((sign) => list.find((entry) => entry.poi.id === sign.id)?.poi.kind === 'supermarket')).toBe(true);
  });

  it('explains an empty list', () => {
    expect(emptyText(false, EVENING, [])).toBe('Die Orte konnten nicht geladen werden.');
    expect(emptyText(false, EVENING, [poi({})])).toBe('Hier gibt es keine Orte dieser Gruppe.');
    expect(emptyText(true, EVENING, [poi({})])).toMatch(/^Gerade hat laut OpenStreetMap nichts davon offen/);
    expect(emptyText(true, new Date('2026-12-24T14:00:00+01:00'), [poi({})])).toMatch(/^Heute kann vieles früher schließen/);
    expect(emptyText(true, new Date('2026-12-25T10:00:00+01:00'), [poi({})])).toMatch(/^Heute ist Feiertag/);
  });
});

describe('texts of the card', () => {
  it('writes distances, check dates and days in German', () => {
    expect(distanceText(347)).toBe('350 m');
    expect(distanceText(1234)).toBe('1,2 km');
    expect(checkLabel('2024-07-21')).toBe('geprüft im Juli 2024');
    expect(checkLabel('2026-03')).toBe('geprüft im März 2026');
    expect(checkLabel('2026-13')).toBeNull();
    expect(checkLabel('Juli')).toBeNull();
    expect(checkLabel(null)).toBeNull();
    expect(dayLabel('2027-01-03')).toBe('3. Januar 2027');
    expect(dayLabel('2027-01')).toBeNull();
    expect(dayLabel('2027-00-01')).toBeNull();
  });

  it('links a new note in OpenStreetMap at the place', () => {
    const url = osmNoteUrl({ x: -522.6, z: 151.8 });
    const match = /^https:\/\/www\.openstreetmap\.org\/note\/new#map=19\/(\d+\.\d{6})\/(\d+\.\d{6})$/.exec(url);
    expect(match).not.toBeNull();
    const back = toCity(Number(match?.[2]), Number(match?.[1]));
    expect(back.x).toBeCloseTo(-522.6, 0);
    expect(back.z).toBeCloseTo(151.8, 0);
  });
});
