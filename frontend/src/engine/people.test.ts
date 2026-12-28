import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { encodeTestPaths, OPEN } from '../test/paths';
import { WAYS } from './geometry/ground';
import {
  canWalk,
  chooseWalk,
  CLOTHES,
  PEOPLE,
  PEOPLE_DENSITY,
  PEOPLE_DISTANCE,
  PEOPLE_MIN_RADIUS,
  peopleCount,
  PeopleModel,
  peopleRadius,
  peopleShare,
  personPlace,
  SKINS,
  WALK,
  walkNet,
  walkOffset,
  walkSurface,
  walkWeight,
  type Person,
} from './people';
import { decodePaths, FLAG, KIND } from './route/graph';
import { LEAVE, seeded, type TrafficClock } from './traffic';

const MONDAY = (minute: number): TrafficClock => ({ minute, weekday: 0 });
const SATURDAY = (minute: number): TrafficClock => ({ minute, weekday: 5 });

// Selbst gebautes Beispiel: Kreuzung 1 mit Ortsstraße nach Westen (0) und Osten (2, geradeaus), Fußgängerzone nach
// Süden (3), privater Zufahrt nach Norden (4) und Unterführung nach Nordosten (5); 2–6 ist ein Fußweg mit Knick und
// Treppe am Ende (6–7)
const town = decodePaths(
  encodeTestPaths(
    [
      [-100, 0],
      [0, 0],
      [100, 0],
      [0, 100],
      [0, -100],
      [80, -80],
      [200, 50],
      [200, 80],
    ],
    [
      { a: 0, b: 1 },
      { a: 1, b: 2 },
      { a: 1, b: 3, kind: KIND.pedestrian },
      { a: 1, b: 4, kind: KIND.service, flags: OPEN | FLAG.footPrivate },
      { a: 1, b: 5, kind: KIND.footway, flags: OPEN | FLAG.tunnel },
      { a: 2, b: 6, kind: KIND.footway, via: [[200, 0]] },
      { a: 6, b: 7, kind: KIND.steps, flags: OPEN | FLAG.steps },
    ],
  ),
);
const edge = (a: number, b: number): number => {
  for (let e = 0; e < town.edgeA.length; e++) {
    if (town.edgeA[e] === a && town.edgeB[e] === b) {
      return e;
    }
  }
  throw new Error(`no edge ${a}-${b}`);
};
const person = (over: Partial<Person>): Person => ({ edge: 0, forward: true, s: 0, factor: 1, side: 1, lateral: 0, next: 0, nextForward: true, clothes: 0, skin: 0, size: 1, ...over });

describe('how many people', () => {
  it('follows a fixed curve over the day, different at the weekend', () => {
    expect(peopleShare(MONDAY(0))).toBeCloseTo(0.03);
    expect(peopleShare(MONDAY(990))).toBe(1);
    expect(peopleShare(MONDAY(345))).toBeCloseTo(0.165);
    expect(peopleShare(SATURDAY(450))).toBeLessThan(peopleShare(MONDAY(450)));
    expect(peopleShare(SATURDAY(840))).toBeCloseTo(0.9);
    expect(peopleShare(MONDAY(5000))).toBeCloseTo(0.03);
    for (let minute = 0; minute <= 1440; minute += 15) {
      for (const clock of [MONDAY(minute), SATURDAY(minute)]) {
        expect(peopleShare(clock)).toBeGreaterThan(0);
        expect(peopleShare(clock)).toBeLessThanOrEqual(1);
      }
    }
  });

  it('scales with the paths in view and stops at the limit of the quality level', () => {
    expect(peopleCount(MONDAY(990), 'high', 2)).toBe(PEOPLE_DENSITY * 2);
    expect(peopleCount(MONDAY(990), 'high', 1000)).toBe(PEOPLE.high.people);
    expect(peopleCount(MONDAY(990), 'low', 1000)).toBe(PEOPLE.low.people);
    expect(peopleCount(MONDAY(0), 'high', 2)).toBe(1);
    expect(peopleCount(MONDAY(990), 'high', 0)).toBe(0);
  });

  it('keeps the radius between its limits', () => {
    expect(peopleRadius(20)).toBe(PEOPLE_MIN_RADIUS);
    expect(peopleRadius(300)).toBe(300);
    expect(peopleRadius(5000)).toBe(PEOPLE_DISTANCE);
  });
});

describe('where people walk', () => {
  it('never on private ways and not through underpasses', () => {
    expect(canWalk(town, edge(0, 1))).toBe(true);
    expect(canWalk(town, edge(1, 4))).toBe(false);
    expect(canWalk(town, edge(1, 5))).toBe(false);
    const closed = decodePaths(encodeTestPaths([[0, 0], [10, 0]], [{ a: 0, b: 1, flags: FLAG.bikeForward }]));
    expect(canWalk(closed, 0)).toBe(false);
    expect(walkNet(town).walkable).toEqual([edge(0, 1), edge(1, 2), edge(1, 3), edge(2, 6), edge(6, 7)]);
  });

  it('prefers the pedestrian zone and footways over service roads and tracks', () => {
    expect(walkWeight(town, edge(1, 3))).toBeGreaterThan(walkWeight(town, edge(2, 6)));
    expect(walkWeight(town, edge(2, 6))).toBeGreaterThan(walkWeight(town, edge(0, 1)));
    expect(walkWeight(town, edge(0, 1))).toBeGreaterThan(walkWeight(town, edge(1, 4)));
    const odd = decodePaths(encodeTestPaths([[0, 0], [10, 0]], [{ a: 0, b: 1, kind: 99 }]));
    expect(walkWeight(odd, 0)).toBe(0.3);
  });

  it('walks at the edge of a street and near the middle of a footway, on the drawn surface', () => {
    expect(walkOffset(KIND.street)).toBeCloseTo((WAYS[3]?.width ?? 0) / 2 - 0.7);
    expect(walkOffset(KIND.main)).toBeGreaterThan(walkOffset(KIND.street));
    expect(walkOffset(KIND.pedestrian)).toBe(1.2);
    expect(walkOffset(KIND.footway)).toBe(0.4);
    expect(walkSurface(KIND.main)).toBe(WAYS[1]?.y);
    expect(walkSurface(KIND.pedestrian)).toBe(WAYS[3]?.y);
    expect(walkSurface(KIND.footway)).toBe(WAYS[6]?.y);
  });

  it('chooses the next way by weight, straight on rather than turning, and turns round only at a dead end', () => {
    const random = seeded(7);
    const counts = new Map<number, number>();
    for (let k = 0; k < 2000; k++) {
      const next = chooseWalk(town, edge(0, 1), true, random);
      expect(next.forward).toBe(true);
      counts.set(next.edge, (counts.get(next.edge) ?? 0) + 1);
    }
    // Nie zurück, nie auf die private Zufahrt, nie in die Unterführung
    expect([...counts.keys()].sort()).toEqual([edge(1, 2), edge(1, 3)].sort());
    // Geradeaus 1 × 1,35, Fußgängerzone im rechten Winkel 3 × 0,35
    expect((counts.get(edge(1, 2)) ?? 0) / 2000).toBeCloseTo(1.35 / 2.4, 1);
    expect(chooseWalk(town, edge(0, 1), false, random)).toEqual({ edge: edge(0, 1), forward: true });
    expect(chooseWalk(town, edge(1, 3), false, () => 0.999999)).toMatchObject({ forward: true });
    // Zufallszahl 1 (kommt nicht vor, Rundung aber schon): die letzte Möglichkeit
    expect(chooseWalk(town, edge(0, 1), true, () => 1.01).edge).toBe(edge(1, 3));
  });

  it('enters a loop from either end', () => {
    const loop = decodePaths(encodeTestPaths([[0, 0], [50, 0]], [{ a: 0, b: 1 }, { a: 1, b: 1, kind: KIND.footway, via: [[80, 20], [80, -20]] }]));
    const seen = new Set<boolean>();
    const random = seeded(3);
    for (let k = 0; k < 50; k++) {
      const next = chooseWalk(loop, 0, true, random);
      expect(next.edge).toBe(1);
      seen.add(next.forward);
    }
    expect(seen.size).toBe(2);
  });
});

describe('where a person stands', () => {
  const net = walkNet(town);

  it('to the right of the walking direction, on the ground plus the surface', () => {
    const east = personPlace(net, person({ edge: edge(0, 1), s: 30, lateral: 2 }), () => 5);
    expect(east).toMatchObject({ x: -70, z: 2 });
    expect(east.y).toBeCloseTo(5 + (WAYS[3]?.y ?? 0));
    expect(east.yaw).toBeCloseTo(0);
    const west = personPlace(net, person({ edge: edge(0, 1), forward: false, s: 30, lateral: 2 }), () => 0);
    expect(west.x).toBeCloseTo(-30);
    expect(west.z).toBeCloseTo(-2);
    expect(Math.abs(west.yaw)).toBeCloseTo(Math.PI);
  });

  it('follows the bend of a way and stays on it beyond its ends', () => {
    const bent = edge(2, 6);
    expect(net.length[bent]).toBeCloseTo(150);
    const south = personPlace(net, person({ edge: bent, s: 120 }), () => 0);
    expect(south.x).toBeCloseTo(200);
    expect(south.z).toBeCloseTo(20);
    expect(south.yaw).toBeCloseTo(-Math.PI / 2);
    expect(personPlace(net, person({ edge: bent, s: 999 }), () => 0)).toMatchObject({ x: 200, z: 50 });
    expect(personPlace(net, person({ edge: bent, s: -5 }), () => 0)).toMatchObject({ x: 100, z: 0 });
  });
});

describe('PeopleModel', () => {
  it('fills up to the count around the view, only on walkable ways', () => {
    const model = new PeopleModel(town, seeded(5));
    model.fill(30, 0, 0, false, 400);
    expect(model.people).toHaveLength(30);
    for (const p of model.people) {
      expect(canWalk(town, p.edge)).toBe(true);
      expect(p.s).toBeLessThanOrEqual(model.net.length[p.edge] ?? 0);
      expect(Math.abs(p.lateral)).toBeCloseTo(walkOffset(town.edgeKind[p.edge] ?? 0));
      expect(p.factor).toBeGreaterThanOrEqual(0.8);
      expect(p.factor).toBeLessThan(1.15);
      expect(p.clothes).toBeLessThan(CLOTHES);
      expect(p.skin).toBeLessThan(SKINS);
      expect(p.size).toBeGreaterThanOrEqual(0.9);
    }
    expect(new Set(model.people.map((p) => p.side)).size).toBe(2);
    model.fill(10, 0, 0, true, 400);
    expect(model.people).toHaveLength(10);
  });

  it('is the same with the same random numbers', () => {
    const a = new PeopleModel(town);
    const b = new PeopleModel(town);
    for (const model of [a, b]) {
      model.fill(20, 0, 0, false, 400);
      model.step(2);
    }
    expect(a.people).toEqual(b.people);
  });

  it('moves people who are too far away back to the ring, and has nobody where there are no ways', () => {
    const model = new PeopleModel(town, seeded(9));
    model.fill(20, 0, 0, false, 400);
    // Blick springt nach Osten: Nur die Wege um (200, 50) liegen im Umkreis
    model.fill(20, 200, 60, true, 60);
    expect(model.people).toHaveLength(20);
    for (const p of model.people) {
      expect(Math.hypot((model.net.midX[p.edge] ?? 0) - 200, (model.net.midZ[p.edge] ?? 0) - 60)).toBeLessThanOrEqual(LEAVE * 60);
    }
    expect(model.people.some((p) => p.edge === edge(6, 7))).toBe(true);
    model.fill(20, 5000, 5000, true, 100);
    expect(model.people).toHaveLength(0);
    expect(model.weightedKm(5000, 5000, 100)).toBe(0);
  });

  it('counts the paths in view by weight', () => {
    const model = new PeopleModel(town);
    // Um die Kreuzung: zwei Ortsstraßen je 100 m und 100 m Fußgängerzone (dreifach)
    expect(model.weightedKm(0, 0, 60)).toBeCloseTo(0.5);
  });

  it('walks at walking speed, half as fast on steps, and on to the next way', () => {
    const model = new PeopleModel(town, seeded(4));
    const walker = person({ edge: edge(0, 1), s: 99, next: edge(1, 2), nextForward: true, factor: 1 });
    const climber = person({ edge: edge(6, 7), s: 0, next: edge(6, 7), nextForward: false });
    model.people.push(walker, climber);
    model.step(3);
    expect(walker.edge).toBe(edge(1, 2));
    expect(walker.s).toBeCloseTo(99 + 3 * WALK - 100);
    expect(canWalk(town, walker.next)).toBe(true);
    expect(climber.s).toBeCloseTo(1.5 * WALK);
    // Am Ende der Treppe kehrt er um
    model.step(60);
    expect(climber.edge).toBe(edge(6, 7));
    expect(climber.forward).toBe(false);
  });

  it('changes the side of the way step by step, not in a jump', () => {
    const model = new PeopleModel(town, seeded(4));
    const walker = person({ edge: edge(0, 1), s: 10, lateral: 0, side: -1, next: edge(1, 2) });
    model.people.push(walker);
    model.step(0.5);
    expect(walker.lateral).toBeCloseTo(-0.6);
    model.step(10);
    expect(walker.lateral).toBeCloseTo(-walkOffset(KIND.street));
  });
});

describe('the real network', () => {
  // Echte Datei der Stadtdaten (public/city/osm/paths.bin)
  const file = readFileSync(join(__dirname, '../../../public/city/osm/paths.bin'));
  const graph = decodePaths(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);

  it('has people around the station at the busiest time, and they stay on public ways', () => {
    const model = new PeopleModel(graph);
    const km = model.weightedKm(0, 0, 250);
    expect(km).toBeGreaterThan(2);
    model.fill(peopleCount(MONDAY(990), 'high', km), 0, 0, false, 250);
    expect(model.people.length).toBeGreaterThan(20);
    for (let k = 0; k < 600; k++) {
      model.step(1 / 30);
    }
    for (const p of model.people) {
      expect(canWalk(graph, p.edge)).toBe(true);
      const place = personPlace(model.net, p, () => 0);
      expect(Number.isFinite(place.x + place.y + place.z + place.yaw)).toBe(true);
    }
  });
});
