// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  chosenHouse,
  contextRows,
  emailError,
  fitSize,
  formEntries,
  mailtoHref,
  messageError,
  openReport,
  readAnswer,
  readView,
  REPORT_EVENT,
  setChosenHouse,
  viewText,
  type Environment,
  type ReportDraft,
} from './report';

const ENV: Environment = {
  build: 'abc123',
  view: { x: 1234.4, z: -567.8, distance: 612.3, azimuth: 43.6 },
  screen: { width: 1440, height: 900, ratio: 2 },
  browser: 'Mozilla/5.0 (Test)\nZweite Zeile',
  quality: { level: 'medium', fixed: false },
  now: new Date('2026-12-25T10:00:00Z'),
};

const DRAFT: ReportDraft = {
  message: '  Die Haltestelle steht falsch.  ',
  name: '',
  email: '',
  about: '',
  address: null,
  context: [],
  token: '1766656800.abc',
  trap: '',
};

describe('report', () => {
  afterEach(() => setChosenHouse(null));

  it('rounds the view to 100 m unless the address may go along', () => {
    expect(viewText(ENV.view!, false)).toBe('x 1.200 m, z -600 m, Abstand 600 m, Blick nach 40° (auf 100 m gerundet)');
    expect(viewText(ENV.view!, true)).toBe('x 1.234 m, z -568 m, Abstand 612 m, Blick nach 44° (auf den Meter genau)');
    expect(viewText({ x: -20, z: 30, distance: null, azimuth: null }, false)).toBe('x 0 m, z 0 m (auf 100 m gerundet)');
    expect(viewText({ x: 0, z: 0, distance: null, azimuth: -90 }, true)).toContain('Blick nach 270°');
  });

  it('lists exactly what goes along, one line each', () => {
    const rows = contextRows(ENV, false);
    expect(rows.map((row) => [row.label, row.value])).toEqual([
      ['Version', 'abc123'],
      ['Blickpunkt', 'x 1.200 m, z -600 m, Abstand 600 m, Blick nach 40° (auf 100 m gerundet)'],
      ['Bildschirm', '1440 × 900 Pixel, Pixeldichte 2'],
      ['Browser', 'Mozilla/5.0 (Test) Zweite Zeile'],
      ['Qualitätsstufe', 'mittel (automatisch)'],
      ['Zeitpunkt', '25.12.2026, 11:00 Uhr'],
    ]);
    const bare = contextRows({ ...ENV, build: null, view: null, quality: null, browser: 'x'.repeat(300) }, false);
    expect(bare.map((row) => row.key)).toEqual(['version', 'view', 'screen', 'browser', 'time']);
    expect(bare[0]?.value).toBe('unbekannt');
    expect(bare[1]?.value).toBe('keine 3D-Ansicht');
    expect(bare[3]?.value).toHaveLength(200);
    expect(contextRows({ ...ENV, quality: { level: 'high', fixed: true } }, true)[4]?.value).toBe('hoch (von Hand)');
  });

  it('builds the form fields without empty optional ones', () => {
    expect(formEntries(DRAFT)).toEqual([
      ['message', 'Die Haltestelle steht falsch.'],
      ['token', '1766656800.abc'],
      ['website', ''],
    ]);
    const full = formEntries({
      ...DRAFT,
      name: 'Erika\nMustermann',
      email: ' erika@example.org ',
      about: 'Haltestelle Bahnhof',
      address: 'Musterstraße 1',
      context: contextRows(ENV, true).slice(0, 1),
    });
    expect(full).toContainEqual(['name', 'Erika Mustermann']);
    expect(full).toContainEqual(['email', 'erika@example.org']);
    expect(full).toContainEqual(['about', 'Haltestelle Bahnhof']);
    expect(full).toContainEqual(['address', 'Musterstraße 1']);
    expect(full).toContainEqual(['context_version', 'abc123']);
  });

  it('writes the same report as mailto', () => {
    const href = mailtoHref({ message: 'Das Dach\nist falsch.', about: 'Haus', address: 'Musterstraße 1', context: contextRows(ENV, false).slice(0, 1) });
    expect(href.startsWith('mailto:thorsten@singoldlive.de?subject=')).toBe(true);
    const url = new URL(href);
    expect(url.searchParams.get('subject')).toBe('[SingoldLive] Fehler: Das Dach ist falsch.');
    expect(url.searchParams.get('body')).toBe('Das Dach\nist falsch.\n\nBetrifft: Haus\nAdresse: Musterstraße 1\nVersion: abc123');
    expect(new URL(mailtoHref({ message: 'Kurz', about: '', address: null, context: [] })).searchParams.get('body')).toBe('Kurz');
  });

  it('checks message and e-mail like the server', () => {
    expect(messageError('   ')).toBe('Bitte beschreiben, was nicht stimmt.');
    expect(messageError('Zu kürzer')).toBe('Bitte mindestens 10 Zeichen.');
    expect(messageError('Genau zehn')).toBeNull();
    expect(messageError('ä'.repeat(2000))).toBeNull();
    expect(messageError('ä'.repeat(2001))).toBe('Bitte höchstens 2 000 Zeichen.');
    expect(emailError('')).toBeNull();
    expect(emailError('erika@example.org')).toBeNull();
    expect(emailError('erika at example')).toBe('Bitte eine gültige E-Mail-Adresse oder das Feld leer lassen.');
  });

  it('fits pictures into 2 000 px', () => {
    expect(fitSize(4000, 3000)).toEqual({ width: 2000, height: 1500 });
    expect(fitSize(1000, 3000)).toEqual({ width: 667, height: 2000 });
    expect(fitSize(800, 600)).toEqual({ width: 800, height: 600 });
    expect(fitSize(0, 0)).toEqual({ width: 1, height: 1 });
  });

  it('reads the answer of the server', () => {
    expect(readAnswer(200, { ok: true })).toEqual({ kind: 'sent' });
    expect(readAnswer(422, { errors: { message: 'Bitte mindestens 10 Zeichen.', broken: 3 } })).toEqual({ kind: 'invalid', errors: { message: 'Bitte mindestens 10 Zeichen.' } });
    expect(readAnswer(400, { error: 'Zu lange offen.', token: 'neu' })).toEqual({ kind: 'failed', message: 'Zu lange offen.', token: 'neu' });
    expect(readAnswer(502, null)).toEqual({ kind: 'failed', message: 'Die Meldung ließ sich gerade nicht verschicken.', token: null });
    expect(readAnswer(200, { ok: false, errors: {} })).toEqual({ kind: 'failed', message: 'Die Meldung ließ sich gerade nicht verschicken.', token: null });
  });

  it('reads the camera from the canvas of the city', () => {
    expect(readView()).toBeNull();
    const canvas = document.createElement('canvas');
    canvas.dataset['target'] = 'x y';
    document.body.append(canvas);
    expect(readView()).toBeNull();
    canvas.dataset['target'] = '12.5 -40.0';
    expect(readView()).toEqual({ x: 12.5, z: -40, distance: null, azimuth: null });
    canvas.dataset['distance'] = '600.0';
    canvas.dataset['azimuth'] = 'kaputt';
    expect(readView()).toEqual({ x: 12.5, z: -40, distance: 600, azimuth: null });
    canvas.remove();
  });

  it('opens the form by an event and remembers the chosen house', () => {
    const listener = vi.fn();
    window.addEventListener(REPORT_EVENT, listener);
    openReport({ about: 'Haus' });
    openReport();
    window.removeEventListener(REPORT_EVENT, listener);
    expect((listener.mock.calls[0]?.[0] as CustomEvent).detail).toEqual({ about: 'Haus' });
    expect((listener.mock.calls[1]?.[0] as CustomEvent).detail).toEqual({});

    expect(chosenHouse()).toBeNull();
    setChosenHouse({ address: 'Musterstraße 1' });
    expect(chosenHouse()).toEqual({ address: 'Musterstraße 1' });
  });
});
