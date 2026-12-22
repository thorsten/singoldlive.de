import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { addressesOf, buildIndex, distance, loadAddresses, normalizeStreet, parseQuery, search, type AddressFile } from './addressIndex';

const read = (name: string) =>
  JSON.parse(readFileSync(join(__dirname, '..', '..', '..', 'public', 'city', name), 'utf8')) as AddressFile;
const index = buildIndex([read('addresses-lod2.json'), read('addresses-osm.json')]);
const label = (query: string, limit = 3) => search(index, query, limit).map((a) => `${a.street} ${a.number}`);

describe('normalize', () => {
  it('treats Straße, strasse and str. alike', () => {
    expect(normalizeStreet('Augsburger Straße')).toBe('augsburgerstr');
    expect(normalizeStreet('augsburger strasse')).toBe('augsburgerstr');
    expect(normalizeStreet('Augsburger Str.')).toBe('augsburgerstr');
    expect(normalizeStreet('Adolph-Kolping-Str')).toBe('adolphkolpingstr');
    expect(normalizeStreet('Schäfflerweg')).toBe('schaefflerweg');
  });

  it('splits street and number', () => {
    expect(parseQuery('Allgäustr. 12 a')).toEqual({ street: 'allgaeustr', number: '12a' });
    expect(parseQuery('Hauptstr 3-5')).toEqual({ street: 'hauptstr', number: '3-5' });
    expect(parseQuery('Amselweg')).toEqual({ street: 'amselweg', number: null });
    expect(parseQuery('12')).toEqual({ street: '12', number: null });
  });

  it('counts swapped letters as one error', () => {
    expect(distance('amselweg', 'amselweg')).toBe(0);
    expect(distance('masel', 'amsel')).toBe(1);
    expect(distance('', 'abc')).toBe(3);
  });
});

describe('search', () => {
  it('merges both files into one entry per address with both sources', () => {
    // Adolph-Kolping-Straße 1 steht in beiden Dateien
    const [hit] = search(index, 'Adolph-Kolping-Straße 1', 1);
    expect(hit?.street).toBe('Adolph-Kolping-Straße');
    expect(hit?.number).toBe('1');
    expect(hit?.sources.sort()).toEqual(['lod2', 'osm']);
    expect(hit?.buildings.length).toBeGreaterThanOrEqual(1);
    expect(index.attributions.osm).toBe('© OpenStreetMap-Mitwirkende');
    expect(index.addresses.length).toBeLessThan(3583 + 803);
  });

  it('finds streets despite typos, abbreviations and missing umlauts', () => {
    expect(label('augsburger str 1', 1)).toEqual(['Augsburger Straße 1']);
    expect(label('Augsburgerstrasse 1', 1)).toEqual(['Augsburger Straße 1']);
    expect(label('Algäustraße', 1)[0]).toMatch(/^Allgäustraße /);
    expect(label('Allgaeustr', 1)[0]).toMatch(/^Allgäustraße /);
    expect(label('Amslweg', 1)[0]).toMatch(/^Amselweg /);
  });

  it('completes while typing and prefers exact house numbers', () => {
    expect(label('Augsb', 1)[0]).toMatch(/^Augsburger Straße /);
    const ones = search(index, 'Augsburger Straße 1', 8).map((a) => a.number);
    expect(ones[0]).toBe('1');
    expect(ones.every((n) => n.startsWith('1'))).toBe(true);
  });

  it('finds nothing for nonsense or an empty query', () => {
    expect(search(index, 'xyzxyzxyz')).toEqual([]);
    expect(search(index, '')).toEqual([]);
    expect(search(index, 'Amselweg 999')).toEqual([]);
  });

  it('keeps positions in metres of the city', () => {
    const [hit] = search(index, 'Adolph-Kolping-Straße 1', 1);
    expect(Math.abs(hit?.x ?? 99_999)).toBeLessThan(2600);
    expect(Math.abs(hit?.z ?? 99_999)).toBeLessThan(2400);
  });
});

describe('loadAddresses', () => {
  it('loads both files and reports errors', async () => {
    const fetcher = vi.fn((url: string) =>
      Promise.resolve(new Response(readFileSync(join(__dirname, '..', '..', '..', 'public', url)))),
    );
    const loaded = await loadAddresses('city', fetcher as unknown as typeof fetch);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(loaded.addresses).toHaveLength(index.addresses.length);

    const failing = (() => Promise.resolve(new Response('', { status: 404 }))) as unknown as typeof fetch;
    await expect(loadAddresses('/city', failing)).rejects.toThrow('HTTP 404');
  });
});

describe('addressesOf', () => {
  it('finds the addresses of a building from its reference and nothing for an unknown one', () => {
    const [first] = search(index, 'augsburger straße 1');
    const ref = first?.buildings[0];
    expect(ref).toBeDefined();
    const found = addressesOf(index, ref ?? { set: 'lod2', i: 0, j: 0, index: 0 });
    expect(found.map((a) => `${a.street} ${a.number}`)).toContain('Augsburger Straße 1');
    expect(addressesOf(index, { set: 'osm', i: 99, j: 99, index: 0 })).toEqual([]);
  });
});
