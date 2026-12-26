import { describe, expect, it } from 'vitest';
import { crowdLimit, hiddenUnder, largestFreeRect, layoutSigns, RANK, tooClose, type Placement, type SignRequest } from './signLayout';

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

describe('edge of the stage', () => {
  const stage = { width: 400, height: 300 };

  it('lets a sign in only when it is whole and keeps it until it is gone', () => {
    const half = sign('a', 2, 100);
    expect(layoutSigns([half], [], new Map(), { stage }).get('a')).toBeNull();
    expect(layoutSigns([half], [], new Map<string, Placement>([['a', 'full']]), { stage }).get('a')).toBe('full');
    expect(layoutSigns([sign('a', -500, 100)], [], new Map<string, Placement>([['a', 'full']]), { stage }).has('a')).toBe(false);
  });
});

describe('waiting signs', () => {
  it('keeps the place of a hidden higher rank free of new lower ranks', () => {
    // b wartet neben a (noch keine 14 px Luft); c stünde auf dem Platz von b und müsste gleich wieder gehen
    const a = sign('a', 100, 100, { rank: RANK.centre });
    const b = sign('b', 210, 100, { rank: RANK.town });
    const c = sign('c', 260, 100, { rank: RANK.stop });
    const before = new Map<string, Placement>([['a', 'full'], ['b', null]]);
    const result = layoutSigns([a, b, c], [], before);
    expect(result.get('b')).toBeNull();
    expect(result.get('c')).toBeNull();
    // Stand c schon, bleibt es, bis b wirklich zurück ist
    expect(layoutSigns([a, b, c], [], new Map([...before, ['c', 'full']])).get('c')).toBe('full');
  });
});

describe('crowd limit', () => {
  const row = (rank: number, count: number, y: number) => Array.from({ length: count }, (_, index) => sign(`${rank}-${index}`, 100 + index * 150, y, { rank }));

  it('lets low ranks in only while the overview is not full', () => {
    const result = layoutSigns([...row(RANK.town, 3, 100), ...row(RANK.stop, 5, 200)], [], new Map(), { crowd: { from: RANK.stop, max: 5 } });
    expect([...result.values()].filter((placement) => placement !== null)).toHaveLength(5);
    expect(result.get('8-1')).toBe('full');
    expect(result.get('8-2')).toBeNull();
  });

  it('never limits higher ranks or the focused sign', () => {
    const signs = [...row(RANK.town, 4, 100), sign('stop', 100, 300, { rank: RANK.stop }), sign('focus', 400, 300, { rank: RANK.playground, pinned: true })];
    const result = layoutSigns(signs, [], new Map(), { crowd: { from: RANK.stop, max: 2 } });
    expect([...result].filter(([, placement]) => placement !== null).map(([key]) => key)).toEqual(['focus', '5-0', '5-1', '5-2', '5-3']);
  });

  it('keeps a standing low rank while the camera moves and drops it at rest', () => {
    const signs = [...row(RANK.town, 2, 100), sign('stand', 100, 300, { rank: RANK.stop }), sign('new', 400, 300, { rank: RANK.stop })];
    const result = layoutSigns(signs, [], new Map<string, Placement>([['stand', 'full']]), { crowd: { from: RANK.stop, max: 2, moving: true } });
    expect(result.get('stand')).toBe('full');
    expect(result.get('new')).toBeNull();
    expect(layoutSigns(signs, [], result, { crowd: { from: RANK.stop, max: 2 } }).get('stand')).toBeNull();
  });

  it('still shows the small sign of a low rank when the overview is full', () => {
    const signs = [...row(RANK.town, 2, 100), sign('stop', 100, 300, { rank: RANK.stop, small: DOT })];
    expect(layoutSigns(signs, [], new Map(), { crowd: { from: RANK.stop, max: 2 } }).get('stop')).toBe('small');
  });

  it('allows about twelve signs on a desktop and six on a phone', () => {
    expect(crowdLimit(1280, 800)).toBe(12);
    expect(crowdLimit(1920, 1080)).toBe(12);
    expect(crowdLimit(390, 844)).toBe(6);
    expect(crowdLimit(844, 390)).toBe(6);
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

describe('hiddenUnder', () => {
  const box = { w: 40, h: 20, ox: -20, oy: -10 };
  const sign = (key: string, sx: number, sy: number, pinned = false): SignRequest => ({ key, rank: RANK.stop, sx, sy, depth: 1, full: box, small: null, pinned });
  const menu = { left: 100, top: 0, right: 340, bottom: 280 };

  it('hides the signs under an open menu and leaves the others where they are', () => {
    const signs = [sign('under', 200, 100), sign('touching', 363, 100), sign('beside', 380, 200)];
    const before = layoutSigns(signs, []);
    expect([...before.values()]).toEqual(['full', 'full', 'full']);
    // Das Menü zählt nicht als gesperrte Fläche: Die Rechnung bleibt, wie sie war
    expect(layoutSigns(signs, [], before)).toEqual(before);
    expect([...hiddenUnder(signs, before, [menu])]).toEqual(['under', 'touching']);
    expect(hiddenUnder(signs, before, [])).toEqual(new Set());
  });

  it('keeps a sign with the focus and ignores signs that do not stand', () => {
    const signs = [sign('focus', 200, 100, true), sign('gone', 200, 200)];
    const placements = new Map<string, Placement>([
      ['focus', 'full'],
      ['gone', null],
    ]);
    expect(hiddenUnder(signs, placements, [menu])).toEqual(new Set());
  });
});
