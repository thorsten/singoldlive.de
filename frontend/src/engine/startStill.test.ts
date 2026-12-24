import { describe, expect, it } from 'vitest';
import { coverDone, COVER_MAX_MS, stillFit, stillTone, STILLS } from './startStill';

describe('stillFit', () => {
  it('lays the wide still over the desktop start view: as high as the stage, sides cut', () => {
    const fit = stillFit(1280, 800);
    expect(fit.src).toBe(STILLS.wide.src);
    expect(fit.height).toBeCloseTo(800, 6);
    expect(fit.width).toBeCloseTo((800 * 1600) / 680, 6);
    expect(fit.exact).toBe(true);
    // Genau das Format des Bilds
    expect(stillFit(1600, 680)).toMatchObject({ width: 1600, height: 680, exact: true });
    expect(stillFit(1920, 1080).exact).toBe(true);
  });

  it('lays the tall still over the phone start view', () => {
    const fit = stillFit(412, 823);
    expect(fit.src).toBe(STILLS.tall.src);
    expect(fit.height).toBeCloseTo(823, 6);
    expect(fit.width).toBeGreaterThan(412);
    expect(fit.exact).toBe(true);
    expect(stillFit(360, 780).exact).toBe(true);
    // Breiteres Telefon oder Tablet hochkant: Die Kamera steht näher, das Bild wird größer und deckt weiter
    const tablet = stillFit(768, 1024);
    expect(tablet.src).toBe(STILLS.tall.src);
    expect(tablet.height).toBeGreaterThan(1024);
    expect(tablet.width).toBeGreaterThanOrEqual(768);
    expect(tablet.exact).toBe(true);
  });

  it('enlarges the still where it would leave a strip empty', () => {
    // Fast quadratisches Fenster: Die Kamera rückt weg, das Bild wäre niedriger als die Bühne
    const square = stillFit(1000, 1000);
    expect(square.src).toBe(STILLS.wide.src);
    expect(square.height).toBeCloseTo(1000, 6);
    expect(square.exact).toBe(false);
    // Sehr breites Fenster: breiter als das Bild
    const wide = stillFit(3000, 1000);
    expect(wide.width).toBeCloseTo(3000, 6);
    expect(wide.exact).toBe(false);
    expect(stillFit(0, 0).width).toBeGreaterThan(0);
  });
});

describe('stillTone', () => {
  const clear = { clouds: 0, snowCover: false };

  it('leaves the summer picture alone by day', () => {
    expect(stillTone(58, clear)).toBe('none');
    // Wintermittag, klar: Die Sonne steht 18 Grad hoch, die Stadt ist fast so hell wie im Sommer
    expect(stillTone(18, clear)).toBe('none');
  });

  it('darkens at night, under clouds with a low sun and takes the colour out under snow', () => {
    expect(stillTone(-20, clear)).toBe('brightness(0.40) saturate(0.50)');
    // 24.12., 15:42 Uhr, bedeckt mit Schneefall: Die Sonne steht 4 Grad hoch, die Stadt ist fast so dunkel wie nachts
    expect(stillTone(4, { clouds: 1, snowCover: true })).toBe('brightness(0.61) saturate(0.11)');
    expect(stillTone(4, clear)).toBe('brightness(0.58) saturate(0.65)');
    // Mittag mit Schneedecke unter Wolken
    expect(stillTone(18, { clouds: 1, snowCover: true })).toBe('brightness(0.98) saturate(0.16)');
    expect(stillTone(58, { clouds: 0, snowCover: true })).toBe('brightness(1.08) saturate(0.20)');
  });
});

describe('coverDone', () => {
  const waiting = { ready: false, moved: false, have: 0, total: 17 };

  it('goes as soon as all tiles in the picture are drawn or the view moves', () => {
    expect(coverDone(500, waiting)).toBe(false);
    expect(coverDone(500, { ...waiting, ready: true })).toBe(true);
    expect(coverDone(500, { ...waiting, moved: true })).toBe(true);
  });

  it('goes after four seconds, but never over an empty picture', () => {
    expect(coverDone(COVER_MAX_MS - 1, { ...waiting, have: 16 })).toBe(false);
    expect(coverDone(COVER_MAX_MS, { ...waiting, have: 9 })).toBe(true);
    expect(coverDone(COVER_MAX_MS, { ...waiting, have: 8 })).toBe(false);
    expect(coverDone(60_000, waiting)).toBe(false);
    // Noch kein Plan: nichts bekannt, also bleibt das Bild
    expect(coverDone(60_000, { ...waiting, total: 0 })).toBe(false);
  });
});
