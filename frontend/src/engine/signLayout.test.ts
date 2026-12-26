import { describe, expect, it } from 'vitest';
import { largestFreeRect, layoutSigns, RANK, tooClose, type Placement, type SignRequest } from './signLayout';

const BOX = { w: 100, h: 20, ox: -50, oy: -30 };
const DOT = { w: 20, h: 20, ox: -10, oy: -10 };
const sign = (key: string, sx: number, sy: number, extra: Partial<SignRequest> = {}): SignRequest => ({ key, rank: RANK.town, sx, sy, depth: 100, full: BOX, ...extra });

describe('tooClose', () => {
  it('counts touching only with air, real overlap always', () => {
    const a = { left: 0, top: 0, right: 10, bottom: 10 };
    expect(tooClose(a, { left: 10, top: 0, right: 20, bottom: 10 }, 0)).toBe(false);
    expect(tooClose(a, { left: 15, top: 0, right: 20, bottom: 10 }, 6)).toBe(true);
    expect(tooClose(a, { left: 16, top: 0, right: 20, bottom: 10 }, 6)).toBe(false);
    expect(tooClose(a, { left: 9, top: 9, right: 20, bottom: 20 }, 0)).toBe(true);
  });
});

describe('layoutSigns', () => {
  it('lets the higher rank stand and hides the one below it', () => {
    const result = layoutSigns([sign('low', 200, 200, { rank: RANK.playground }), sign('high', 220, 205, { rank: RANK.centre })], []);
    expect(result.get('high')).toBe('full');
    expect(result.get('low')).toBeNull();
  });

  it('prefers the nearer sign at equal rank, then the key', () => {
    const near = layoutSigns([sign('a', 200, 200, { depth: 900 }), sign('b', 220, 200, { depth: 300 })], []);
    expect([near.get('a'), near.get('b')]).toEqual([null, 'full']);
    const same = layoutSigns([sign('b', 220, 200), sign('a', 200, 200)], []);
    expect([same.get('a'), same.get('b')]).toEqual(['full', null]);
  });

  it('needs 6 px of air for a new sign', () => {
    expect(layoutSigns([sign('a', 200, 200), sign('b', 305, 200)], []).get('b')).toBeNull();
    expect(layoutSigns([sign('a', 200, 200), sign('b', 306, 200)], []).get('b')).toBe('full');
  });

  it('keeps signs off the panels', () => {
    const panel = { left: 0, top: 0, right: 400, bottom: 100 };
    expect(layoutSigns([sign('under', 200, 80)], [panel]).get('under')).toBeNull();
    expect(layoutSigns([sign('beside', 200, 136)], [panel]).get('beside')).toBe('full');
    expect(layoutSigns([sign('close', 200, 135)], [panel]).get('close')).toBeNull();
  });

  it('keeps a standing sign until it is really covered and brings a hidden one back only with more air', () => {
    const a = sign('a', 200, 200, { rank: RANK.centre });
    const standing = new Map<string, Placement>([
      ['a', 'full'],
      ['b', 'full'],
    ]);
    // 1 px Luft: bleibt
    expect(layoutSigns([a, sign('b', 301, 200)], [], standing).get('b')).toBe('full');
    // überdeckt: geht
    expect(layoutSigns([a, sign('b', 299, 200)], [], standing).get('b')).toBeNull();
    const hidden = new Map<string, Placement>([
      ['a', 'full'],
      ['b', null],
    ]);
    // 13 px Luft reichen dem verborgenen nicht, 14 px schon
    expect(layoutSigns([a, sign('b', 313, 200)], [], hidden).get('b')).toBeNull();
    expect(layoutSigns([a, sign('b', 314, 200)], [], hidden).get('b')).toBe('full');
  });

  it('does not let a nearer newcomer of the same rank push a standing sign away', () => {
    const previous = new Map<string, Placement>([
      ['old', 'full'],
      ['new', null],
    ]);
    const result = layoutSigns([sign('old', 200, 200, { depth: 900 }), sign('new', 220, 200, { depth: 100 })], [], previous);
    expect([result.get('old'), result.get('new')]).toEqual(['full', null]);
  });

  it('changes at most once per threshold while a sign slides past another', () => {
    const fixed = sign('fixed', 200, 200, { rank: RANK.centre });
    let previous = new Map<string, Placement>();
    let changes = 0;
    let last: Placement | undefined;
    for (let x = 400; x >= 0; x -= 1) {
      previous = layoutSigns([fixed, sign('moving', x, 200)], [], previous);
      const now = previous.get('moving');
      if (last !== undefined && now !== last) {
        changes += 1;
      }
      last = now;
    }
    // Einmal verborgen (Berührung von rechts), einmal zurück (14 px Luft links)
    expect(changes).toBe(2);
  });

  it('tries the small sign before leaving a stop out', () => {
    const wide = sign('wide', 200, 200, { rank: RANK.centre });
    const stop = sign('stop', 280, 220, { rank: RANK.stop, small: DOT });
    expect(layoutSigns([wide, stop], []).get('stop')).toBe('small');
    expect(layoutSigns([wide, sign('stop', 200, 190, { rank: RANK.stop, small: DOT })], []).get('stop')).toBeNull();
    expect(layoutSigns([sign('far', 600, 600, { rank: RANK.stop, full: null, small: DOT })], []).get('far')).toBe('small');
  });

  it('returns from the small sign to the wide one only with more air', () => {
    const wide = sign('wide', 200, 200, { rank: RANK.centre });
    const previous = new Map<string, Placement>([
      ['wide', 'full'],
      ['stop', 'small'],
    ]);
    expect(layoutSigns([wide, sign('stop', 310, 200, { rank: RANK.stop, small: DOT })], [], previous).get('stop')).toBe('small');
    expect(layoutSigns([wide, sign('stop', 314, 200, { rank: RANK.stop, small: DOT })], [], previous).get('stop')).toBe('full');
  });

  it('never hides the focused sign', () => {
    const result = layoutSigns([sign('high', 200, 200, { rank: RANK.own }), sign('focus', 210, 200, { rank: RANK.playground, pinned: true })], [{ left: 0, top: 0, right: 500, bottom: 500 }]);
    expect(result.get('focus')).toBe('full');
    expect(result.get('high')).toBeNull();
  });

  it('leaves out signs outside the stage, so they come back as new', () => {
    const result = layoutSigns([sign('out', -200, 200), sign('in', 200, 200)], [], new Map(), { stage: { width: 800, height: 600 } });
    expect(result.has('out')).toBe(false);
    expect(result.get('in')).toBe('full');
  });
});

describe('largestFreeRect', () => {
  it('is the whole stage without panels', () => {
    expect(largestFreeRect({ width: 800, height: 600 }, [])).toEqual({ left: 0, top: 0, right: 800, bottom: 600 });
  });

  it('finds the part right of the card and above the values (desktop)', () => {
    const free = largestFreeRect({ width: 1280, height: 800 }, [
      { left: 16, top: 16, right: 392, bottom: 500 },
      { left: 170, top: 680, right: 1110, bottom: 766 },
      { left: 1000, top: 16, right: 1264, bottom: 60 },
    ]);
    expect(free).toEqual({ left: 392, top: 60, right: 1280, bottom: 680 });
  });

  it('finds the part between head and sheet (phone)', () => {
    const free = largestFreeRect({ width: 390, height: 844 }, [
      { left: 10, top: 10, right: 380, bottom: 70 },
      { left: 0, top: 470, right: 390, bottom: 844 },
    ]);
    expect(free).toEqual({ left: 0, top: 70, right: 390, bottom: 470 });
  });

  it('ignores panels outside the stage', () => {
    expect(largestFreeRect({ width: 100, height: 100 }, [{ left: 200, top: 0, right: 300, bottom: 50 }])).toEqual({ left: 0, top: 0, right: 100, bottom: 100 });
  });
});
