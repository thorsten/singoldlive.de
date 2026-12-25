import { describe, expect, it } from 'vitest';
import { bridgeLayouts } from './bridges';
import { BRIDGE, type UnderpassGround } from './groundModel';
import { Route } from './trains';

// Selbst gebautes Beispiel: zwei Gleise von Süd nach Nord, 4 m auseinander, eine Straße kreuzt bei z = 0
const routes = {
  east: new Route([
    [2, 200],
    [2, -200],
  ]),
  west: new Route([
    [-2, -200],
    [-2, 200],
  ]),
};
const underpass: UnderpassGround = { x: 0, z: 0, clearance: 3.3, points: [[-100, 0], [100, 0]], track: 10, floor: 3, span: 18 };

describe('bridgeLayouts', () => {
  it('lays the deck flush with the bed across both tracks, as long as the cut', () => {
    const [bridge] = bridgeLayouts([underpass], routes);
    expect(bridge).toMatchObject({ x: 0, z: 0, length: 38, top: 10 + BRIDGE.bed, floor: 3 });
    expect(bridge?.bottom).toBeCloseTo(10 + BRIDGE.bed - BRIDGE.deck);
    expect(bridge?.width).toBeCloseTo(4 + 7);
    // Längs des Gleises (nach Norden: −z); die Platte liegt längs x, also um 90° gedreht
    expect(Math.abs(bridge?.yaw ?? 0)).toBeCloseTo(Math.PI / 2);
  });

  it('puts two rails per track on the deck, over its whole length', () => {
    const [bridge] = bridgeLayouts([underpass], routes);
    expect(bridge?.rails).toHaveLength(4);
    for (const [[x0, z0], [x1, z1]] of bridge?.rails ?? []) {
      expect(Math.abs(z1 - z0)).toBeCloseTo(2 * 18 + 2);
      expect(x0).toBeCloseTo(x1);
    }
    const xs = (bridge?.rails ?? []).map(([[x]]) => x).sort((a, b) => a - b);
    expect(xs).toEqual([-2.75, -1.25, 1.25, 2.75].map((v) => expect.closeTo(v, 6)));
  });

  it('draws nothing without train paths', () => {
    expect(bridgeLayouts([underpass], null)).toEqual([]);
    expect(bridgeLayouts([], routes)).toEqual([]);
  });
});
