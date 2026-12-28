import { describe, expect, it } from 'vitest';
import type { Terrain } from '../terrain';
import { groundTop, hitsGround, hitsSolid, hitsTrees, type Vec } from './cast';
import { buildTrees, solidsFrom, type Solids } from './obstacles';

/** Senkrechte Wand von (x0, z) bis (x1, z), vom Boden bis height */
export function wall(x0: number, x1: number, z: number, height: number): number[] {
  return [x0, 0, z, x1, 0, z, x1, height, z, x0, 0, z, x1, height, z, x0, height, z];
}

const solid = (...triangles: number[][]) => solidsFrom(new Float32Array(triangles.flat())) as Solids;
const unit = (x: number, y: number, z: number): Vec => {
  const length = Math.hypot(x, y, z);
  return [x / length, y / length, z / length];
};

describe('ray against walls and roofs', () => {
  const south = solid(wall(-20, 20, 10, 8));

  it('hits a wall in the way, from either side', () => {
    expect(hitsSolid(south, [0, 1, 0], unit(0, 0.2, 1), 100)).toBe(true);
    expect(hitsSolid(south, [0, 1, 20], unit(0, 0.2, -1), 100)).toBe(true);
  });

  it('passes above, beside and before the wall', () => {
    expect(hitsSolid(south, [0, 1, 0], unit(0, 1, 1), 100)).toBe(false);
    expect(hitsSolid(south, [0, 1, 0], unit(5, 0.2, 1), 100)).toBe(false);
    expect(hitsSolid(south, [0, 1, 0], unit(0, 0.2, -1), 100)).toBe(false);
    expect(hitsSolid(south, [0, 1, 0], unit(0, 0.2, 1), 5)).toBe(false);
  });

  it('ignores the surface the spot lies on and rays along a wall', () => {
    expect(hitsSolid(south, [0, 1, 10], unit(0, 0.2, 1), 100)).toBe(false);
    expect(hitsSolid(south, [-30, 1, 10], unit(1, 0, 0), 100)).toBe(false);
  });

  it('finds a wall many cells away and skips cells the ray has risen above', () => {
    const far = solid(wall(-20, 20, 300, 30));
    expect(hitsSolid(far, [0, 1, 0], unit(0, 0.05, 1), 400)).toBe(true);
    expect(hitsSolid(far, [0, 1, 0], unit(0, 0.2, 1), 400)).toBe(false);
  });
});

describe('ray against trees', () => {
  // Baum 12 m hoch, Krone 3 m Radius, bei (0, 20): Form nach der Lage, Krone reicht bis 12 m
  const trees = buildTrees({ officialTrees: new Int32Array([0, 200, 120, 30]) }, null);
  if (trees === null) {
    throw new Error('no trees');
  }

  it('is stopped by the crown and by the trunk', () => {
    expect(hitsTrees(trees, [0, 1, 0], unit(0, 0.4, 1), 100)).toBe(true);
    // Unter der Krone hindurch auf den Stamm
    expect(hitsTrees(trees, [0, 1, 0], unit(0, 0, 1), 100)).toBe(true);
    expect(hitsTrees(trees, [0.3, 1, 0], unit(0, 0, 1), 100)).toBe(true);
  });

  it('passes beside the trunk, above the crown and stops short of the tree', () => {
    expect(hitsTrees(trees, [2, 1, 0], unit(0, 0, 1), 100)).toBe(false);
    expect(hitsTrees(trees, [0, 1, 0], unit(0, 2, 1), 100)).toBe(false);
    expect(hitsTrees(trees, [0, 1, 0], unit(0, 0.4, 1), 5)).toBe(false);
    expect(hitsTrees(trees, [0, 1, 40], unit(0, 0.4, 1), 100)).toBe(false);
    expect(hitsTrees(trees, [0, 1, 0], unit(0, 1, 0), 100)).toBe(false);
  });

  it('counts a spot inside the crown as behind the tree', () => {
    expect(hitsTrees(trees, [0, 9, 20], unit(1, 1, 0), 100)).toBe(true);
  });

  it('stands on the ground and has no trees without data', () => {
    const slope: Terrain = { x0: -100, z0: -100, step: 100, columns: 3, rows: 3, heights: new Float64Array(9).fill(5), bases: new Map() };
    const raised = buildTrees({ officialTrees: new Int32Array([0, 200, 120, 30]) }, slope);
    expect(raised?.maxY).toBeCloseTo(17, 5);
    expect(buildTrees({ officialTrees: new Int32Array(0) }, null)).toBeNull();
  });
});

describe('ray against the ground', () => {
  // Ebene, die 60 m südlich zu einem 20 m hohen Rücken ansteigt
  const columns = 21;
  const heights = new Float64Array(columns * columns);
  for (let r = 0; r < columns; r++) {
    for (let c = 0; c < columns; c++) {
      heights[r * columns + c] = r >= 16 ? 20 : 0;
    }
  }
  const ridge: Terrain = { x0: -100, z0: -100, step: 10, columns, rows: columns, heights, bases: new Map() };

  it('knows the highest node', () => {
    expect(groundTop(ridge)).toBe(20);
    expect(groundTop(ridge)).toBe(20);
  });

  it('is shaded by the ridge when the sun is low and free when it is high', () => {
    expect(hitsGround(ridge, [0, 1, 0], unit(0, 0.2, 1), Infinity)).toBe(true);
    expect(hitsGround(ridge, [0, 1, 0], unit(0, 1, 1), Infinity)).toBe(false);
    expect(hitsGround(ridge, [0, 1, 0], unit(0, 0.2, -1), Infinity)).toBe(false);
  });

  it('never hits without terrain, straight up or beyond the length', () => {
    expect(hitsGround(null, [0, 1, 0], unit(0, 0.2, 1), Infinity)).toBe(false);
    expect(hitsGround(ridge, [0, 1, 0], [0, 1, 0], Infinity)).toBe(false);
    expect(hitsGround(ridge, [0, 1, 0], unit(0, 0.2, 1), 20)).toBe(false);
  });
});
