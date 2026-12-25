import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { houseView, PLACES, startView } from './camera';
import { chargingMarkers, DOT_LIFT, LABEL_LIFT as CHARGING_LABEL } from './charging';
import { decodeTile } from './decode';
import { WAYS } from './geometry/ground';
import {
  BRIDGE,
  FLAT,
  groundAt,
  groundFromFiles,
  limitGrade,
  bridgeSpan,
  nearestValue,
  outsideCircles,
  PLATE,
  plateMesh,
  resample,
  shapeGround,
  TRACK,
  trackHeight,
  trackProfile,
  WATER,
  waterCourse,
  waterLevel,
  type Ground,
} from './groundModel';
import { HOME_HEIGHT, LANDMARKS, placeLandmarks, signPosition, type PlacesFile } from './landmarks';
import { BAND_LIFT, routeBand } from './route/draw';
import { BLOCK_TOLERANCE, decodeTerrain, heightAt, type Terrain } from './terrain';
import { CAR, CAR_LIFT, carPlacement, LABEL_LIFT, SIGN_LIFT, STATION, trackRoutes, type Route } from './trains';

const CITY = join(__dirname, '..', '..', '..', 'public', 'city');

function file(path: string): ArrayBuffer {
  const bytes = readFileSync(join(CITY, path));
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

const manifest = JSON.parse(readFileSync(join(CITY, 'manifest.json'), 'utf8')) as {
  terrain: { path: string; sha256: string; license: string };
  trains: string;
  water: string;
  tiles: { bounds: [number, number, number, number] }[];
};

/** Selbst gebautes Raster: columns × rows Knoten im Abstand step ab (0, 0), Höhe aus einer Formel */
function made(height: (x: number, z: number) => number, columns = 21, rows = 21, step = 10): Terrain {
  const heights = new Float64Array(columns * rows);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < columns; c++) {
      heights[r * columns + c] = height(c * step, r * step);
    }
  }
  return { x0: 0, z0: 0, step, columns, rows, heights, bases: new Map() };
}

describe('ground model, pure parts', () => {
  it('is flat without a raster', () => {
    expect(groundAt(null)(120, -40)).toBe(0);
    expect(FLAT(1, 2)).toBe(0);
    expect(trackHeight(null)(5, 5)).toBe(0);
    // Ein Raster ohne Gleishöhe: die Gleise nehmen den Boden
    const slope = made((x) => x / 10);
    expect(trackHeight(slope)(55, 20)).toBeCloseTo(5.5);
  });

  it('cuts a line into pieces no longer than the step and keeps its corners', () => {
    expect(resample([[0, 0], [25, 0], [25, 5]], 10)).toEqual([
      [0, 0],
      [25 / 3, 0],
      [50 / 3, 0],
      [25, 0],
      [25, 5],
    ]);
  });

  it('limits the grade both ways and stays centred', () => {
    const at = [0, 10, 20, 30, 40];
    const limited = limitGrade([0, 0, 5, 0, 0], at, 0.01);
    for (let k = 1; k < limited.length; k++) {
      expect(Math.abs((limited[k] as number) - (limited[k - 1] as number))).toBeLessThanOrEqual(0.1 + 1e-9);
    }
    // Eine Spitze wird gekappt und ein Loch gefüllt, beides gleich stark
    expect(limitGrade([0, 0, -5, 0, 0], at, 0.01).map((v) => -v)).toEqual(limited);
  });

  it('smooths the track to at most one per cent', () => {
    const bumpy: (x: number, z: number) => number = (x) => Math.sin(x / 30) * 3 + x * 0.02;
    const { points, levels } = trackProfile([[0, 0], [1000, 0]], bumpy);
    for (let k = 1; k < points.length; k++) {
      const length = Math.abs((points[k]?.[0] ?? 0) - (points[k - 1]?.[0] ?? 0));
      expect(Math.abs((levels[k] as number) - (levels[k - 1] as number)) / length).toBeLessThanOrEqual(TRACK.grade + 1e-9);
    }
  });

  it('never lets water run uphill and keeps it level across', () => {
    const course = waterCourse([[0, 0], [0, 200]], 4, (x, z) => z / 20 + x * 0.5);
    for (let k = 1; k < course.levels.length; k++) {
      expect(course.levels[k]).toBeLessThanOrEqual(course.levels[k - 1] as number);
    }
    // Quer liegt der tiefste Boden der Ufer (x ± 2 m), hier das linke Ufer
    expect(course.levels[0]).toBeCloseTo(-1);
    // Ein Lauf, der am Ende eines höheren beginnt, setzt dessen Spiegel fort
    expect(waterCourse([[0, 0], [0, 10]], 2, () => 5, 3).levels).toEqual([3, 3, 3]);
  });

  it('finds the nearest value on a line and the level of the nearest stream', () => {
    expect(nearestValue([[0, 0], [10, 0]], [2, 4], 5, 3)).toEqual({ distance: 3, value: 3 });
    const ground = { water: [{ width: 4, points: [[0, 0], [10, 0]] as [number, number][], levels: [2, 1] }] };
    expect(waterLevel(ground, 5, 2.5)).toBeCloseTo(1.5);
    expect(waterLevel(ground, 5, 10)).toBeNull();
  });

  it('shapes a synthetic raster: level tracks, a bed under the stream, and simplified blocks', () => {
    // Selbst gebaut: Hang nach Osten (1 m je 10 m), ein Bach von Norden nach Süden, ein Gleis von West nach Ost
    const slope = made((x) => x / 10, 41, 41);
    const ground = shapeGround(slope, [[[0, 100], [400, 100]]], [{ width: 4, points: [[300, 0], [300, 400]] }]);
    expect(ground.track?.levels.length).toBeGreaterThan(10);
    // Entlang des Gleises höchstens 1 % (Raster und Vereinfachung zusammen knapp darüber)
    for (let x = 0; x < 390; x += 5) {
      expect(Math.abs(heightAt(ground, x + 5, 100) - heightAt(ground, x, 100)) / 5).toBeLessThanOrEqual(0.0125);
    }
    // Quer zum Gleis eben bis TRACK.core
    expect(heightAt(ground, 200, 100 - TRACK.core + 2)).toBeCloseTo(heightAt(ground, 200, 100), 1);
    // Weit weg bleibt der Hang
    expect(heightAt(ground, 100, 350)).toBeCloseTo(10, 0);
    // Bett unter dem Spiegel
    expect(heightAt(ground, 300, 300)).toBeLessThanOrEqual((waterLevel(ground, 300, 300) ?? 0) - WATER.depth + 0.25);
    expect(ground.blocks?.size.length).toBeLessThan(40 * 40);
    // Ohne Gleise und Wasser keine Formung
    const plain = shapeGround(slope, [], []);
    expect(plain.track).toBeNull();
    expect(heightAt(plain, 155, 20)).toBeCloseTo(15.5, 1);
  });

  it('cuts the ground under a railway bridge and keeps the trains on the bridge', () => {
    // Selbst gebaut: ebenes Gelände, Gleis von West nach Ost bei z = 200, Straße von Nord nach Süd darunter, 3,3 m frei
    const plain = made(() => 0, 41, 41);
    const road: [number, number][] = [
      [200, 60],
      [200, 340],
    ];
    const ground = shapeGround(plain, [[[0, 200], [400, 200]]], [], [{ x: 200, z: 200, clearance: 3.3, points: road }]);
    const [cut] = ground.underpasses;
    expect(cut?.track).toBeCloseTo(0, 6);
    const floor = BRIDGE.bed - BRIDGE.deck - 3.3 - BRIDGE.roadLift;
    expect(cut?.floor).toBeCloseTo(floor, 6);
    // Rechtwinklig gekreuzt: Die Brücke reicht so weit wie der Einschnitt neben der Straße
    expect(cut?.span).toBeCloseTo(BRIDGE.core + BRIDGE.blend + 2, 6);
    // Unter der Brücke liegt der Boden so tief, dass über der Fahrbahn 3,3 m frei bleiben (Vereinfachung: 0,2 m)
    expect(Math.abs(heightAt(ground, 200, 200) - floor)).toBeLessThanOrEqual(BLOCK_TOLERANCE * 2 + 0.01);
    // Zur Seite steigt die Rampe mit höchstens 7 % und erreicht das Gelände
    expect(heightAt(ground, 200, 200 + BRIDGE.flat + 20)).toBeGreaterThan(floor + 0.5);
    expect(heightAt(ground, 200, 340)).toBeCloseTo(0, 1);
    // Neben der Straße bleibt das Gleis auf seinem Damm, auch der Zug über der Brücke
    expect(heightAt(ground, 120, 200)).toBeCloseTo(0, 1);
    const tracks = trackHeight(ground);
    expect(tracks(200, 200)).toBeCloseTo(0, 6);
    expect(tracks(120, 200)).toBeCloseTo(heightAt(ground, 120, 200), 6);
    // Ohne Gleise keine Unterführung
    expect(shapeGround(plain, [], [], [{ x: 200, z: 200, clearance: 3.3, points: road }]).underpasses).toEqual([]);
  });

  it('makes a bridge longer where the road crosses at a slant', () => {
    const track: [number, number][] = [
      [0, 0],
      [100, 0],
    ];
    const straight = bridgeSpan([[50, -50], [50, 50]], track, 50, 0);
    const slant = bridgeSpan([[0, -50], [100, 50]], track, 50, 0);
    expect(slant).toBeGreaterThan(straight * 1.3);
    expect(bridgeSpan([[0, -1], [100, 1]], track, 50, 0)).toBe(60);
  });

  it('leaves out the pieces of a line inside circles', () => {
    const line: [number, number][] = [
      [0, 0],
      [100, 0],
    ];
    expect(outsideCircles(line, [])).toEqual([line]);
    const parts = outsideCircles(line, [{ x: 50, z: 0, r: 10 }]);
    expect(parts).toHaveLength(2);
    expect(parts[0]?.at(-1)?.[0]).toBeCloseTo(40, 0);
    expect(parts[1]?.[0]?.[0]).toBeCloseTo(60, 0);
    expect(outsideCircles(line, [{ x: 50, z: 0, r: 80 }])).toEqual([]);
    expect(outsideCircles([[0, 0]], [])).toEqual([]);
  });

  it('knows how high the bed lies on the ground', () => {
    expect(BRIDGE.bed).toBe(WAYS[7]?.y);
  });

  it('builds a plate that never rises above the ground and faces up', () => {
    const hill = made((x, z) => Math.sin(x / 40) * 4 + Math.cos(z / 30) * 3);
    const { position, index } = plateMesh(hill, { x0: 0, x1: 200, z0: 0, z1: 200 });
    for (let k = 0; k < position.length; k += 3) {
      expect(position[k + 1]).toBeLessThanOrEqual(heightAt(hill, position[k] as number, position[k + 2] as number) - PLATE.below + 1e-5);
    }
    const [a, b, c] = [index[0], index[1], index[2]].map((v) => [position[(v as number) * 3], position[(v as number) * 3 + 1], position[(v as number) * 3 + 2]] as number[]);
    const u = [b![0]! - a![0]!, b![1]! - a![1]!, b![2]! - a![2]!];
    const w = [c![0]! - a![0]!, c![1]! - a![1]!, c![2]! - a![2]!];
    expect(u[2]! * w[0]! - u[0]! * w[2]!).toBeGreaterThan(0);
  });
});

/**
 * Abnahme auf den echten Daten (data/raw/gelaende-live/AUFTRAG.md, „Fertig, wenn“): Kein Zug, keine Säule, kein
 * Schild und kein Weg liegt unter dem Boden oder mehr als 0,5 m über der vorgesehenen Höhe.
 */
describe('the real town on its ground', () => {
  const ground = groundFromFiles(file(manifest.terrain.path), file(manifest.trains), file(manifest.water));

  it('opens the four underpasses under the railway (Taubentalstraße, Südostspange, Holzheystraße, a district road)', () => {
    expect(ground.underpasses).toHaveLength(4);
    for (const cut of ground.underpasses) {
      // Unter der Brücke bleibt die lichte Höhe frei; die Fahrbahn liegt BRIDGE.roadLift über dem Boden
      const road = heightAt(ground, cut.x, cut.z) + BRIDGE.roadLift;
      const deck = cut.track + BRIDGE.bed - BRIDGE.deck;
      expect(deck - road).toBeGreaterThanOrEqual(cut.clearance - BLOCK_TOLERANCE * 2 - 0.01);
      // Der Zug fährt auf der Brücke (Gleisbett oben auf der Platte), nicht im Einschnitt
      expect(trackHeight(ground)(cut.x, cut.z) + BRIDGE.bed).toBeCloseTo(deck + BRIDGE.deck, 6);
    }
  });
  const height = groundAt(ground);
  const routes = trackRoutes(decodeTile(file(manifest.trains)).trains) as Record<'east' | 'west', Route>;
  const xs = manifest.tiles.flatMap((tile) => [tile.bounds[0], tile.bounds[2]]);
  const zs = manifest.tiles.flatMap((tile) => [tile.bounds[1], tile.bounds[3]]);
  const inTown = (x: number, z: number) => x >= Math.min(...xs) && x <= Math.max(...xs) && z >= Math.min(...zs) && z <= Math.max(...zs);

  it('lists the raster in the manifest with checksum and licence and shapes it quickly', () => {
    expect(manifest.terrain.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(manifest.terrain.license).toBe('CC BY 4.0');
    const started = performance.now();
    groundFromFiles(file(manifest.terrain.path), file(manifest.trains), file(manifest.water));
    expect(performance.now() - started).toBeLessThan(2000);
    // Ohne Zugwege und Wasser bleibt das Raster ungeformt, aber vereinfacht
    const plain = groundFromFiles(file(manifest.terrain.path), null, null);
    expect(plain.track).toBeNull();
    expect(plain.water).toEqual([]);
  });

  it('keeps the simplified ground within 2 × 10 cm of the shaped raster and without cracks', () => {
    const raw = decodeTerrain(file(manifest.terrain.path));
    const shaped: Terrain = { ...raw };
    // Ungeformtes, unvereinfachtes Raster gegen das vereinfachte ohne Formung: höchstens 2 × BLOCK_TOLERANCE
    const plain = groundFromFiles(file(manifest.terrain.path), null, null);
    let worst = 0;
    for (let r = 0; r < raw.rows; r += 3) {
      for (let c = 0; c < raw.columns; c += 3) {
        const x = raw.x0 + c * raw.step;
        const z = raw.z0 + r * raw.step;
        worst = Math.max(worst, Math.abs(heightAt(plain, x, z) - heightAt(shaped, x, z)));
      }
    }
    expect(worst).toBeLessThanOrEqual(2 * BLOCK_TOLERANCE + 1e-9);
    // Lückenlos: auf jeder Kante eines Blocks dieselbe Höhe von beiden Seiten
    const blocks = ground.blocks;
    expect(blocks).toBeDefined();
    for (let k = 0; k < (blocks?.size.length ?? 0); k += 7) {
      const x = raw.x0 + (blocks?.column[k] ?? 0) * raw.step;
      const z = raw.z0 + (blocks?.row[k] ?? 0) * raw.step;
      const size = (blocks?.size[k] ?? 1) * raw.step;
      for (const t of [0.25, 0.5, 0.75]) {
        expect(heightAt(ground, x - 1e-6, z + t * size)).toBeCloseTo(heightAt(ground, x + 1e-6, z + t * size), 4);
        expect(heightAt(ground, x + t * size, z - 1e-6)).toBeCloseTo(heightAt(ground, x + t * size, z + 1e-6), 4);
      }
    }
  });

  it('runs the tracks at most one per cent steep and the trains on them', () => {
    const tracks = trackHeight(ground);
    const profile = (ground as Ground).track;
    expect(profile).not.toBeNull();
    const levels = profile?.levels ?? [];
    const points = profile?.points ?? [];
    for (let k = 1; k < levels.length; k++) {
      const length = Math.hypot((points[k]?.[0] ?? 0) - (points[k - 1]?.[0] ?? 0), (points[k]?.[1] ?? 0) - (points[k - 1]?.[1] ?? 0));
      expect(Math.abs((levels[k] as number) - (levels[k - 1] as number))).toBeLessThanOrEqual(TRACK.grade * length + 1e-9);
    }
    let checked = 0;
    for (const route of [routes.east, routes.west]) {
      for (let middle = CAR; middle < route.length - CAR; middle += 6) {
        const car = carPlacement(route, middle, tracks);
        // Unterkante an beiden Enden und in der Mitte: nie unter dem Boden, höchstens 0,5 m über der vorgesehenen Höhe
        for (const along of [-CAR / 2, 0, CAR / 2]) {
          const angle = -car.yaw;
          const x = car.x + Math.cos(angle) * along;
          const z = car.z + Math.sin(angle) * along;
          // Über Unterführungen fährt der Zug auf der Brücke über dem Einschnitt (eigener Test unten)
          if (!inTown(x, z) || ground.underpasses.some((u) => Math.hypot(u.x - x, u.z - z) < u.span + 8)) {
            continue;
          }
          // Unterkante des Wagens (CAR_LIFT über der Gleishöhe vorgesehen)
          const bottom = car.y + Math.tan(car.pitch) * along;
          expect(bottom).toBeGreaterThanOrEqual(height(x, z));
          expect(bottom - (height(x, z) + CAR_LIFT)).toBeLessThanOrEqual(0.5);
          checked += 1;
        }
        // Schild über dem zweiten Wagen
        if (inTown(car.x, car.z) && !ground.underpasses.some((u) => Math.hypot(u.x - car.x, u.z - car.z) < u.span + 8)) {
          expect(Math.abs(car.y - CAR_LIFT + LABEL_LIFT - (height(car.x, car.z) + LABEL_LIFT))).toBeLessThanOrEqual(0.5);
        }
      }
      // Schild „fällt aus“ am Bahnsteig
      const stop = route.pointAt(route.nearest(STATION.x, STATION.z));
      expect(Math.abs(tracks(stop.x, stop.z) + SIGN_LIFT - (height(stop.x, stop.z) + SIGN_LIFT))).toBeLessThanOrEqual(0.5);
    }
    expect(checked).toBeGreaterThan(1000);
    // Jenseits des Rasters fahren die Züge auf der Gleishöhe weiter
    const end = profile?.points.at(-1) ?? [0, 0];
    expect(tracks(end[0] + 300, end[1])).toBeCloseTo(levels.at(-1) ?? 0, 6);
  });

  it('stands every charging site, its car and its signs on the ground', () => {
    const live = JSON.parse(readFileSync(join(__dirname, '..', '..', 'e2e', 'fixtures', 'live.json'), 'utf8')) as { charging: { sites: Parameters<typeof chargingMarkers>[0] } };
    const markers = chargingMarkers(live.charging.sites, false, height);
    expect(markers.length).toBeGreaterThan(3);
    for (const marker of markers) {
      expect(marker.y).toBeCloseTo(height(marker.x, marker.z), 6);
      // Das Auto steht 3,2 m daneben auf derselben Höhe: dort liegt der Boden höchstens 0,5 m tiefer und nie höher
      const under = height(marker.x, marker.z + 3.2);
      expect(Math.abs(marker.y - under)).toBeLessThanOrEqual(0.5);
      for (const lift of [CHARGING_LABEL, DOT_LIFT]) {
        expect(marker.y + lift - height(marker.x, marker.z)).toBeCloseTo(lift, 9);
      }
    }
  });

  it('puts every sign and my house its own height above the ground', () => {
    const places = placeLandmarks(JSON.parse(readFileSync(join(CITY, 'places-osm.json'), 'utf8')) as PlacesFile);
    const home = { name: 'Mein Haus', x: -1069.6, y: HOME_HEIGHT, z: 1105.5, view: houseView(-1069.6, 1105.5), reach: 9000 };
    for (const landmark of [...LANDMARKS, ...places, home]) {
      const at = signPosition(landmark, height);
      const above = at.y - height(at.x, at.z);
      expect(above).toBeGreaterThan(0);
      expect(Math.abs(above - landmark.y)).toBeLessThanOrEqual(0.5);
    }
    expect(places.length).toBeGreaterThan(20);
  });

  it('lays the route band on the ground, also across the step between Singold and station', () => {
    // Selbst gewählter Weg: Herbststraße 22, westlich der Singold, über die Stufe bis zum Bahnhof
    const points = [
      { x: -860, z: 105, tunnel: false },
      { x: -540, z: 20, tunnel: false },
      { x: -330, z: -10, tunnel: false },
      { x: 0, z: -40, tunnel: false },
      { x: 440, z: -48, tunnel: false },
    ];
    const rise = height(-200, 100) - height(-800, 100);
    expect(rise).toBeGreaterThan(8);
    const { solid } = routeBand(points, height);
    let checked = 0;
    for (let k = 0; k < solid.length; k += 9) {
      const corners = [0, 3, 6].map((o) => [solid[k + o], solid[k + o + 1], solid[k + o + 2]] as number[]);
      // Ecken und Kantenmitten: nie unter dem Boden, höchstens 0,5 m über BAND_LIFT
      for (const [p, q] of [[0, 1], [1, 2], [2, 0], [0, 0]] as const) {
        const a = corners[p] as number[];
        const b = corners[q] as number[];
        const x = ((a[0] as number) + (b[0] as number)) / 2;
        const y = ((a[1] as number) + (b[1] as number)) / 2;
        const z = ((a[2] as number) + (b[2] as number)) / 2;
        expect(y).toBeGreaterThan(height(x, z));
        expect(Math.abs(y - height(x, z) - BAND_LIFT)).toBeLessThanOrEqual(0.5);
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(1000);
  });

  it('lets no stream run uphill', () => {
    expect(ground.water.length).toBeGreaterThan(10);
    for (const course of ground.water) {
      for (let k = 1; k < course.levels.length; k++) {
        expect(course.levels[k]).toBeLessThanOrEqual(course.levels[k - 1] as number);
      }
    }
  });

  it('puts the fixed views on the ground, where the camera never dips below', () => {
    for (const view of [startView(1.6), startView(0.5), ...Object.values(PLACES), houseView(-860, 105)]) {
      expect(Math.abs(height(view.x, view.z))).toBeLessThan(15);
    }
  });
});
