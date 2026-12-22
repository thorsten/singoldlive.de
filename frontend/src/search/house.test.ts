import { describe, expect, it } from 'vitest';
import { mockCity } from '../test/city';
import type { Address } from './addressIndex';
import { HOME_KEY, buildingHeight, loadHome, saveHome } from './house';

const church: Address = {
  street: 'Testweg',
  number: '1',
  x: -323,
  z: -20,
  buildings: [],
  sources: ['lod2'],
};

describe('house', () => {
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
    expect(height).not.toBeNull();
    expect(height).toBeGreaterThan(0);
    expect(await buildingHeight(church)).toBeNull();
  });
});
