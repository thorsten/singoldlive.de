import { describe, expect, it } from 'vitest';
import { NO_TAG, OSM_TAG } from './geometry/meshBuilder';
import { pickBuilding } from './pick';

const heights = { lod2: Float32Array.of(8.5, 12), osm: Float32Array.of(6) };

describe('pickBuilding', () => {
  it('turns the tag of a triangle into a building with its height', () => {
    expect(pickBuilding(1, { i: -1, j: 2 }, heights)).toEqual({ set: 'lod2', i: -1, j: 2, index: 1, height: 12, estimated: false });
    expect(pickBuilding(OSM_TAG, { i: 0, j: 0 }, heights)).toEqual({ set: 'osm', i: 0, j: 0, index: 0, height: 6, estimated: true });
  });

  it('ignores ground, platforms and unknown buildings', () => {
    expect(pickBuilding(NO_TAG, { i: 0, j: 0 }, heights)).toBeNull();
    expect(pickBuilding(undefined, { i: 0, j: 0 }, heights)).toBeNull();
    expect(pickBuilding(5, { i: 0, j: 0 }, heights)).toBeNull();
  });
});
