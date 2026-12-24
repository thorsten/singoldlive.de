import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fitDistance, houseView, startView, tileCentre, tileRadius, type View } from './camera';
import { planTiles, tileOnScreen, visibleTiles, withinReach, type ManifestTile, type Screen } from './tilePlan';

const manifest = JSON.parse(readFileSync(join(__dirname, '..', '..', '..', 'public', 'city', 'manifest.json'), 'utf8')) as {
  tiles: ManifestTile[];
};

describe('planTiles', () => {
  it('loads the tiles in reach, nearest first', () => {
    const { load, unload } = planTiles(manifest.tiles, 0, 0, 300, new Set());

    // Die nächsten Nachbarn liegen 400 m weg: Im Radius 300 sind es nur die vier Kacheln um den Nullpunkt
    expect(load.map((tile) => `${tile.i},${tile.j}`).sort()).toEqual(['-1,-1', '-1,0', '0,-1', '0,0']);
    expect(unload).toEqual([]);

    const wider = planTiles(manifest.tiles, 0, 0, 500, new Set()).load;
    expect(wider.slice(0, 4).map((tile) => `${tile.i},${tile.j}`).sort()).toEqual(['-1,-1', '-1,0', '0,-1', '0,0']);
    expect(wider.length).toBeGreaterThan(4);
  });

  it('keeps loaded tiles until 1.5 times the radius, then frees them', () => {
    const loaded = new Set(['0,0', '-1,-1', '-5,4']);
    const near = planTiles(manifest.tiles, 500, 0, 300, loaded);
    // -1,-1 ist 500 m entfernt, mehr als 1,5 × 300
    expect(near.unload).toEqual(['-1,-1', '-5,4']);
    expect(near.load.some((tile) => tile.i === 0 && tile.j === 0)).toBe(false);

    const far = planTiles(manifest.tiles, 2000, 2000, 300, loaded);
    expect(far.unload).toEqual(['-1,-1', '-5,4', '0,0']);
  });
});

describe('withinReach', () => {
  it('measures from the camera to the nearest point of the tile on the ground', () => {
    const bounds: ManifestTile['bounds'] = [0, 0, 400, 400];
    expect(withinReach(bounds, 200, 300, 200, 300)).toBe(true);
    expect(withinReach(bounds, 200, 301, 200, 300)).toBe(false);
    // 300 m östlich und 400 m hoch: 500 m
    expect(withinReach(bounds, 700, 400, 200, 500)).toBe(true);
    expect(withinReach(bounds, 700, 400, -10, 500)).toBe(false);
  });
});

const DESKTOP: Screen = { width: 1280, height: 800 };
const PHONE: Screen = { width: 412, height: 823 };
const keys = (tiles: readonly ManifestTile[]) => tiles.map((tile) => `${tile.i},${tile.j}`);
/** Was die Engine für einen Blick lädt (planTiles um tileCentre) */
const planned = (view: View) => {
  const centre = tileCentre(view);
  return planTiles(manifest.tiles, centre.x, centre.z, tileRadius(view), new Set()).load;
};
const start = (screen: Screen) => fitDistance(startView(screen.width / screen.height), screen.width / screen.height);

describe('tileOnScreen', () => {
  it('gives the share of the picture a tile covers', () => {
    // Senkrecht von oben aus 1000 m: Das Bild zeigt 536 m in der Höhe (30 Grad), eine Kachel von 400 m liegt ganz darin
    const above: View = { x: 200, y: 0, z: 200, distance: 1000, azimuth: 0, elevation: 84 };
    const whole = tileOnScreen([0, 0, 400, 400], 0, above, { width: 1000, height: 1000 });
    expect(whole.picture).toBeGreaterThan(0.5);
    expect(whole.picture).toBeLessThan(0.75);
    expect(whole.free).toBeCloseTo(whole.picture, 10);
    // Weit daneben und hinter der Kamera: nichts
    expect(tileOnScreen([4000, 0, 4400, 400], 0, above, { width: 1000, height: 1000 })).toEqual({ picture: 0, free: 0 });
    expect(tileOnScreen([0, 4000, 400, 4400], 0, { ...above, elevation: 10 }, { width: 1000, height: 1000 }).picture).toBe(0);
  });

  it('counts only the free part next to card and sheet', () => {
    const view: View = { x: 200, y: 0, z: 200, distance: 1000, azimuth: 0, elevation: 84 };
    const half = tileOnScreen([0, 0, 400, 400], 0, view, { width: 1000, height: 1000, insets: { top: 0, right: 0, bottom: 0, left: 500 } });
    expect(half.free).toBeGreaterThan(half.picture * 0.4);
    expect(half.free).toBeLessThan(half.picture * 0.6);
    const covered = tileOnScreen([0, 0, 400, 400], 0, view, { width: 1000, height: 1000, insets: { top: 600, right: 0, bottom: 600, left: 0 } });
    expect(covered.free).toBe(0);
    expect(covered.picture).toBeGreaterThan(0);
  });

  it('counts houses that reach into the picture from below', () => {
    // Flacher Blick: Der Boden der Kachel liegt knapp unter dem Bildrand, die Dächer ragen hinein
    const view: View = { x: 0, y: 0, z: 0, distance: 400, azimuth: 0, elevation: 10 };
    // Die Kamera steht 394 m südlich in 69 m Höhe; der untere Bildrand trifft den Boden 148 m vor ihr (z = 246)
    const strip: ManifestTile['bounds'] = [-50, 250, 50, 270];
    expect(tileOnScreen(strip, 0, view, DESKTOP).picture).toBeGreaterThan(0);
    expect(tileOnScreen(strip, -30, view, DESKTOP).picture).toBe(0);
  });
});

describe('visibleTiles', () => {
  it('finds the tiles in the picture at the start', () => {
    // Desktop: Die ganze Stadt aus Süden; im Bild liegen 17 der 88 geladenen Kacheln, alle um den Blickpunkt
    const desktop = visibleTiles(planned(start(DESKTOP)), start(DESKTOP), DESKTOP);
    expect(planned(start(DESKTOP))).toHaveLength(88);
    expect(desktop).toHaveLength(17);
    expect(keys(desktop)).toEqual(expect.arrayContaining(['0,0', '-1,0', '0,-1', '-1,-1']));
    // Telefon hochkant: der Bahnhof; fünf von 52
    const phone = visibleTiles(planned(start(PHONE)), start(PHONE), PHONE);
    expect(planned(start(PHONE))).toHaveLength(52);
    expect(keys(phone).sort()).toEqual(['0,-1', '0,-2', '0,0', '1,-1', '1,0']);
    // Alles, was im Bild liegt, wird auch geladen
    expect(visibleTiles(manifest.tiles, start(DESKTOP), DESKTOP)).toHaveLength(17);
  });

  it('uses the ground under the tile', () => {
    const view = houseView(100, 100);
    const flat = visibleTiles(manifest.tiles, view, DESKTOP);
    // Läge der Boden 5000 m tiefer, wäre vom Haus nichts im Bild
    expect(flat.length).toBeGreaterThan(0);
    expect(visibleTiles(manifest.tiles, view, DESKTOP, () => -5000).length).toBeLessThan(flat.length);
  });
});
