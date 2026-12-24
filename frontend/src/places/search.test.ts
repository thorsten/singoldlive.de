import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parsePois, resetPois } from './pois';
import { poiFinder, searchPois } from './search';

const file = JSON.parse(readFileSync(join(__dirname, '..', '..', '..', 'public', 'city', 'pois-osm.json'), 'utf8')) as { entries: unknown[][] };
const pois = parsePois(file);
const MORNING = new Date('2026-12-21T10:00:00+01:00');
const EVENING = new Date('2026-12-21T19:15:00+01:00');

describe('search for places', () => {
  afterEach(() => {
    resetPois();
    vi.unstubAllGlobals();
  });

  it('finds kinds by their word: „Bäcker“, „Toilette“, „Arzt“', () => {
    expect(searchPois(pois, 'Bäcker', MORNING).map((hit) => hit.name)).toContain('Bäckerei Müller');
    expect(searchPois(pois, 'Toilette', MORNING)).toHaveLength(2);
    expect(searchPois(pois, 'toilette', MORNING)[0]).toMatchObject({ name: 'Toilette', detail: 'Toilette · keine Zeiten eingetragen' });
    expect(searchPois(pois, 'Arzt', MORNING, 20).length).toBeGreaterThanOrEqual(11);
    expect(searchPois(pois, 'Friseur', MORNING, 20).length).toBe(13);
  });

  it('limits to open places with „offen“', () => {
    const open = searchPois(pois, 'Apotheke offen', MORNING);
    expect(open).toHaveLength(4);
    expect(open.every((hit) => hit.detail.startsWith('Apotheke · offen bis'))).toBe(true);
    expect(searchPois(pois, 'Apotheke offen', EVENING)).toEqual([]);
    expect(searchPois(pois, 'Apotheke', EVENING)).toHaveLength(4);
    expect(searchPois(pois, 'jetzt geöffnet Apotheke', MORNING)).toHaveLength(4);
  });

  it('needs every word, at least two letters and more than „offen“', () => {
    expect(searchPois(pois, 'Sonnen Apotheke', MORNING).map((hit) => hit.name)).toEqual(['Sonnen-Apotheke']);
    expect(searchPois(pois, 'offen', MORNING)).toEqual([]);
    expect(searchPois(pois, 'a', MORNING)).toEqual([]);
    expect(searchPois(pois, '', MORNING)).toEqual([]);
  });

  it('puts open places first and limits the hits', () => {
    const hits = searchPois(pois, 'Essen und Trinken', EVENING, 40);
    expect(hits.length).toBeGreaterThan(6);
    const firstClosed = hits.findIndex((hit) => !/· (offen|schließt)/.test(hit.detail));
    expect(hits.slice(firstClosed).some((hit) => /· offen/.test(hit.detail))).toBe(false);
    expect(searchPois(pois, 'Essen und Trinken', EVENING)).toHaveLength(6);
  });

  it('never finds a defibrillator while the switch is off', () => {
    expect(searchPois(pois, 'Defibrillator', MORNING)).toEqual([]);
    expect(searchPois(pois, 'Defi', MORNING)).toEqual([]);
  });

  it('loads the file for the finder', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(file))));
    const finder = await poiFinder();
    expect(finder.find('Bäcker', MORNING).length).toBeGreaterThan(0);
  });
});
