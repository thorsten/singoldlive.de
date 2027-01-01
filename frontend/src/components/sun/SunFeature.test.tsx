import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SunWorkerLike } from '../../engine/shade/client';
import { daySlots, NIGHT, SHADE, SUN, TREES, type Spot, type SunState } from '../../engine/shade/day';
import type { SunRequest, SunResponse } from '../../engine/shade/worker';
import { barSpan, BAR_FROM, BAR_TO, sliderMinute, stateAt, SunFeature } from './SunFeature';

// 21.12.2026, 14:10 Uhr in Berlin
const NOW = new Date('2026-12-21T14:10:00+01:00');
const SPOT: Spot = { x: 12.5, y: 3, z: -40, normal: { x: 0, y: 1, z: 0 }, kind: 'ground' };

/** Selbst gebauter Tag: Zeiträume „Zustand von–bis“ (Uhrzeiten in Berlin), der Rest Nacht */
function slots(date: SunRequest['date'], spans: [SunState, string, string][]): { start: number; slots: Uint8Array } {
  const { start, count } = daySlots(date);
  const list = new Uint8Array(count).fill(NIGHT);
  const slot = (text: string) => (Number(text.split(':')[0]) * 60 + Number(text.split(':')[1])) / 5;
  for (const [state, from, to] of spans) {
    list.fill(state, slot(from), slot(to));
  }
  return { start, slots: list };
}

const WINTER: [SunState, string, string][] = [
  [SHADE, '8:10', '10:20'],
  [SUN, '10:20', '14:05'],
  [TREES, '14:05', '15:00'],
  [SHADE, '15:00', '16:20'],
];

function setup(answer: (request: SunRequest) => Omit<Extract<SunResponse, { ok: true }>, 'id' | 'ok'> | string = (request) => ({ ...slots(request.date, WINTER), edge: false, tiles: 9, loadMs: 12, computeMs: 1.5 })) {
  const sent: SunRequest[] = [];
  const worker: SunWorkerLike & { terminated: boolean } = {
    onmessage: null,
    terminated: false,
    terminate: () => (worker.terminated = true),
    postMessage: (request) => {
      sent.push(request);
      const result = answer(request);
      queueMicrotask(() => worker.onmessage?.({ data: typeof result === 'string' ? { id: request.id, ok: false, error: result } : { id: request.id, ok: true, ...result } } as MessageEvent<SunResponse>));
    },
  };
  const host = document.createElement('div');
  document.body.appendChild(host);
  const props = { now: NOW, bannerHost: host, onClose: vi.fn(), onBack: vi.fn(), onPreview: vi.fn(), onCentre: vi.fn(), createWorker: () => worker };
  return { sent, worker, host, props };
}

describe('Wann habe ich Sonne?', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('asks for the spot first and offers the centre of the picture for the keyboard', () => {
    const { props, sent } = setup();
    render(<SunFeature {...props} spot={null} backLabel="Zurück zum Haus" />);
    const card = screen.getByRole('region', { name: 'Wann habe ich Sonne?' });
    expect(within(card).getByText('Tippen Sie auf die Stelle.')).toBeInTheDocument();
    expect(card).not.toHaveTextContent('Erst die Stelle wählen');
    expect(card).toHaveTextContent('Mit der Tastatur: die Stadt verschieben, dann gilt die Bildmitte.');
    expect(card).toHaveTextContent('Bei freiem Himmel. Berechnet aus Gebäuden, Gelände und Bäumen, auf einige Minuten genau. Balkone, Zäune, Markisen und Bäume unter etwa 5,5 m kennt die Seite nicht.');
    expect(within(card).getByRole('link', { name: 'Was ist echt?' })).toHaveAttribute('href', '/methodik#sonne');
    fireEvent.click(within(card).getByRole('button', { name: 'Stelle in der Bildmitte wählen' }));
    expect(props.onCentre).toHaveBeenCalledTimes(1);
    fireEvent.click(within(card).getAllByRole('button', { name: 'Zurück zum Haus' })[0] as HTMLElement);
    expect(props.onBack).toHaveBeenCalled();
    // Ohne Stelle keine Rechnung, keine Vorschau
    expect(sent).toEqual([]);
    expect(props.onPreview).toHaveBeenLastCalledWith(null);
    expect(screen.queryByTestId('vorschau')).not.toBeInTheDocument();
  });

  it('puts one sentence first, then the bar, the slider and the days', async () => {
    const { props, sent } = setup();
    render(<SunFeature {...props} spot={SPOT} />);
    const card = screen.getByRole('region', { name: 'Wann habe ich Sonne?' });
    expect(within(card).getByTestId('sonnensatz')).toHaveTextContent('Rechne …');
    await waitFor(() => expect(within(card).getByTestId('sonnensatz')).toHaveTextContent('Heute Sonne von 10:20 bis 14:05 Uhr, zusammen 3 Stunden 45 Minuten. Dazu 55 Minuten hinter Bäumen.'));
    expect(sent[0]).toMatchObject({ spot: SPOT, date: { year: 2026, month: 12, day: 21 }, terrain: true, turned: {} });
    expect(card).toHaveTextContent('Stelle am Boden, Tippen wählt eine andere');
    const sentence = within(card).getByTestId('sonnensatz');
    expect(sentence).toHaveAttribute('data-tiles', '9');
    expect(sentence).toHaveAttribute('data-compute-ms', '1.5');

    // Balken: drei Zustände, verschieden in Form und Höhe, und als Text für Screenreader
    const bar = within(card).getByTestId('sonnenbalken');
    expect(bar).toHaveAccessibleName('Balken von 4 bis 22 Uhr. 8:10 bis 10:20 Uhr Schatten, 10:20 bis 14:05 Uhr Sonne, 14:05 bis 15:00 Uhr hinter Bäumen, 15:00 bis 16:20 Uhr Schatten');
    expect([...bar.querySelectorAll('[data-state]')].map((element) => element.getAttribute('data-state'))).toEqual(['shade', 'sun', 'trees', 'shade']);
    const sun = bar.querySelector('[data-state="sun"]');
    expect(sun).toHaveAttribute('x', String(10 * 60 + 20 - BAR_FROM));
    expect(sun).toHaveAttribute('width', '225');
    expect(sun).toHaveAttribute('height', '44');
    expect(bar.querySelector('[data-state="shade"]')).toHaveAttribute('height', '12');

    expect(within(card).getAllByRole('button', { pressed: true }).map((button) => button.textContent)).toEqual(['Heute']);
    expect(within(within(card).getByRole('group', { name: 'Welcher Tag' })).getAllByRole('button').map((button) => button.textContent)).toEqual(['Heute', '21. Juni', '21. Dezember', 'Tag wählen']);
    // Heute ohne Regler: der Regler steht auf jetzt, die Stadt bleibt bei jetzt
    expect(within(card).getByRole('slider', { name: 'Licht und Schatten um' })).toHaveValue('850');
    expect(within(card).getByTestId('sonnenzeit')).toHaveTextContent('14:10 Uhr: hinter Bäumen');
    expect(props.onPreview).toHaveBeenLastCalledWith(null);
    expect(screen.queryByTestId('vorschau')).not.toBeInTheDocument();

    // Zeiten einzeln, jeder Zustand als Wort
    expect(within(within(card).getByTestId('sonnenzeiten')).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      '8:10 bis 10:20 Uhr: Schatten',
      '10:20 bis 14:05 Uhr: Sonne',
      '14:05 bis 15:00 Uhr: hinter Bäumen',
      '15:00 bis 16:20 Uhr: Schatten',
    ]);
    expect(within(card).queryByTestId('stadtrand')).not.toBeInTheDocument();
  });

  it('previews light and shadow with the slider and returns to now', async () => {
    const { props, host } = setup();
    render(<SunFeature {...props} spot={SPOT} />);
    const card = screen.getByRole('region', { name: 'Wann habe ich Sonne?' });
    const slider = await within(card).findByRole('slider', { name: 'Licht und Schatten um' });
    fireEvent.change(slider, { target: { value: '660' } });
    expect(props.onPreview).toHaveBeenLastCalledWith(new Date('2026-12-21T11:00:00+01:00'));
    expect(slider).toHaveAttribute('aria-valuetext', '11:00 Uhr, Sonne');
    const banner = within(host).getByTestId('vorschau');
    expect(banner).toHaveTextContent('Vorschau: 21. Dezember, 11:00 Uhr');
    expect(banner).toHaveAttribute('role', 'status');
    fireEvent.click(within(banner).getByRole('button', { name: 'Zurück zu jetzt' }));
    expect(props.onPreview).toHaveBeenLastCalledWith(null);
    expect(within(host).queryByTestId('vorschau')).not.toBeInTheDocument();
    expect(slider).toHaveValue('850');
  });

  it('computes other days, in summer time too, and keeps the time of the slider', async () => {
    const { props, sent, host } = setup((request) => ({ ...slots(request.date, request.date.month === 6 ? [[SUN, '5:25', '21:15']] : WINTER), edge: request.date.month === 6, tiles: 9, loadMs: 1, computeMs: 1 }));
    render(<SunFeature {...props} spot={SPOT} />);
    const card = screen.getByRole('region', { name: 'Wann habe ich Sonne?' });
    await within(card).findByRole('slider');
    fireEvent.click(within(card).getByRole('button', { name: '21. Juni' }));
    await waitFor(() => expect(within(card).getByTestId('sonnensatz')).toHaveTextContent('Am 21. Juni Sonne von 5:25 bis 21:15 Uhr, zusammen 15 Stunden 50 Minuten.'));
    expect(sent[1]?.date).toEqual({ year: 2026, month: 6, day: 21 });
    // Der andere Tag zeigt sein Licht sofort, zur Uhrzeit des Reglers: 14:10 Uhr Sommerzeit
    expect(props.onPreview).toHaveBeenLastCalledWith(new Date('2026-06-21T14:10:00+02:00'));
    expect(within(host).getByTestId('vorschau')).toHaveTextContent('Vorschau: 21. Juni, 14:10 Uhr');
    expect(within(card).getByTestId('stadtrand')).toHaveTextContent('Am Rand der Stadt: Was dahinter steht, kennt die Seite nicht.');

    fireEvent.click(within(card).getByRole('button', { name: '21. Dezember' }));
    await waitFor(() => expect(within(card).getByTestId('sonnensatz')).toHaveTextContent('Am 21. Dezember Sonne von 10:20'));
    fireEvent.click(within(card).getByRole('button', { name: 'Tag wählen' }));
    fireEvent.change(within(card).getByLabelText('Datum'), { target: { value: '2027-03-28' } });
    await waitFor(() => expect(sent[sent.length - 1]?.date).toEqual({ year: 2027, month: 3, day: 28 }));
    await waitFor(() => expect(within(card).getByTestId('sonnensatz')).toHaveTextContent('Am 28. März Sonne'));
    expect(props.onPreview).toHaveBeenLastCalledWith(new Date('2027-03-28T14:10:00+02:00'));
    // Ein leeres Datum ändert nichts
    fireEvent.change(within(card).getByLabelText('Datum'), { target: { value: '' } });
    expect(within(card).getByLabelText('Datum')).toHaveValue('2027-03-28');
    // Zurück auf heute: die Uhrzeit des Reglers bleibt, also weiter Vorschau
    fireEvent.click(within(card).getByRole('button', { name: 'Heute' }));
    expect(props.onPreview).toHaveBeenLastCalledWith(new Date('2026-12-21T14:10:00+01:00'));
  });

  it('says so when there is no sun, when the day cannot be computed, and computes again for another spot', async () => {
    let fail = true;
    const { props, sent } = setup((request) => (fail ? 'HTTP 404' : { ...slots(request.date, [[SHADE, '8:10', '16:20']]), edge: false, tiles: 3, loadMs: 1, computeMs: 1 }));
    const { rerender } = render(<SunFeature {...props} spot={SPOT} onBack={null} />);
    const card = screen.getByRole('region', { name: 'Wann habe ich Sonne?' });
    await waitFor(() => expect(within(card).getByTestId('sonnensatz')).toHaveTextContent('Die Rechnung ist gerade nicht möglich. Bitte später noch einmal versuchen.'));
    expect(within(card).queryByTestId('sonnenbalken')).not.toBeInTheDocument();
    expect(within(card).queryByRole('button', { name: 'Zurück' })).not.toBeInTheDocument();
    fail = false;
    const wall: Spot = { ...SPOT, x: 14, kind: 'wall', normal: { x: 0, y: 0, z: 1 } };
    rerender(<SunFeature {...props} spot={wall} onBack={null} />);
    await waitFor(() => expect(within(card).getByTestId('sonnensatz')).toHaveTextContent('Heute keine direkte Sonne an dieser Stelle.'));
    expect(card).toHaveTextContent('Stelle an einer Wand');
    expect(sent).toHaveLength(2);
  });

  it('sends the turned roof of the remembered house and ends worker and preview when it closes', async () => {
    // Einstellungen stehen im selben Eintrag wie die Adresse (search/house.ts)
    window.localStorage.setItem('singoldlive-home', JSON.stringify({ street: 'Weg', number: '1', x: 0, z: 0, buildings: [{ set: 'osm', i: 0, j: -1, index: 7 }], sources: ['osm'], solar: 0, roofTurned: true }));
    const { props, sent, worker } = setup();
    const { unmount } = render(<SunFeature {...props} spot={SPOT} />);
    await screen.findByRole('slider');
    expect(sent[0]?.turned).toEqual({ '0,-1': [7] });
    act(() => unmount());
    expect(worker.terminated).toBe(true);
    expect(props.onPreview).toHaveBeenLastCalledWith(null);
  });
});

describe('helpers of the sun card', () => {
  it('keeps the slider inside 4 to 22 o’clock on five-minute steps', () => {
    expect(sliderMinute(NOW)).toBe(850);
    expect(sliderMinute(new Date('2026-12-21T14:13:00+01:00'))).toBe(850);
    expect(sliderMinute(new Date('2026-12-21T02:00:00+01:00'))).toBe(BAR_FROM);
    expect(sliderMinute(new Date('2026-12-21T23:30:00+01:00'))).toBe(BAR_TO - 5);
  });

  it('reads the state at a wall-clock minute', () => {
    const date = { year: 2026, month: 12, day: 21 };
    const day = slots(date, WINTER);
    expect(stateAt(day, date, 10 * 60 + 15)).toBe(SHADE);
    expect(stateAt(day, date, 10 * 60 + 20)).toBe(SUN);
    expect(stateAt(day, date, 14 * 60 + 5)).toBe(TREES);
    expect(stateAt(day, date, 3 * 60)).toBe(NIGHT);
    expect(stateAt({ start: day.start, slots: new Uint8Array(0) }, date, 600)).toBe(NIGHT);
  });

  it('places periods in the bar and clips them to its hours', () => {
    const period = (start: string, end: string) => ({ state: SUN, from: 0, to: 1, start, end, minutes: 5 }) as const;
    expect(barSpan(period('10:20', '14:05'), false)).toEqual({ x: 380, width: 225 });
    expect(barSpan(period('3:00', '5:00'), false)).toEqual({ x: 0, width: 60 });
    expect(barSpan(period('21:00', '0:00'), true)).toEqual({ x: 1020, width: 60 });
    expect(barSpan(period('0:00', '3:30'), false)).toBeNull();
    expect(barSpan(period('22:30', '0:00'), true)).toBeNull();
  });
});
