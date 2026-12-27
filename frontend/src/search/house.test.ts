// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { mockCity } from '../test/city';
import type { Address } from './addressIndex';
import { HOME_EVENT, HOME_KEY, buildingHeight, loadHome, loadHomeSettings, saveHome, saveHomeSettings } from './house';

const church: Address = {
  street: 'Testweg',
  number: '1',
  x: -323,
  z: -20,
  buildings: [],
  sources: ['lod2'],
};

describe('house', () => {
  it('keeps own modules and the turned roof with the remembered house, nowhere else', () => {
    expect(loadHomeSettings()).toEqual({ solar: 0, roofTurned: false });
    // Ohne gemerktes Haus wird nichts gespeichert
    saveHomeSettings({ solar: 3, roofTurned: true });
    expect(window.localStorage.getItem(HOME_KEY)).toBeNull();

    saveHome(church);
    let events = 0;
    const count = () => events++;
    window.addEventListener(HOME_EVENT, count);
    saveHomeSettings({ solar: 2, roofTurned: true });
    window.removeEventListener(HOME_EVENT, count);
    expect(events).toBe(1);
    expect(loadHomeSettings()).toEqual({ solar: 2, roofTurned: true });
    expect(loadHome()).toMatchObject({ street: 'Testweg', number: '1' });
    expect(Object.keys(window.localStorage)).toEqual([HOME_KEY]);

    // Kaputte Werte zählen als nicht gesetzt; mit dem Haus verschwinden die Einstellungen
    window.localStorage.setItem(HOME_KEY, JSON.stringify({ ...church, solar: 9, roofTurned: 'ja' }));
    expect(loadHomeSettings()).toEqual({ solar: 0, roofTurned: false });
    saveHome(null);
    expect(loadHomeSettings()).toEqual({ solar: 0, roofTurned: false });
  });

  it('remembers and forgets the house in localStorage only', () => {
    expect(loadHome()).toBeNull();
    saveHome(church);
    expect(JSON.parse(window.localStorage.getItem(HOME_KEY) ?? '{}')).toMatchObject({ street: 'Testweg' });
    expect(loadHome()).toEqual(church);
    saveHome(null);
    expect(loadHome()).toBeNull();

    window.localStorage.setItem(HOME_KEY, '{kaputt');
    expect(loadHome()).toBeNull();
    window.localStorage.setItem(HOME_KEY, '{"street":1}');
    expect(loadHome()).toBeNull();
  });

  it('reads the height of the tallest building from the tiles', async () => {
    mockCity();
    // Gebäude 0 der Kachel lod2/x-1z-1 und ein Verweis auf eine fehlende Kachel
    const height = await buildingHeight({
      ...church,
      buildings: [
        { set: 'lod2', i: -1, j: -1, index: 0 },
        { set: 'osm', i: 99, j: 99, index: 0 },
      ],
    });
    expect(height?.height).toBeGreaterThan(0);
    expect(height?.estimated).toBe(false);
    expect(await buildingHeight(church)).toBeNull();
    // Altmühlstraße 6 steht nur in OpenStreetMap: Höhe geschätzt
    expect(await buildingHeight({ ...church, buildings: [{ set: 'osm', i: -3, j: 2, index: 3 }] })).toEqual({ height: 5.7, estimated: true });
  });
});
