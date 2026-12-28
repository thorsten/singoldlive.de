import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BOTH, encodeTestRoads } from '../test/roads';
import { FormatError } from './decode';
import { WAYS } from './geometry/ground';
import {
  canDrive,
  carCount,
  carPlace,
  chooseNext,
  decodeRoads,
  edgeSpeed,
  carBody,
  BRAKE,
  GAP,
  LANE,
  LANE_STREET,
  laneOffset,
  STOP,
  WALKER,
  DENSITY,
  LEAVE,
  STUCK,
  LIVING_WEIGHT,
  loadRoads,
  roadSurface,
  vehicleKind,
  VEHICLES,
  MAX_RADIUS,
  MIN_RADIUS,
  ROAD,
  roadWeight,
  seeded,
  TRAFFIC,
  trafficClock,
  TrafficModel,
  trafficShare,
  viewRadius,
  type Car,
  type TrafficClock,
} from './traffic';

const MONDAY = (minute: number): TrafficClock => ({ minute, weekday: 0 });
const SATURDAY = (minute: number): TrafficClock => ({ minute, weekday: 5 });

// Selbst gebautes Beispiel: Kreuzung 1 mit Straße nach Westen (0), Osten (2, geradeaus), Süden (3, Spielstraße) und
// Norden (4, Einbahn nur nach Norden, also von 1 weg); 2–5 ist eine Sackgasse mit Knick, 30 km/h, vor der Schule
// werktags 7–17 Uhr nur 20
const cross = decodeRoads(
  encodeTestRoads(
    [
      [-100, 0],
      [0, 0],
      [100, 0],
      [0, 100],
      [0, -100],
      [200, 50],
    ],
    [
      { a: 0, b: 1 },
      { a: 1, b: 2, kind: 1 },
      { a: 1, b: 3, flags: BOTH | ROAD.living, forward: 7 },
      // Kante läuft im Speicher von 1 nach 4 (Norden): nur vorwärts erlaubt
      { a: 1, b: 4, flags: ROAD.forward },
      { a: 2, b: 5, forward: 30, condition: [20, 0b0011111, 420, 1020], via: [[200, 0]] },
    ],
  ),
);

function car(edge: number, forward: boolean, s: number, v = 0): Car {
  return { edge, forward, s, v, factor: 1, next: edge, nextForward: forward, paint: 0, kind: 0 };
}

describe('decodeRoads', () => {
  it('reads nodes, edges, speeds and the polyline in metres', () => {
    expect([...cross.nodeX]).toEqual([-100, 0, 100, 0, 0, 200]);
    expect(cross.edgeA.length).toBe(5);
    expect(cross.edgeLength[4]).toBeCloseTo(150);
    expect([...cross.along.slice(cross.pointStart[4], cross.pointStart[5])]).toEqual([0, 100, 150]);
    expect(cross.speedForward[2]).toBe(7);
    expect(cross.condSpeed[4]).toBe(20);
    expect(cross.condEnd[4]).toBe(1020);
    // Knoten 1 hängt an vier Kanten
    expect((cross.adjStart[2] ?? 0) - (cross.adjStart[1] ?? 0)).toBe(4);
    expect(cross.midX[4]).toBe(150);
  });

  it('rejects broken files', () => {
    const good = new Uint8Array(encodeTestRoads([[0, 0]], [{ a: 0, b: 3 }]));
    expect(() => decodeRoads(good.buffer)).toThrow(FormatError);
    const short = encodeTestRoads([[0, 0], [10, 0]], [{ a: 0, b: 1 }]).slice(0, 24);
    expect(() => decodeRoads(short)).toThrow(FormatError);
  });

  it('loads the file and reports HTTP errors', async () => {
    const file = encodeTestRoads([[0, 0], [10, 0]], [{ a: 0, b: 1 }]);
    const fetcher = (url: string) => Promise.resolve(url === '/city/osm/roads.bin' ? new Response(file) : new Response('', { status: 404 }));
    await expect(loadRoads('osm/roads.bin', '/city', fetcher as typeof fetch)).resolves.toMatchObject({ edgeA: new Uint32Array([0]) });
    await expect(loadRoads('osm/missing.bin', '/city', fetcher as typeof fetch)).rejects.toThrow('HTTP 404');
  });
});

describe('time of day', () => {
  it('reads the clock in Schwabmünchen whatever the zone of the device', () => {
    // Montag, 21.12.2026, 07:15 Winterzeit
    expect(trafficClock(new Date('2026-12-21T06:15:00Z'))).toEqual({ minute: 435, weekday: 0 });
    // Sonntag im Sommer: UTC+2
    expect(trafficClock(new Date('2026-07-05T15:00:00Z'))).toEqual({ minute: 1020, weekday: 6 });
  });

  it('peaks in the morning and in the evening on workdays', () => {
    expect(trafficShare(MONDAY(435))).toBe(1);
    expect(trafficShare(MONDAY(1035))).toBe(1);
    expect(trafficShare(MONDAY(180))).toBeCloseTo(0.06);
    expect(trafficShare(MONDAY(660))).toBeLessThan(0.7);
    expect(trafficShare(MONDAY(1440))).toBeCloseTo(0.06);
    expect(trafficShare(MONDAY(-5))).toBeCloseTo(0.06);
    // Zwischen zwei Stützstellen linear
    expect(trafficShare(MONDAY(330))).toBeCloseTo((0.06 + 0.35) / 2);
  });

  it('has no rush hour at the weekend', () => {
    expect(trafficShare(SATURDAY(435))).toBeLessThan(0.2);
    expect(trafficShare(SATURDAY(780))).toBeCloseTo(0.55);
    expect(Math.max(...Array.from({ length: 1441 }, (_, m) => trafficShare(SATURDAY(m))))).toBeLessThan(0.6);
  });

  it('counts cars by road length near the view point, at most as many as the quality level allows', () => {
    expect(carCount(MONDAY(435), 'low', 2)).toBe(DENSITY * 2);
    expect(carCount(MONDAY(180), 'medium', 10)).toBe(Math.round(DENSITY * 10 * 0.06));
    expect(carCount(MONDAY(435), 'high', 1000)).toBe(TRAFFIC.high.cars);
    expect(carCount(MONDAY(435), 'low', 1000)).toBe(TRAFFIC.low.cars);
  });

  it('spreads them in a circle that follows the camera', () => {
    expect(viewRadius(100)).toBe(MIN_RADIUS);
    expect(viewRadius(500)).toBe(500);
    expect(viewRadius(5000)).toBe(MAX_RADIUS);
  });
});

describe('speed limits', () => {
  it('uses the limit of the direction and the time window of maxspeed:conditional', () => {
    expect(edgeSpeed(cross, 0, true, MONDAY(600))).toBe(50);
    expect(edgeSpeed(cross, 2, false, MONDAY(600))).toBe(7);
    expect(edgeSpeed(cross, 4, true, MONDAY(600))).toBe(20);
    expect(edgeSpeed(cross, 4, true, MONDAY(1020))).toBe(30);
    expect(edgeSpeed(cross, 4, true, SATURDAY(600))).toBe(30);
  });

  it('holds a window over midnight', () => {
    const night = decodeRoads(encodeTestRoads([[0, 0], [10, 0]], [{ a: 0, b: 1, condition: [30, 0b1111111, 1320, 360] }]));
    expect(edgeSpeed(night, 0, true, MONDAY(1400))).toBe(30);
    expect(edgeSpeed(night, 0, true, MONDAY(100))).toBe(30);
    expect(edgeSpeed(night, 0, true, MONDAY(720))).toBe(50);
  });

  it('knows one-way streets and how much cars like a road', () => {
    expect(canDrive(cross, 3, true)).toBe(true);
    expect(canDrive(cross, 3, false)).toBe(false);
    expect(roadWeight(cross, 1)).toBeGreaterThan(roadWeight(cross, 0));
    expect(roadWeight(cross, 2)).toBe(LIVING_WEIGHT);
    const kinds = decodeRoads(encodeTestRoads([[0, 0], [10, 0]], [{ a: 0, b: 1, kind: 2 }]));
    expect(roadWeight(kinds, 0)).toBe(1.5);
  });
});

describe('chooseNext', () => {
  it('never enters a one-way street against its direction and mostly goes straight on', () => {
    const random = seeded(7);
    const counts = new Map<string, number>();
    // Von Norden (Knoten 4) kommend ginge es nur gegen die Einbahn zurück: Diese Kante ist für die Wahl tabu
    for (let k = 0; k < 2000; k++) {
      const next = chooseNext(cross, 0, true, random);
      const key = `${next.edge}${next.forward ? '+' : '-'}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    expect(counts.get('3-')).toBeUndefined();
    expect(counts.get('0-')).toBeUndefined();
    // Geradeaus (nach Osten, Hauptstraße) weit vor der Einbahn nach Norden und der Spielstraße nach Süden
    expect(counts.get('1+') ?? 0).toBeGreaterThan(1700);
    expect(counts.get('3+') ?? 0).toBeGreaterThan(0);
    expect(counts.get('2+') ?? 0).toBeLessThan(counts.get('3+') ?? 0);
  });

  it('turns round at a dead end', () => {
    expect(chooseNext(cross, 4, true, seeded(1))).toEqual({ edge: 4, forward: false });
    // Aus der Einbahn nach Norden kommt man nur am Ende wieder heraus: wenden, obwohl die Gegenrichtung verboten ist
    expect(chooseNext(cross, 3, true, seeded(1))).toEqual({ edge: 3, forward: false });
  });

  it('falls back to the last option when the random number runs over', () => {
    expect(chooseNext(cross, 0, true, () => 1)).toEqual({ edge: 3, forward: true });
  });
});

describe('vehicles', () => {
  it('mixes cars, SUVs and vans by their shares', () => {
    expect(VEHICLES.reduce((sum, v) => sum + v.share, 0)).toBeCloseTo(1);
    expect(vehicleKind(0)).toBe(0);
    expect(vehicleKind(0.7)).toBe(1);
    expect(vehicleKind(0.95)).toBe(2);
    expect(vehicleKind(1.5)).toBe(0);
    const van = VEHICLES[2];
    expect(van?.name).toBe('Transporter');
    expect((van?.body[1] ?? 0) - (VEHICLES[0]?.body[1] ?? 0)).toBeGreaterThan(1);
  });

  it('puts the wheels on the drawn road, higher on main roads', () => {
    expect(roadSurface(1)).toBe(WAYS[1]?.y);
    expect(roadSurface(3)).toBe(WAYS[3]?.y);
    expect(roadSurface(1)).toBeGreaterThan(roadSurface(3));
    expect(roadSurface(99)).toBe(WAYS[3]?.y);
    expect(carPlace(cross, car(1, true, 10), () => 0).y).toBe(WAYS[1]?.y);
  });
});

describe('carPlace', () => {
  const flat = () => 2;

  it('keeps right of the centre line and faces the way it drives', () => {
    // Von West nach Ost: rechts ist Süden (+z)
    const east = carPlace(cross, car(0, true, 50), flat);
    // Boden 2 m, dazu die Fahrbahn einer Ortsstraße (geometry/ground.ts)
    expect(east).toMatchObject({ x: -50, y: 2 + (WAYS[3]?.y ?? 0) });
    expect(east.z).toBeCloseTo(LANE_STREET);
    expect(east.yaw).toBeCloseTo(0);
    // Zurück nach Westen: rechts ist Norden
    const west = carPlace(cross, car(0, false, 30), flat);
    expect(west.x).toBeCloseTo(-30);
    expect(west.z).toBeCloseTo(-LANE_STREET);
    expect(Math.abs(west.yaw)).toBeCloseTo(Math.PI);
    // Nach Norden (−z): rechts ist Osten, Auto (längs x) um +90° gedreht
    const north = carPlace(cross, car(3, true, 40), flat);
    expect(north.x).toBeCloseTo(LANE_STREET);
    expect(north.z).toBeCloseTo(-40);
    expect(north.yaw).toBeCloseTo(Math.PI / 2);
  });

  it('drives nearer the middle on a local street than on a main road', () => {
    expect(laneOffset(cross, 0)).toBe(LANE_STREET);
    expect(laneOffset(cross, 1)).toBe(LANE);
    expect(LANE_STREET).toBeLessThan(LANE);
    expect(carPlace(cross, car(1, true, 50), flat).z).toBeCloseTo(LANE);
    // Zwei Kastenwagen kommen auf 6 m noch aneinander vorbei
    const widest = Math.max(...VEHICLES.map((v) => v.width));
    expect(LANE_STREET - widest / 2).toBeGreaterThan(0.2);
  });

  it('tells people where a car is, how big and how fast', () => {
    const body = carBody(cross, car(0, false, 30, 8));
    expect(body.x).toBeCloseTo(-30);
    expect(body.z).toBeCloseTo(-LANE_STREET);
    expect(body.ux).toBeCloseTo(-1);
    expect(body.uz).toBeCloseTo(0);
    expect(body).toMatchObject({ length: VEHICLES[0]?.length, width: VEHICLES[0]?.width, v: 8 });
    expect(carBody(cross, { ...car(0, true, 0), kind: 99 })).toMatchObject({ length: 4.4, width: 1.8 });
  });

  it('follows the bend of the polyline and drives in the middle of living streets', () => {
    const bend = carPlace(cross, car(4, true, 125), flat);
    expect(bend.x).toBeLessThan(200);
    expect(bend.z).toBeCloseTo(25);
    const living = carPlace(cross, car(2, true, 10), flat);
    expect(Math.abs(living.x)).toBeLessThan(LANE_STREET);
  });
});

describe('TrafficModel', () => {
  // Selbst gebautes Beispiel: Raster aus 6 × 6 Knoten im Abstand von 100 m, alle Straßen 50 km/h, eine Reihe Tempo 30
  const grid = (() => {
    const nodes: [number, number][] = [];
    for (let j = 0; j < 6; j++) {
      for (let i = 0; i < 6; i++) {
        nodes.push([i * 100 - 250, j * 100 - 250]);
      }
    }
    const roads = [];
    for (let j = 0; j < 6; j++) {
      for (let i = 0; i < 6; i++) {
        const n = j * 6 + i;
        if (i < 5) {
          roads.push({ a: n, b: n + 1, forward: j === 2 ? 30 : 50 });
        }
        if (j < 5) {
          roads.push({ a: n, b: n + 6, flags: i === 4 ? ROAD.forward : BOTH });
        }
      }
    }
    roads.sort((p, q) => p.a - q.a || p.b - q.b);
    return decodeRoads(encodeTestRoads(nodes, roads));
  })();

  it('fills up near the view point and drops the farthest cars first', () => {
    const model = new TrafficModel(grid, seeded(3));
    model.fill(40, 0, 0, MONDAY(435), false);
    expect(model.cars.length).toBe(40);
    for (const c of model.cars) {
      expect(Math.hypot(grid.midX[c.edge] ?? 0, grid.midZ[c.edge] ?? 0)).toBeLessThanOrEqual(MAX_RADIUS);
      expect(canDrive(grid, c.edge, c.forward)).toBe(true);
    }
    const kept = model.cars.map((c) => Math.hypot(grid.midX[c.edge] ?? 0, grid.midZ[c.edge] ?? 0)).sort((a, b) => a - b).slice(0, 10);
    model.fill(10, 0, 0, MONDAY(435));
    expect(model.cars.map((c) => Math.hypot(grid.midX[c.edge] ?? 0, grid.midZ[c.edge] ?? 0)).sort((a, b) => a - b)).toEqual(kept);
  });

  it('moves cars that drove off to the new view point', () => {
    const model = new TrafficModel(grid, seeded(4));
    model.fill(20, 0, 0, MONDAY(600));
    // Neuer Blickpunkt östlich des Rasters: Wer jetzt weiter als LEAVE × Umkreis weg ist, taucht im Umkreis neu auf
    model.fill(20, 450, 0, MONDAY(600), true, 400);
    expect(model.cars.length).toBe(20);
    for (const c of model.cars) {
      expect(Math.hypot((grid.midX[c.edge] ?? 0) - 450, grid.midZ[c.edge] ?? 0)).toBeLessThanOrEqual(LEAVE * 400);
    }
  });

  it('measures the weighted road length near the view point', () => {
    const model = new TrafficModel(grid);
    // 60 Kanten zu je 100 m, alle Ortsstraßen
    expect(model.weightedKm(0, 0, 10_000)).toBeCloseTo(6);
    expect(model.weightedKm(0, 0, 60)).toBeCloseTo(0.4);
    expect(new TrafficModel(cross).weightedKm(0, 0, 10_000)).toBeCloseTo(0.1 + 0.1 * 2.25 + 0.1 * LIVING_WEIGHT + 0.1 + 0.15);
  });

  it('stops filling when there is no road near the view point', () => {
    const model = new TrafficModel(grid, seeded(5));
    model.fill(5, 10_000, 10_000, MONDAY(600));
    expect(model.cars.length).toBe(0);
  });

  // 3000 Schritte mit rund einer halben Million Prüfungen: mit Abdeckung im Container länger als die üblichen 5 s
  it('drives within the limit, keeps its distance and never against a one-way street', () => {
    const model = new TrafficModel(grid, seeded(6));
    const clock = MONDAY(435);
    model.fill(60, 0, 0, clock, false);
    for (let k = 0; k < 3000; k++) {
      model.step(1 / 30, clock);
      for (const c of model.cars) {
        expect(Number.isFinite(c.s) && Number.isFinite(c.v)).toBe(true);
        expect(c.v).toBeLessThanOrEqual((edgeSpeed(grid, c.edge, c.forward, clock) / 3.6) * c.factor + 0.01);
        const uTurn = c.next === c.edge && c.nextForward !== c.forward;
        expect(canDrive(grid, c.edge, c.forward) || uTurn || canDrive(grid, c.edge, !c.forward)).toBe(true);
      }
      const lanes = new Map<string, number[]>();
      for (const c of model.cars) {
        const key = `${c.edge}${c.forward}`;
        lanes.set(key, [...(lanes.get(key) ?? []), c.s]);
      }
      for (const list of lanes.values()) {
        list.sort((a, b) => a - b);
        for (let i = 1; i < list.length; i++) {
          expect((list[i] ?? 0) - (list[i - 1] ?? 0)).toBeGreaterThanOrEqual(GAP - 0.5);
        }
      }
    }
  }, 30_000);

  it('brakes before a slower road and before turning at a dead end', () => {
    // 0–1 mit 50 km/h, dann 1–2 Spielstraße, 2 ist ein Ende
    const lane = decodeRoads(
      encodeTestRoads(
        [
          [0, 0],
          [200, 0],
          [260, 0],
        ],
        [
          { a: 0, b: 1 },
          { a: 1, b: 2, flags: BOTH | ROAD.living, forward: 7 },
        ],
      ),
    );
    const model = new TrafficModel(lane, () => 0.5);
    const c: Car = { edge: 0, forward: true, s: 0, v: 50 / 3.6, factor: 1, next: 1, nextForward: true, paint: 0, kind: 0 };
    model.cars.push(c);
    let atJunction = Infinity;
    for (let k = 0; k < 30 * 40 && c.edge === 0; k++) {
      model.step(1 / 30, MONDAY(600));
      atJunction = c.v;
    }
    expect(c.edge).toBe(1);
    expect(atJunction).toBeLessThan(7 / 3.6 + 0.6);
    // Am Ende der Spielstraße wenden und zurück
    for (let k = 0; k < 30 * 60 && c.forward; k++) {
      model.step(1 / 30, MONDAY(600));
    }
    expect(c.edge).toBe(1);
    expect(c.forward).toBe(false);
  });
});

describe('people in the way', () => {
  // Selbst gebautes Beispiel: 300 m Ortsstraße nach Osten, dann rechtwinklig 100 m nach Süden
  const corner = decodeRoads(
    encodeTestRoads(
      [
        [0, 0],
        [300, 0],
        [300, 100],
      ],
      [
        { a: 0, b: 1 },
        { a: 1, b: 2 },
      ],
    ),
  );
  const clock = MONDAY(600);
  const half = (VEHICLES[0]?.length ?? 0) / 2;
  const driver = (s: number): Car => ({ edge: 0, forward: true, s, v: 50 / 3.6, factor: 1, next: 1, nextForward: true, paint: 0, kind: 0 });

  it('stops short of a person on its lane and drives on when the way is free', () => {
    const model = new TrafficModel(corner, () => 0.5);
    const c = driver(0);
    model.cars.push(c);
    const walkers = [{ x: 100, z: LANE_STREET }];
    for (let k = 0; k < 30 * 20; k++) {
      model.step(1 / 30, clock, walkers);
      expect(c.s + half).toBeLessThanOrEqual(100 - STOP + 1);
    }
    expect(c.v).toBe(0);
    expect(c.s + half).toBeGreaterThan(100 - STOP - 2);
    for (let k = 0; k < 30 * 10; k++) {
      model.step(1 / 30, clock, []);
    }
    expect(c.s).toBeGreaterThan(110);
  });

  it('brakes gently when it sees the person in time', () => {
    const model = new TrafficModel(corner, () => 0.5);
    const c = driver(0);
    model.cars.push(c);
    let hardest = 0;
    for (let k = 0; k < 30 * 20; k++) {
      const before = c.v;
      model.step(1 / 30, clock, [{ x: 150, z: LANE_STREET }]);
      hardest = Math.max(hardest, (before - c.v) * 30);
    }
    expect(c.v).toBe(0);
    // Nie die Vollbremsung (2 × BRAKE), die ein zu spät gesehener Mensch auslöste
    expect(hardest).toBeLessThan(2 * BRAKE - 0.5);
  });

  it('passes a person at the edge of the street without braking', () => {
    const model = new TrafficModel(corner, () => 0.5);
    const c = { ...driver(50), kind: 2 };
    model.cars.push(c);
    // Rand der Ortsstraße wie in people.ts: Fahrbahnrand weniger die halbe Figur
    const edge = (WAYS[3]?.width ?? 0) / 2 - WALKER;
    for (let k = 0; k < 30 * 6; k++) {
      model.step(1 / 30, clock, [{ x: 100, z: edge }, { x: 100, z: -LANE_STREET }]);
      expect(c.v).toBeCloseTo(50 / 3.6);
    }
    expect(c.s).toBeGreaterThan(120);
  });

  it('sees a person round the corner on the next road', () => {
    const model = new TrafficModel(corner, () => 0.5);
    const c = driver(270);
    c.v = 5;
    model.cars.push(c);
    // Nach Süden ist rechts Westen: Spur bei x = 300 − LANE_STREET
    const walkers = [{ x: 300 - LANE_STREET, z: 8 }];
    for (let k = 0; k < 30 * 20; k++) {
      model.step(1 / 30, clock, walkers);
    }
    expect(c.v).toBe(0);
    expect(c.edge === 0 ? 300 - c.s + 8 : 8 - c.s).toBeGreaterThan(half);
  });

  it('ignores a person behind it and people far away', () => {
    const model = new TrafficModel(corner, () => 0.5);
    const c = driver(100);
    model.cars.push(c);
    model.step(1 / 30, clock, [{ x: 99, z: LANE_STREET }, { x: 100, z: 90 }]);
    expect(c.v).toBeCloseTo(50 / 3.6);
  });
});

describe('roundabout', () => {
  // Selbst gebautes Beispiel: Kreisverkehr aus acht kurzen Einbahn-Kanten (Umfang rund 60 m), vier Zufahrten
  const ring = (() => {
    const nodes: [number, number][] = [];
    for (let k = 0; k < 8; k++) {
      nodes.push([Math.cos((k * Math.PI) / 4) * 10, Math.sin((k * Math.PI) / 4) * 10]);
    }
    for (let k = 0; k < 8; k += 2) {
      nodes.push([Math.cos((k * Math.PI) / 4) * 150, Math.sin((k * Math.PI) / 4) * 150]);
    }
    const roads = [];
    for (let k = 0; k < 8; k++) {
      const a = k;
      const b = (k + 1) % 8;
      roads.push(a < b ? { a, b, flags: ROAD.forward } : { a: b, b: a, flags: ROAD.backward });
    }
    for (let k = 0; k < 4; k++) {
      roads.push({ a: k * 2, b: 8 + k });
    }
    roads.sort((p, q) => p.a - q.a || p.b - q.b);
    return decodeRoads(encodeTestRoads(nodes, roads));
  })();

  it('never locks up, even when it is full', () => {
    const model = new TrafficModel(ring, seeded(9));
    const clock = MONDAY(1035);
    model.fill(40, 0, 0, clock, false, 300);
    const travelled = new Map<Car, number>();
    for (let k = 0; k < 30 * 120; k++) {
      const before = model.cars.map((c) => c.s);
      model.step(1 / 30, clock);
      // Gezählt wird die letzte halbe Minute: Verklemmt sich der Ring, steht dann alles
      if (k >= 30 * 90) {
        model.cars.forEach((c, i) => travelled.set(c, (travelled.get(c) ?? 0) + Math.abs(c.s - (before[i] ?? 0))));
      }
    }
    // Jedes Auto kommt vom Fleck (oder taucht nach einem Stau neu auf), keines steht länger als STUCK
    for (const c of model.cars) {
      expect(travelled.get(c) ?? 0).toBeGreaterThan(5);
      expect(c.wait ?? 0).toBeLessThanOrEqual(STUCK * 2);
    }
  });
});

describe('the real network (public/city/osm/roads.bin)', () => {
  const CITY = join(__dirname, '../../../public/city');
  const file = readFileSync(join(CITY, 'osm/roads.bin'));
  const graph = decodeRoads(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
  const manifest = JSON.parse(readFileSync(join(CITY, 'manifest.json'), 'utf8')) as { stats: Record<string, number>; roads: string };

  it('agrees with the Python reference', () => {
    expect(manifest.roads).toBe('osm/roads.bin');
    expect(graph.edgeA.length).toBe(manifest.stats['roads_edges']);
    const total = graph.edgeLength.reduce((sum, l) => sum + l, 0);
    expect(Math.abs(total - (manifest.stats['roads_m'] ?? 0))).toBeLessThan(manifest.stats['roads_m'] ?? 0 * 0.01 + 50);
    let living = 0;
    let slow = 0;
    graph.edgeFlags.forEach((flags, e) => {
      if ((flags & ROAD.living) !== 0) {
        living += graph.edgeLength[e] ?? 0;
      } else if (Math.max(graph.speedForward[e] ?? 0, graph.speedBackward[e] ?? 0) <= 30) {
        slow += graph.edgeLength[e] ?? 0;
      }
    });
    expect(living).toBeCloseTo(manifest.stats['roads_living_m'] ?? 0, -2);
    expect(slow).toBeCloseTo(manifest.stats['roads_30_m'] ?? 0, -2);
  });

  it('runs a rush hour round the station without a car leaving the roads', () => {
    const model = new TrafficModel(graph, seeded(11));
    const clock = MONDAY(1035);
    const radius = viewRadius(300);
    const count = carCount(clock, 'high', model.weightedKm(400, -50, radius));
    expect(count).toBeGreaterThan(20);
    model.fill(count, 400, -50, clock, false, radius);
    expect(model.cars.length).toBeGreaterThan(count * 0.9);
    for (let k = 0; k < 30 * 60; k++) {
      model.step(1 / 30, clock);
    }
    for (const c of model.cars) {
      const place = carPlace(graph, c, () => 0);
      expect(Number.isFinite(place.x) && Number.isFinite(place.z)).toBe(true);
      expect(c.v).toBeLessThanOrEqual((edgeSpeed(graph, c.edge, c.forward, clock) / 3.6) * c.factor + 0.01);
    }
  });
});
