import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BufferAttribute, CylinderGeometry, IcosahedronGeometry, Matrix4, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { coarseCrown, fineCrown } from './crowns';
import { decodeTile } from './decode';
import { buildTileGeometry, treeList } from './geometry/tileGeometry';
import { CROWN_BOTTOM_SHARE, CROWN_DETAIL, crownForm, placeTree, sizeToTree, TREE_STRIDE, treeInstances, treeShape, type CrownForm, type Placement } from './trees';

const CITY = join(__dirname, '..', '..', '..', 'public', 'city');
const FORMS: CrownForm[] = [0, 1, 2];

/** Höchster und tiefster Punkt einer Geometrie nach Lage, Drehung um die Hochachse und Maßstab */
function extent(position: BufferAttribute, place: Placement, turn: number): { top: number; bottom: number; reach: number } {
  const matrix = new Matrix4().compose(new Vector3(...place.position), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), turn), new Vector3(...place.scale));
  let top = -Infinity;
  let bottom = Infinity;
  let reach = 0;
  const point = new Vector3();
  for (let k = 0; k < position.count; k++) {
    point.fromBufferAttribute(position, k).applyMatrix4(matrix);
    top = Math.max(top, point.y);
    bottom = Math.min(bottom, point.y);
    reach = Math.max(reach, Math.hypot(point.x - place.position[0], point.z - place.position[2]));
  }
  return { top, bottom, reach };
}

describe('treeShape', () => {
  it.each(FORMS)('ends exactly at the height, crown not below 30 %% and not wider than the radius (form %i)', (form) => {
    for (const [height, crown] of [
      [5.5, 1.9],
      [14.1, 3.6],
      [38.6, 6],
      [20, 0.6],
      [9.4, 3.2],
    ] as const) {
      const shape = treeShape(height, crown, form);
      expect(shape.crownCentre + shape.crownHeight).toBeCloseTo(height, 9);
      expect(shape.crownCentre - shape.crownHeight).toBeGreaterThanOrEqual(CROWN_BOTTOM_SHARE * height - 1e-9);
      expect(shape.crownWidth).toBeLessThanOrEqual(crown);
      expect(shape.trunkLength).toBe(shape.crownCentre);
    }
  });

  it('draws trees from OSM and the forest as high as before', () => {
    // Bisher: Kronenmitte bei 1,75 r, senkrechte Halbachse 1,2 r, also Spitze bei 2,95 r
    expect(sizeToTree(3.2)).toEqual({ height: 3.2 * 2.95, crown: 3.2 });
  });
});

describe('crownForm', () => {
  it('depends only on the position and uses all three forms', () => {
    expect(crownForm(1234, -5678)).toBe(crownForm(1234, -5678));
    const seen = new Set<number>();
    for (let k = -50; k < 50; k++) {
      seen.add(crownForm(k * 37, k * -91));
    }
    expect([...seen].sort()).toEqual([0, 1, 2]);
  });
});

describe('placeTree', () => {
  const crown = new IcosahedronGeometry(1, CROWN_DETAIL);
  const trunk = new CylinderGeometry(0.35, 0.45, 1, 5, 1, true);

  it.each(FORMS)('puts the highest corner of the crown at foot plus height (form %i)', (form) => {
    for (let k = 0; k < 20; k++) {
      const height = 5.5 + k * 1.7;
      const width = Math.min(6, 0.2 * height + 0.8);
      const place = placeTree(10, -20, 3.4, height, width, form);
      const top = extent(crown.getAttribute('position') as BufferAttribute, place.crown, k);
      expect(top.top).toBeCloseTo(3.4 + height, 6);
      expect(top.reach).toBeLessThanOrEqual(width + 1e-6);
      const stem = extent(trunk.getAttribute('position') as BufferAttribute, place.trunk, k);
      expect(stem.bottom).toBeCloseTo(3.4, 6);
      expect(stem.top).toBeLessThanOrEqual(3.4 + height);
    }
  });
});

describe('treeList', () => {
  it('puts official trees first with measured height and converts the size of the others', () => {
    const trees = treeList({ officialTrees: Int32Array.from([100, 200, 145, 37]), trees: Int32Array.from([-50, 60, 32]) });
    expect(trees.length).toBe(2 * TREE_STRIDE);
    expect([...trees.slice(0, 4)].map((v) => Math.round(v * 10) / 10)).toEqual([10, 20, 14.5, 3.7]);
    expect(trees[4]).toBeCloseTo(-5);
    expect(trees[5]).toBeCloseTo(6);
    expect(trees[6]).toBeCloseTo(3.2 * 2.95);
    expect(trees[7]).toBeCloseTo(3.2);
  });
});

describe('official trees in the city data', () => {
  it('draw every tree as high as the file says', () => {
    const files = readdirSync(join(CITY, 'trees')).sort();
    let count = 0;
    const crown = new IcosahedronGeometry(1, CROWN_DETAIL).getAttribute('position') as BufferAttribute;
    for (const name of files.slice(0, 6)) {
      const bytes = readFileSync(join(CITY, 'trees', name));
      const tile = decodeTile(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
      expect(tile.set).toBe('trees');
      const geometry = buildTileGeometry(tile);
      for (let k = 0; k < tile.officialTrees.length / 4; k++) {
        const x = geometry.trees[k * TREE_STRIDE] ?? 0;
        const z = geometry.trees[k * TREE_STRIDE + 1] ?? 0;
        const height = (tile.officialTrees[k * 4 + 2] ?? 0) / 10;
        const place = placeTree(x, z, 0, geometry.trees[k * TREE_STRIDE + 2] ?? 0, geometry.trees[k * TREE_STRIDE + 3] ?? 0, crownForm(Math.round(x * 10), Math.round(z * 10)));
        expect(extent(crown, place.crown, k).top).toBeCloseTo(height, 4);
        count += 1;
      }
    }
    expect(count).toBeGreaterThan(100);
  });
});

describe('crowns', () => {
  it.each([
    ['fine', fineCrown()],
    ['coarse', coarseCrown()],
  ])('%s crown has a corner exactly on top and is nowhere wider than 1', (_name, geometry) => {
    const place = placeTree(0, 0, 2, 17.3, 4.2, 0);
    const { top, reach } = extent(geometry.getAttribute('position') as BufferAttribute, place.crown, 0.7);
    expect(top).toBeCloseTo(2 + 17.3, 6);
    expect(reach).toBeLessThanOrEqual(4.2 + 1e-6);
  });

  it('keeps the coarse crown cheap', () => {
    expect(coarseCrown().getAttribute('position').count).toBeLessThan(fineCrown().getAttribute('position').count / 3);
  });
});

describe('treeInstances', () => {
  it('computes the same matrices as Matrix4.compose with the turn about the vertical axis', () => {
    const trees = Float32Array.from([10, -20, 17.3, 4.2, -5.5, 3.25, 8, 2.1, 0, 0, 30, 6]);
    const feet = Float32Array.from([2, -1.5, 0.25]);
    const { crowns, trunks } = treeInstances(trees, feet);
    for (let k = 0; k < 3; k++) {
      const x = trees[k * 4] ?? 0;
      const z = trees[k * 4 + 1] ?? 0;
      const place = placeTree(x, z, feet[k] ?? 0, trees[k * 4 + 2] ?? 0, trees[k * 4 + 3] ?? 0, crownForm(Math.round(x * 10), Math.round(z * 10)));
      const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), k);
      for (const [array, part] of [
        [crowns, place.crown],
        [trunks, place.trunk],
      ] as const) {
        const expected = new Matrix4().compose(new Vector3(...part.position), turn, new Vector3(...part.scale)).elements;
        expected.forEach((value, n) => expect(array[k * 16 + n]).toBeCloseTo(value, 4));
      }
    }
  });

  it('puts the top of every crown of a real tile at the height of the file', () => {
    const bytes = readFileSync(join(CITY, 'trees', 'x-1z-1.bin'));
    const tile = decodeTile(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    const geometry = buildTileGeometry(tile);
    const crown = new IcosahedronGeometry(1, CROWN_DETAIL).getAttribute('position') as BufferAttribute;
    const point = new Vector3();
    for (let k = 0; k < tile.officialTrees.length / 4; k++) {
      const matrix = new Matrix4().fromArray(geometry.treeInstances.crowns, k * 16);
      let top = -Infinity;
      for (let n = 0; n < crown.count; n++) {
        top = Math.max(top, point.fromBufferAttribute(crown, n).applyMatrix4(matrix).y);
      }
      expect(top).toBeCloseTo((tile.officialTrees[k * 4 + 2] ?? 0) / 10, 3);
    }
  });
});
