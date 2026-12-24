import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CONFIRMED_DEFIBRILLATORS, DEFIBRILLATORS_ENABLED, PHARMACY_FINDER } from './config';
import { GROUPS, groupsOf, inGroup, kindLabel, loadPois, parsePois, poiName, resetPois, SHOP_LABELS } from './pois';

const file = JSON.parse(readFileSync(join(__dirname, '..', '..', '..', 'public', 'city', 'pois-osm.json'), 'utf8')) as { entries: unknown[][] };

describe('places from pois-osm.json', () => {
  afterEach(() => resetPois());

  it('keeps every entry of the real file, but no defibrillator while the switch is off', () => {
    expect(DEFIBRILLATORS_ENABLED).toBe(false);
    expect(CONFIRMED_DEFIBRILLATORS).toEqual([]);
    const pois = parsePois(file);
    expect(pois).toHaveLength(184 - 3);
    expect(pois.some((poi) => poi.kind === 'defibrillator')).toBe(false);
    const bakery = pois.find((poi) => poi.id === 'n691519171');
    expect(bakery).toMatchObject({ name: 'Bäckerei Müller', x: -522.6, z: 151.8, hours: 'Mo-Fr 05:30-18:00; Sa 05:30-12:00; Su 08:00-11:00', check: '2022-07-24', indoor: false, place: null });
    expect(pois.find((poi) => poi.name === 'REWE')?.place).toBe(35);
  });

  it('counts the places per group, pharmacies in health and emergency', () => {
    const pois = parsePois(file);
    const counts = Object.fromEntries(GROUPS.map(({ key }) => [key, pois.filter((poi) => inGroup(poi, key)).length]));
    expect(counts).toEqual({ food: 40, shopping: 73, health: 22, everyday: 45, emergency: 5 });
    expect(groupsOf('pharmacy')).toEqual(['health', 'emergency']);
    expect(groupsOf('office')).toEqual([]);
  });

  it('shows only confirmed defibrillators once the switch is on', () => {
    const pois = parsePois(file, { enabled: true, confirmed: [{ id: 'n13516794601', date: '2027-01-10' }] });
    const defibrillators = pois.filter((poi) => poi.kind === 'defibrillator');
    expect(defibrillators).toHaveLength(1);
    expect(defibrillators[0]).toMatchObject({ note: 'In Raiffeisenbank', confirmed: '2027-01-10', indoor: true, check: '2026-02-01' });
    expect(parsePois(file, { enabled: false, confirmed: [{ id: 'n13516794601', date: '2027-01-10' }] }).some((poi) => poi.kind === 'defibrillator')).toBe(false);
  });

  it('labels kinds and unnamed places in German', () => {
    expect(kindLabel({ kind: 'shop', detail: 'hairdresser' })).toBe('Friseur');
    expect(kindLabel({ kind: 'shop', detail: 'unknown_thing' })).toBe('Laden');
    expect(kindLabel({ kind: 'shop', detail: null })).toBe('Laden');
    expect(kindLabel({ kind: 'nothing', detail: null })).toBe('Ort');
    expect(poiName({ name: '', kind: 'post_box', detail: null })).toBe('Briefkasten');
    expect(poiName({ name: 'Ihle', kind: 'bakery', detail: null })).toBe('Ihle');
    // Jede übrige Art aus dem Prüfbericht hat ein Wort
    const details = new Set(parsePois(file).flatMap((poi) => (poi.kind === 'shop' && poi.detail !== null ? [poi.detail] : [])));
    expect([...details].filter((detail) => SHOP_LABELS[detail] === undefined)).toEqual([]);
  });

  it('drops broken entries and unsafe websites', () => {
    const pois = parsePois({
      entries: [
        'x',
        ['n1', 'office', null, 'Kanzlei', 1, 2],
        ['n2', 'cafe', null, 'Café', 'a', 2],
        ['n3', 'cafe', null, 'Ein Café', 10, 20, '', null, null, 'maybe', '', 'javascript:alert(1)', 0, -1, 'x'],
        ['n4', 'cafe', 'x', 'Zwei', 10, 20, 'Weg 1', 'Mo 08:00-10:00', '2024-07', 'limited', '+49 1', 'http://zwei.example', 1, 3, null],
      ],
    });
    expect(pois.map((poi) => poi.id)).toEqual(['n3', 'n4']);
    expect(pois[0]).toMatchObject({ address: null, wheelchair: null, phone: null, website: null, place: null, note: null, x: 1, z: 2 });
    expect(pois[1]).toMatchObject({ detail: 'x', wheelchair: 'limited', website: 'http://zwei.example', indoor: true, place: 3 });
    expect(parsePois(null)).toEqual([]);
    expect(parsePois({ entries: 'x' })).toEqual([]);
  });

  it('loads the file once and tries again after a failure', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(new Response('', { status: 500 })).mockResolvedValue(new Response(JSON.stringify(file)));
    expect(await loadPois('/city', fetcher)).toEqual([]);
    expect((await loadPois('/city', fetcher)).length).toBe(181);
    await loadPois('/city', fetcher);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher).toHaveBeenCalledWith('/city/pois-osm.json');
  });

  it('keeps the pharmacy finder without unverified address and number', () => {
    expect(PHARMACY_FINDER.url).toBeNull();
    expect(PHARMACY_FINDER.phone).toBeNull();
  });
});
