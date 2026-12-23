import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { encodeTestPaths, OPEN } from '../../test/paths';
import { decodePaths, FLAG, KIND, LEVEL_CROSSING, loadPaths } from './graph';
import { allowed, describe as describeLegs, nearestNode, planRoute, preference, search, secondsPerMetre, slice, snap, snapToNode, type Route, type RouteResult } from './router';

function ok(result: RouteResult): Route {
  if (result.status !== 'ok') {
    throw new Error(`expected a route, got ${JSON.stringify(result)}`);
  }
  return result.route;
}

const PRIVATE = OPEN | FLAG.footPrivate | FLAG.bikePrivate;

// Selbst gebautes Beispiel: eine Straße mit privater Abkürzung (0–1) und öffentlichem Umweg über 2; 3 und 4 sind Enden,
// 5 hängt als private Zufahrt an 1, 6 als private Zufahrt an 3
const driveways = decodePaths(
  encodeTestPaths(
    [
      [0, 0],
      [100, 0],
      [50, 100],
      [-50, 0],
      [150, 0],
      [100, 50],
      [-50, 50],
    ],
    [
      { a: 0, b: 1, flags: PRIVATE, kind: KIND.service },
      { a: 0, b: 2, name: 'Umweg' },
      { a: 1, b: 2, name: 'Umweg' },
      { a: 0, b: 3, name: 'Westweg' },
      { a: 1, b: 4, name: 'Ostweg' },
      { a: 1, b: 5, flags: PRIVATE, kind: KIND.service },
      { a: 3, b: 6, flags: PRIVATE, kind: KIND.service },
    ],
  ),
);

describe('private driveways', () => {
  it('never takes a private way as a shortcut', () => {
    const route = ok(planRoute(driveways, 'foot', { x: -40, z: -5 }, { x: 140, z: -5 }));
    expect(route.legs.map((leg) => leg.edge)).not.toContain(0);
    expect(route.directions.map((d) => d.text)).toEqual(['Westweg', 'Umweg', 'Ostweg']);
    expect(route.length).toBeGreaterThan(280);
  });

  it('uses a private way at the start and at the end', () => {
    const fromDriveway = ok(planRoute(driveways, 'foot', { x: 105, z: 40 }, { x: 140, z: -5 }));
    expect(fromDriveway.directions[0]?.text).toBe('Zufahrt');
    const both = ok(planRoute(driveways, 'bike', { x: 105, z: 40 }, { x: -45, z: 40 }));
    // Der Anfang darf aus mehreren privaten Wegen bestehen (0–1 hängt an der Zufahrt), danach nur noch öffentlich bis zur letzten Zufahrt
    expect(both.directions.map((d) => d.text)).toEqual(['Zufahrt', 'Westweg', 'Zufahrt']);
  });

  it('takes the private shortcut when the whole route starts on it', () => {
    const route = ok(planRoute(driveways, 'foot', { x: 20, z: -2 }, { x: 105, z: 40 }));
    expect(route.legs.every((leg) => leg.edge === 0 || leg.edge === 5 || leg.edge === 1)).toBe(true);
    expect(route.length).toBeLessThan(140);
  });
});

// Selbst gebautes Beispiel: Treppe (0–1) als kurzer Weg, Umweg über 2; Einbahn fürs Rad von 1 nach 3 nur vorwärts
const town = decodePaths(
  encodeTestPaths(
    [
      [0, 0],
      [60, 0],
      [30, 80],
      [160, 0],
      [110, 60],
      [400, 400, 0],
    ],
    [
      { a: 0, b: 1, flags: FLAG.foot | FLAG.bikeForward | FLAG.bikeBackward | FLAG.steps, kind: KIND.steps },
      { a: 0, b: 2, name: 'Bergstraße' },
      { a: 1, b: 2, name: 'Bergstraße' },
      { a: 1, b: 3, flags: FLAG.foot | FLAG.bikeForward | FLAG.lit | FLAG.paved, name: 'Einbahnstraße' },
      { a: 1, b: 4, name: 'Ringweg' },
      { a: 3, b: 4, name: 'Ringweg' },
    ],
  ),
);

describe('bicycles', () => {
  it('never rides over steps, even when the tags would allow it', () => {
    expect(allowed(FLAG.bikeForward | FLAG.bikeBackward | FLAG.steps, 'bike', true)).toBe(false);
    const walk = ok(planRoute(town, 'foot', { x: 0, z: -2 }, { x: 60, z: -2 }));
    expect(walk.directions.map((d) => d.text)).toContain('Treppe');
    const ride = ok(planRoute(town, 'bike', { x: 3, z: 8 }, { x: 57, z: 8 }));
    expect(ride.directions.map((d) => d.text)).toEqual(['Bergstraße']);
    expect(ride.legs.map((leg) => leg.edge)).not.toContain(0);
  });

  it('follows one-way streets, walkers do not have to', () => {
    const along = ok(planRoute(town, 'bike', { x: 62, z: -1 }, { x: 158, z: -1 }));
    expect(along.directions.map((d) => d.text)).toEqual(['Einbahnstraße']);
    const against = ok(planRoute(town, 'bike', { x: 158, z: -1 }, { x: 62, z: -1 }));
    // Auf der Einbahnstraße nur vorwärts (Kante 3 läuft von Knoten 1 nach 3), zurück über den Ring
    expect(against.legs.filter((leg) => leg.edge === 3).every((leg) => leg.to >= leg.from)).toBe(true);
    expect(against.directions.map((d) => d.text)).toContain('Ringweg');
    expect(against.length).toBeGreaterThan(along.length + 50);
    const walk = ok(planRoute(town, 'foot', { x: 158, z: -1 }, { x: 62, z: -1 }));
    expect(walk.directions.map((d) => d.text)).toEqual(['Einbahnstraße']);
  });

  it('is faster than walking and pushes where it must', () => {
    expect(secondsPerMetre(OPEN, 'bike')).toBeLessThan(secondsPerMetre(OPEN, 'foot'));
    expect(secondsPerMetre(OPEN | FLAG.dismount, 'bike')).toBe(secondsPerMetre(OPEN, 'foot'));
    expect(secondsPerMetre(OPEN | FLAG.steps, 'foot')).toBeGreaterThan(secondsPerMetre(OPEN, 'foot'));
  });
});

describe('planRoute', () => {
  it('answers „same“ when start and target are the same place', () => {
    expect(planRoute(town, 'foot', { x: 30, z: 40 }, { x: 30, z: 40 })).toEqual({ status: 'same' });
  });

  it('finds no way to a part that is not connected, or outside the network', () => {
    const parts = decodePaths(
      encodeTestPaths(
        [
          [0, 0],
          [50, 0],
          [200, 0],
          [250, 0],
        ],
        [
          { a: 0, b: 1 },
          { a: 2, b: 3 },
        ],
      ),
    );
    expect(planRoute(parts, 'foot', { x: 10, z: 1 }, { x: 240, z: 1 })).toEqual({ status: 'none', reason: 'unreachable' });
    expect(planRoute(parts, 'foot', { x: 10, z: 1 }, { x: 10, z: 900 })).toEqual({ status: 'none', reason: 'outside' });
    const empty = decodePaths(encodeTestPaths([[0, 0]], []));
    expect(planRoute(empty, 'foot', { x: 0, z: 0 }, { x: 10, z: 10 })).toEqual({ status: 'none', reason: 'outside' });
  });

  it('goes straight along one edge when start and target lie on it, from the nearest point of the edge', () => {
    const route = ok(planRoute(town, 'foot', { x: 70, z: -5 }, { x: 150, z: -5 }));
    expect(route.legs).toHaveLength(1);
    expect(route.length).toBeCloseTo(80 + 10, 0);
    expect(route.points[0]).toEqual({ x: 70, z: -5, tunnel: false });
    expect(route.points[1]).toMatchObject({ x: 70, z: 0 });
  });

  it('adds the waiting time at a level crossing and names it', () => {
    const crossing = decodePaths(
      encodeTestPaths(
        [
          [0, 0],
          [50, 0, LEVEL_CROSSING],
          [100, 0],
        ],
        [
          { a: 0, b: 1, name: 'Bahnweg' },
          { a: 1, b: 2, name: 'Bahnweg' },
        ],
      ),
    );
    const route = ok(planRoute(crossing, 'foot', { x: 1, z: 0.5 }, { x: 99, z: 0.5 }, 'time'));
    expect(route.levelCrossings).toBe(1);
    expect(route.directions.map((d) => d.text)).toEqual(['Bahnweg', 'über den Bahnübergang, Schranke möglich', 'Bahnweg']);
    expect(route.duration).toBeCloseTo(99 * (3.6 / 4.8) + 30, 0);
  });

  it('marks the stretch in an underpass and slices edges with bends', () => {
    const under = decodePaths(
      encodeTestPaths(
        [
          [0, 0],
          [40, 0],
          [80, 0],
        ],
        [
          { a: 0, b: 1, name: 'Vorplatz' },
          { a: 1, b: 2, flags: OPEN | FLAG.tunnel, kind: KIND.footway, via: [[60, -20]] },
        ],
      ),
    );
    const route = ok(planRoute(under, 'foot', { x: 0, z: 0.5 }, { x: 80, z: 0.5 }));
    expect(route.points.some((p) => p.tunnel)).toBe(true);
    expect(route.points.at(-1)?.tunnel).toBe(false);
    expect(route.directions.map((d) => d.text)).toEqual(['Vorplatz', 'Unterführung']);
    expect(slice(under, 1, 0, 1000)).toHaveLength(3);
    expect(slice(under, 1, under.edgeLength[1] ?? 0, 0)[0]).toEqual({ x: 80, z: 0 });
  });

  it('prefers lit and paved ways a little, but never more than 15 % longer', () => {
    expect(preference(OPEN, 'foot')).toBe(1);
    expect(preference(FLAG.foot | FLAG.unlit | FLAG.unpaved, 'bike')).toBeGreaterThan(preference(FLAG.foot | FLAG.unlit | FLAG.unpaved, 'foot'));
    const dark = FLAG.foot | FLAG.bikeForward | FLAG.bikeBackward | FLAG.unlit | FLAG.unpaved;
    const graph = (detour: number) =>
      decodePaths(
        encodeTestPaths(
          [
            [0, 0],
            [100, 0],
            [50, detour],
          ],
          [
            { a: 0, b: 1, flags: dark, name: 'Feldweg' },
            { a: 0, b: 2, name: 'Lichtweg' },
            { a: 1, b: 2, name: 'Lichtweg' },
          ],
        ),
      );
    // Umweg 2 × 55,9 m = 11,8 % länger: der beleuchtete Weg
    expect(ok(planRoute(graph(25), 'foot', { x: 0, z: -1 }, { x: 100, z: -1 })).directions[0]?.text).toBe('Lichtweg');
    // Umweg 2 × 70,7 m = 41 % länger: der kürzeste
    expect(ok(planRoute(graph(50), 'foot', { x: 0, z: -1 }, { x: 100, z: -1 })).directions[0]?.text).toBe('Feldweg');
  });

  it('drops short unnamed pieces from the directions', () => {
    const legs = [
      { edge: 1, from: 0, to: 50 },
      { edge: 3, from: 0, to: 5 },
      { edge: 2, from: 0, to: 50 },
    ];
    expect(describeLegs(town, legs, []).map((d) => d.text)).toEqual(['Bergstraße', 'Einbahnstraße', 'Bergstraße']);
  });
});

describe('the real network (public/city/osm/paths.bin)', () => {
  const CITY = join(__dirname, '../../../../public/city');
  const file = readFileSync(join(CITY, 'osm/paths.bin'));
  const graph = decodePaths(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
  const manifest = JSON.parse(readFileSync(join(CITY, 'manifest.json'), 'utf8')) as { stats: Record<string, number> };

  it('agrees with the Python reference on counts', () => {
    expect(graph.nodeX.length).toBe(manifest.stats['paths_nodes']);
    expect(graph.edgeA.length).toBe(manifest.stats['paths_edges']);
    expect([...graph.platforms.keys()]).toEqual([1, 2, 3]);
  });

  it('walks the check route from the station: 2 055 m, 1 635 m as the crow flies (5 %)', () => {
    const a = nearestNode(graph, 440, -48);
    const b = nearestNode(graph, -900, 900);
    const air = Math.hypot((graph.nodeX[a] ?? 0) - (graph.nodeX[b] ?? 0), (graph.nodeZ[a] ?? 0) - (graph.nodeZ[b] ?? 0));
    expect(Math.abs(air - 1635) / 1635).toBeLessThan(0.05);
    const found = search(graph, 'foot', snapToNode(graph, a), snapToNode(graph, b), 'length');
    const length = found?.legs.reduce((sum, leg) => sum + Math.abs(leg.to - leg.from), 0) ?? 0;
    expect(Math.abs(length - 2055) / 2055).toBeLessThan(0.05);
  });

  it('knows the level crossing, the underpasses and the bridge', () => {
    // Der Auftrag nennt die Enden; geprüft wird ein Punkt knapp dahinter, damit der Snap nicht auf die Nachbarkante fällt
    const near = (x: number, z: number, flag: number) => {
      const s = snap(graph, 'foot', x, z);
      return s !== null && s.distance < 8 && ((graph.edgeFlags[s.edge] ?? 0) & flag) !== 0;
    };
    const crossing = nearestNode(graph, 318, 200);
    expect([graph.nodeX[crossing], graph.nodeZ[crossing], (graph.nodeFlags[crossing] ?? 0) & LEVEL_CROSSING]).toEqual([expect.closeTo(318, 0), expect.closeTo(200, 0), 1]);
    expect([near(422, -23, FLAG.tunnel), near(644, -417, FLAG.tunnel), near(179, -661, FLAG.bridge)]).toEqual([true, true, true]);
    // Drei Knoten (je Gleis ein Übergang in OSM) sind ein Bahnübergang
    const route = ok(planRoute(graph, 'bike', { x: 300, z: 190 }, { x: 345, z: 215 }));
    expect(route.directions.filter((d) => d.text === 'über den Bahnübergang, Schranke möglich')).toHaveLength(1);
    expect(route.levelCrossings).toBe(1);
  });

  it('loads the file only on request', async () => {
    const fetcher = (url: string) => Promise.resolve(url.endsWith('/osm/paths.bin') ? new Response(file) : new Response('', { status: 404 }));
    await expect(loadPaths('/city', fetcher as typeof fetch)).resolves.toMatchObject({ names: graph.names });
    await expect(loadPaths('/nirgends', () => Promise.resolve(new Response('', { status: 404 })))).rejects.toThrow('HTTP 404');
  });
});
