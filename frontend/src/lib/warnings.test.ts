// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FIXTURE_NOW } from '../test/api';
import { frostItem, severeItem, staleBlock, warningItem, warningsBlock } from '../test/warnings';
import { asOutdated } from './freshness';
import { announcement, bandLine, UNAVAILABLE, warningView } from './warnings';
import type { LiveResponse } from '../api/types';

const NOW = FIXTURE_NOW.getTime();

describe('warningView', () => {
  it('says "keine Warnung" only after a fresh fetch without one', () => {
    const view = warningView(warningsBlock(), NOW);

    expect(view.state).toBe('none');
    expect(view.text).toBe('Keine amtliche Wetterwarnung für Schwabmünchen. Stand 18:15 Uhr.');
    expect(view.top).toBeNull();
    expect(view.prominent).toBe(false);
  });

  it('is unknown without the block, as in an answer from an old cache', () => {
    const view = warningView(undefined, NOW);

    expect(view.state).toBe('unknown');
    expect(view.text).toBe(UNAVAILABLE);
    expect(view.items).toEqual([]);
    expect(view.url).toBe('https://www.dwd.de/warnungen');
  });

  it('shows one warning', () => {
    const view = warningView(warningsBlock([warningItem()]), NOW);

    expect(view.state).toBe('active');
    expect(view.top?.headline).toBe('Amtliche WARNUNG vor WINDBÖEN');
    expect(view.more).toBe(0);
    expect(view.prominent).toBe(false);
    expect(view.text).toBe('Eine amtliche Wetterwarnung für Schwabmünchen. Stand 18:15 Uhr.');
    expect(bandLine(view)).toBe('Stufe 1 von 4 · bis Mittwoch 04:00 Uhr');
    expect(announcement(view)).toBe('Amtliche WARNUNG vor WINDBÖEN');
  });

  it('puts the highest level first and counts the others', () => {
    const view = warningView(warningsBlock([severeItem(), warningItem(), frostItem()]), NOW);

    expect(view.top?.level).toBe(3);
    expect(view.more).toBe(2);
    expect(view.prominent).toBe(true);
    expect(bandLine(view)).toBe('Stufe 3 von 4 · bis Mittwoch 04:00 Uhr · und 2 weitere');
    expect(announcement(view)).toBe('Amtliche UNWETTERWARNUNG vor ORKANARTIGEN BÖEN und 2 weitere');
  });

  it('says from when for a warning that begins later', () => {
    const view = warningView(warningsBlock([warningItem({ upcoming: true, start: '2026-12-22T23:00:00+00:00', period: 'ab Mittwoch 00:00 Uhr' })]), NOW);

    expect(bandLine(view)).toBe('Stufe 1 von 4 · ab Mittwoch 00:00 Uhr');
  });

  it('drops a warning that has run out by the clock of the browser, whatever the answer says', () => {
    const block = warningsBlock([severeItem({ expires: '2026-12-22T17:16:00+00:00' }), warningItem(), frostItem()]);
    const view = warningView(block, NOW);

    expect(view.items.map((item) => item.event)).toEqual(['WINDBÖEN', 'FROST']);
    expect(view.prominent).toBe(false);
    expect(view.text).toBe('2 amtliche Wetterwarnungen für Schwabmünchen. Stand 18:15 Uhr.');
    expect(warningView(warningsBlock([severeItem({ expires: '2026-12-22T17:16:00+00:00' }), warningItem()]), NOW).text).toBe(
      'Eine amtliche Wetterwarnung für Schwabmünchen. Stand 18:15 Uhr.',
    );
    // A warning without an end or with an unreadable one stays
    expect(warningView(warningsBlock([warningItem({ expires: null }), frostItem({ expires: 'irgendwann' })]), NOW).items).toHaveLength(2);
  });

  it('does not know once every warning of the answer has run out', () => {
    const view = warningView(warningsBlock([warningItem({ expires: '2026-12-22T17:16:00+00:00' })]), NOW);

    expect(view.state).toBe('unknown');
    expect(view.top).toBeNull();
    expect(view.text).not.toMatch(/keine/i);
  });

  it('never says "keine Warnung" on a stale source', () => {
    const empty = warningView(staleBlock(), NOW);
    expect(empty.state).toBe('unknown');
    expect(empty.text).toBe(UNAVAILABLE);
    expect(empty.note).toBeNull();

    // A block that still claims "none" but is stale, or has never been fetched
    expect(warningView(warningsBlock([], { stale: true }), NOW).text).toBe(UNAVAILABLE);
    expect(warningView(warningsBlock([], { updatedAt: null }), NOW).text).toBe(UNAVAILABLE);
    expect(warningView(warningsBlock([], { state: 'unknown' }), NOW).state).toBe('unknown');
  });

  it('keeps warnings of an old fetch that still hold by their own time, with the note', () => {
    const view = warningView(staleBlock([severeItem()]), NOW);

    expect(view.state).toBe('unknown');
    expect(view.top?.level).toBe(3);
    expect(view.prominent).toBe(true);
    expect(view.text).toBe(UNAVAILABLE);
    expect(bandLine(view)).toBe('Stufe 3 von 4 · bis Mittwoch 04:00 Uhr · Gerade nicht abrufbar, letzter Stand 18:15 Uhr.');
    // Run out by its own time while the source hangs: gone
    expect(warningView(staleBlock([severeItem()]), Date.parse('2026-12-23T03:00:00+00:00')).top).toBeNull();
  });

  it('has no line and no announcement without a warning', () => {
    const view = warningView(warningsBlock(), NOW);

    expect(bandLine(view)).toBe('');
    expect(announcement(view)).toBe('');
  });
});

describe('an old answer', () => {
  const live = (warnings: LiveResponse['warnings']): LiveResponse => ({
    generatedAt: '2026-12-22T17:00:00+00:00',
    headline: { text: 'x', rule: 8, since: '' },
    values: [],
    trains: { updatedAt: null, stale: false, source: '', departures: [] },
    solar: { updatedAt: null, stale: false, source: '', pvKw: null, installedKwp: null, todayKwh: null, glow: null },
    charging: { updatedAt: null, stale: false, source: '', chargePoints: null, live: false, available: null, occupied: null, sites: [] },
    weather: {
      updatedAt: null,
      stale: false,
      source: '',
      temperature: null,
      weatherCode: null,
      cloudCover: null,
      precipitation: null,
      snowfall: null,
      snowing: null,
      snowDepth: null,
      windSpeed: null,
      windDirection: null,
      visibility: null,
      evening: [],
      sun: { elevation: 0, azimuth: 0, sunrise: null, sunset: null },
    },
    ...(warnings === undefined ? {} : { warnings }),
  });

  it('never says "keine Warnung"', () => {
    const outdated = asOutdated(live(warningsBlock()));

    expect(outdated.warnings?.state).toBe('unknown');
    expect(outdated.warnings?.stale).toBe(true);
    expect(JSON.stringify(outdated)).not.toMatch(/keine amtliche/i);
    expect(warningView(outdated.warnings, NOW).text).toBe(UNAVAILABLE);
  });

  it('keeps a warning that still holds and says how old the state is', () => {
    const outdated = asOutdated(live(warningsBlock([warningItem()])));

    expect(bandLine(warningView(outdated.warnings, NOW))).toBe('Stufe 1 von 4 · bis Mittwoch 04:00 Uhr · Gerade nicht abrufbar, letzter Stand 18:15 Uhr.');
    expect(asOutdated(live(warningsBlock([], { updatedAt: null }))).warnings?.staleNote).toBeNull();
    expect(asOutdated(live(undefined)).warnings).toBeUndefined();
  });
});

/** Relative Leuchtdichte und Kontrast nach WCAG 2.1 */
function luminance(hex: string): number {
  const channel = (index: number) => {
    const value = Number.parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(1) + 0.0722 * channel(2);
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

describe('colours of the band', () => {
  const css = readFileSync(join(__dirname, '..', 'styles', 'app.css'), 'utf8');
  const value = (pattern: RegExp): string => {
    const found = pattern.exec(css)?.[1];
    if (found === undefined) {
      throw new Error(`${pattern} fehlt in app.css`);
    }
    return found;
  };
  const panel = value(/--sg-panel:\s*(#[0-9a-f]{6})/i);

  it('have a contrast of at least 4.5:1 on the panel, for every level and without one', () => {
    const colours = [value(/\.warn-band\s*\{\s*--warn:\s*(#[0-9a-f]{6})/i), ...[1, 2, 3, 4].map((level) => value(new RegExp(`data-level='${level}'\\]\\s*\\{\\s*--warn:\\s*(#[0-9a-f]{6})`, 'i')))];

    expect(colours).toHaveLength(5);
    expect(new Set(colours).size).toBe(5);
    for (const colour of colours) {
      expect(contrast(colour, panel), colour).toBeGreaterThanOrEqual(4.5);
    }
    // Text on the band: ink and the soft second line
    expect(contrast(value(/--sg-panel-ink:\s*(#[0-9a-f]{6})/i), panel)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(value(/--sg-panel-soft:\s*(#[0-9a-f]{6})/i), panel)).toBeGreaterThanOrEqual(4.5);
  });
});
