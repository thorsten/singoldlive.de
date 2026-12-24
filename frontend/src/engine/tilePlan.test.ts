import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fitDistance, flight, houseView, PLACES, startView, tileCentre, tileRadius, viewAt, type View } from './camera';
import { orderTiles, planTiles, tileOnScreen, visibleTiles, withinReach, type ManifestTile, type Screen } from './tilePlan';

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

describe('orderTiles', () => {
  /** Die ersten Kacheln der Reihenfolge decken das Bild; danach kommt nur noch, was nicht zu sehen ist */
  const expectPictureFirst = (view: View, screen: Screen) => {
    const load = planned(view);
    const order = orderTiles(load, view, screen);
    const visible = new Set(keys(visibleTiles(load, view, screen)));
    expect(visible.size).toBeGreaterThan(0);
    expect(new Set(keys(order.slice(0, visible.size)))).toEqual(visible);
    // Nur sortiert: dieselben Kacheln wie planTiles
    expect(keys(order).sort()).toEqual(keys(load).sort());
    return order;
  };

  it('starts on the desktop with the foreground', () => {
    const order = expectPictureFirst(start(DESKTOP), DESKTOP);
    // Die vier Kacheln um den Blickpunkt füllen drei Viertel des Bilds; bisher kamen sie an Stelle 13 bis 20
    expect(keys(order.slice(0, 4))).toEqual(['0,0', '-1,0', '0,-1', '-1,-1']);
    const before = keys(planned(start(DESKTOP)));
    expect(before.indexOf('0,0')).toBeGreaterThan(12);
    // Nach dem Bild: der Rest nach Abstand zum Blickpunkt
    const rest = order.slice(17).map((tile) => Math.hypot(Math.max(tile.bounds[0] - 10, 0, 10 - tile.bounds[2]), Math.max(tile.bounds[1] - 5, 0, 5 - tile.bounds[3])));
    expect(rest).toEqual([...rest].sort((a, b) => a - b));
  });

  it('starts on the phone with the station', () => {
    const order = expectPictureFirst(start(PHONE), PHONE);
    // Der Bahnhof (x 448, z -55) liegt in 1,-1; davor im Bild 1,0
    expect(keys(order.slice(0, 3)).sort()).toEqual(['0,-1', '1,-1', '1,0']);
  });

  it('puts the free part before what card, sheet and values cover', () => {
    // Blatt über der unteren Bildhälfte (Telefon mit Hauskarte): Was darunter liegt, kommt nach dem freien Teil
    const view = start(PHONE);
    const screen: Screen = { ...PHONE, insets: { top: 60, right: 0, bottom: 480, left: 0 } };
    const load = planned(view);
    const order = orderTiles(load, view, screen);
    const groups = order.map((tile) => {
      const { picture, free } = tileOnScreen(tile.bounds, 0, view, screen);
      return free > 0.00002 ? 0 : picture > 0.00002 ? 1 : 2;
    });
    expect(groups).toEqual([...groups].sort((a, b) => a - b));
    expect(groups.filter((group) => group === 1).length).toBeGreaterThan(0);
    expect(keys(order).sort()).toEqual(keys(load).sort());
    // Ohne Blatt stünde die vorderste Kachel vorn; mit Blatt die, die im freien Teil am meisten zeigt
    expect(keys(order)[0]).not.toBe(keys(orderTiles(load, view, PHONE))[0]);
  });

  it('keeps the picture first in a flat view', () => {
    // Blick über die Stadt zum Horizont (Wert „Himmel“): viele Kacheln im Bild, die nahen sind die großen
    const view = fitDistance(PLACES.sky, 1.6);
    const order = expectPictureFirst(view, DESKTOP);
    const shares = order.slice(0, 6).map((tile) => tileOnScreen(tile.bounds, 0, view, DESKTOP).picture);
    expect(shares).toEqual([...shares].sort((a, b) => b - a));
    expect(visibleTiles(planned(view), view, DESKTOP).length).toBeGreaterThan(17);
  });

  it('follows a flight to a house', () => {
    const journey = flight(start(DESKTOP), houseView(-900, 1200));
    for (const t of [0, 0.5, 1, 1.5, 1.9]) {
      expectPictureFirst(viewAt(journey, t), DESKTOP);
    }
    // Am Ziel: die Kachel des Hauses zuerst
    const arrived = viewAt(journey, 1.9);
    expect(keys(orderTiles(planned(arrived), arrived, DESKTOP))[0]).toBe('-3,3');
  });

  it('uses the ground under the tiles', () => {
    const view = start(DESKTOP);
    expect(keys(orderTiles(planned(view), view, DESKTOP, () => 0))).not.toEqual(keys(orderTiles(planned(view), view, DESKTOP, (x) => (x > 0 ? -400 : 0))));
  });
});
