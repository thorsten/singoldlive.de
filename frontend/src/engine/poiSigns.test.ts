import { describe, expect, it } from 'vitest';
import { canZoomCloser, CLUSTER_MIN_DISTANCE, clusterKey, clusterLabel, clusterSigns, clusterView, isBright, replacedPlaces, type PoiSignInput } from './poiSigns';

// Selbst gebaute Beispiele
const sign = (id: string, tone: PoiSignInput['tone'] = 'open', x = 0, z = 0): PoiSignInput => ({
  id,
  x,
  z,
  name: id,
  kind: 'Café',
  state: 'offen bis 18:00',
  tone,
  suffix: tone === 'closed' ? 'zu' : null,
  glyph: '<svg></svg>',
  place: null,
});

describe('clusters by the place of a sign', () => {
  it('groups what would touch side by side and keeps apart what stands above', () => {
    const at = (id: string, sx: number, sy: number) => ({ sign: { id, x: 0, z: 0, name: id, kind: '', state: '', tone: 'open' as const, suffix: null, glyph: '', place: null }, sx, sy });
    const box = { x: 120, y: 36 };
    expect(clusterSigns([at('a', 100, 100), at('b', 200, 110)], 28, 40, box).map((c) => c.members.length)).toEqual([2]);
    expect(clusterSigns([at('a', 100, 100), at('b', 110, 140)], 28, 40, box).map((c) => c.members.length)).toEqual([1, 1]);
    expect(clusterSigns([at('a', 100, 100), at('b', 110, 140)], 28, 40).map((c) => c.members.length)).toEqual([1, 1]);
  });
});

describe('clusters of signs', () => {
  it('joins signs closer than the radius, open ones as anchor', () => {
    const clusters = clusterSigns(
      [
        { sign: sign('a', 'closed'), sx: 100, sy: 100 },
        { sign: sign('b'), sx: 110, sy: 105 },
        { sign: sign('c'), sx: 400, sy: 100 },
      ],
      56,
      40,
    );
    expect(clusters.map((cluster) => [cluster.anchor.id, cluster.members.map((member) => member.id)])).toEqual([
      ['b', ['b', 'a']],
      ['c', ['c']],
    ]);
  });

  it('never shows more than max signs: the rest joins the nearest', () => {
    const points = Array.from({ length: 60 }, (_, k) => ({ sign: sign(`s${k}`), sx: k * 100, sy: 0 }));
    const clusters = clusterSigns(points, 56, 40);
    expect(clusters).toHaveLength(40);
    expect(clusters.reduce((sum, cluster) => sum + cluster.members.length, 0)).toBe(60);
    expect(clusterSigns([], 56, 40)).toEqual([]);
  });

  it('labels clusters with words', () => {
    expect(clusterLabel([sign('a'), sign('b', 'closing')])).toBe('2 offen');
    expect(clusterLabel([sign('a', 'closed'), sign('b', 'unknown')])).toBe('2 Orte');
    expect(clusterLabel([sign('a'), sign('b', 'closed'), sign('c', 'none')])).toBe('3 Orte, 1 offen');
    expect(isBright('none')).toBe(false);
  });

  it('keeps the key of a sign while nothing changes', () => {
    const one = { anchor: sign('a'), members: [sign('a')] };
    expect(clusterKey(one)).toBe(clusterKey({ anchor: sign('a'), members: [sign('a')] }));
    expect(clusterKey(one)).not.toBe(clusterKey({ anchor: sign('a', 'closed'), members: [sign('a', 'closed')] }));
    expect(clusterKey({ anchor: sign('a'), members: [sign('a'), sign('b')] })).toBe('2|a|2 offen: hineinzoomen');
  });

  it('zooms into the middle of a cluster, closer than before', () => {
    const current = { x: 0, y: 0, z: 0, distance: 1000, azimuth: 14, elevation: 34 };
    const view = clusterView([sign('a', 'open', 0, 0), sign('b', 'open', 40, 20)], current);
    expect(view).toMatchObject({ x: 20, z: 10, y: 3, azimuth: 14, elevation: 34 });
    expect(view.distance).toBe(CLUSTER_MIN_DISTANCE);
    expect(clusterView([sign('a', 'open', 0, 0), sign('b', 'open', 1000, 0)], current).distance).toBe(450);
    expect(clusterView([sign('a')], { ...current, distance: 160 }).distance).toBe(128);
    expect(canZoomCloser({ distance: 400 })).toBe(true);
    expect(canZoomCloser({ distance: 160 })).toBe(false);
  });

  it('names the place signs a filter replaces', () => {
    expect([...replacedPlaces([{ place: 3 }, { place: null }, { place: 7 }])]).toEqual([3, 7]);
  });
});
