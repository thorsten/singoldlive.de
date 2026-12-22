import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LiveResponse } from '../api/types';
import { FIXTURE_NOW as NOW, fixture, fixtureClock, mockApi } from '../test/api';
import { HomePage } from './HomePage';

function embed(data: unknown) {
  const script = document.createElement('script');
  script.type = 'application/json';
  script.id = 'live-data';
  script.textContent = JSON.stringify(data);
  document.body.append(script);
}

describe('HomePage', () => {
  beforeEach(() => {
    fixtureClock();
  });

  afterEach(() => {
    document.getElementById('live-data')?.remove();
  });

  it('shows headline, four values, trains, charging sites and events', async () => {
    mockApi();
    render(<HomePage />);

    expect(await screen.findByRole('heading', { level: 1, name: 'Es schneit in Schwabmünchen.' })).toBeInTheDocument();
    const values = screen.getAllByRole('term').map((term) => term.textContent);
    expect(values).toEqual(['Bahnhof', 'Dächer', 'Ladesäulen', 'Himmel']);
    expect(screen.getByText('1 von 4 frei')).toBeInTheDocument();

    const trains = screen.getByRole('region', { name: 'Nächste Züge' });
    expect(within(trains).getAllByRole('row')).toHaveLength(5);
    expect(within(trains).getByText('RE nach Kempten(Allgäu)Hbf')).toBeInTheDocument();
    expect(within(trains).getByText('+7 min, 19:33')).toHaveClass('text-problem');
    expect(within(trains).getAllByText('pünktlich').length).toBeGreaterThan(0);

    const charging = screen.getByRole('region', { name: 'Ladesäulen' });
    expect(within(charging).getByText('Musterstraße 1:')).toBeInTheDocument();
    expect(within(charging).getAllByText('kein Status')).toHaveLength(2);

    const events = screen.getByRole('region', { name: 'Gerade passiert' });
    expect(await within(events).findByText('Der RE 19:26 nach Kempten ist sieben Minuten zu spät.')).toBeInTheDocument();
  });

  it('keeps the search behind the magnifier on a phone and focuses the field when it opens', async () => {
    mockApi();
    render(<HomePage />);

    const field = screen.getByLabelText('Adresse suchen');
    expect(field).toHaveClass('max-sm:hidden');
    await userEvent.click(screen.getByRole('button', { name: 'Suche öffnen' }));
    expect(field).not.toHaveClass('max-sm:hidden');
    expect(field).toHaveFocus();
    const close = screen.getByRole('button', { name: 'Suche schließen' });
    expect(close).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(close);
    expect(field).toHaveClass('max-sm:hidden');
  });

  it('explains a view with its source and returns to the whole town', async () => {
    mockApi();
    render(<HomePage />);

    await userEvent.click(await screen.findByRole('button', { name: 'Bahnhof zeigen' }));
    const card = screen.getByRole('region', { name: 'Ansicht Bahnhof' });
    expect(card).toHaveTextContent('Quelle: Singoldtakt (DB InfraGO AG, OpenBoards). Stand 19:13 Uhr.');
    expect(screen.getByRole('button', { name: 'Bahnhof zeigen' })).toHaveAttribute('aria-pressed', 'true');

    await userEvent.click(screen.getByRole('button', { name: 'Himmel zeigen' }));
    expect(screen.getByRole('region', { name: 'Ansicht Himmel' })).toHaveTextContent('Quelle: Open-Meteo.');

    await userEvent.click(screen.getByRole('button', { name: 'Ansicht schließen, ganze Stadt zeigen' }));
    expect(screen.queryByRole('region', { name: /^Ansicht/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Himmel zeigen' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('lists two trains of the same kind at the same minute without mixing them up', async () => {
    const live = fixture<LiveResponse>('/api/live');
    const first = live.trains.departures[0];
    if (first === undefined) {
      throw new Error('fixture without departures');
    }
    // Wie am 22.12.2026 um 19:06 Uhr: BRB nach Kaufbeuren und BRB nach Augsburg, selbe Minute
    const twin = { ...first, destination: 'Augsburg Hbf', direction: 'augsburg', platform: '2', track: 'east' as const };
    mockApi({ '/api/live': { ...live, trains: { ...live.trains, departures: [first, twin] } } });
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(<HomePage />);

    const trains = await screen.findByRole('region', { name: 'Nächste Züge' });
    expect(within(trains).getAllByRole('row')).toHaveLength(3);
    expect(within(trains).getByText('RE nach Augsburg Hbf')).toBeInTheDocument();
    expect(errors.mock.calls.filter((call) => String(call[0]).includes('same key'))).toEqual([]);
  });

  it('shows the text below the town while there is no 3D town', async () => {
    mockApi();
    render(<HomePage />);
    await screen.findByRole('region', { name: 'Nächste Züge' });
    // jsdom hat kein WebGL: Die Textfassung ist die einzige Stelle mit Zügen und Ladesäulen
    expect(screen.getByTestId('textfassung')).not.toHaveClass('sr-only');
  });

  it('marks an answer nobody replaced for more than five minutes as an old state', async () => {
    // Offline liefert der Service Worker die letzte Antwort; hier steht sie im ersten HTML, und es ist 20 Minuten später
    mockApi({ '/api/live': 503 });
    embed(fixture<LiveResponse>('/api/live'));
    vi.setSystemTime(new Date(NOW.getTime() + 20 * 60_000));
    render(<HomePage />);

    expect(screen.getByRole('heading', { level: 1, name: 'Keine neuen Daten. Stand vom 21.12., 19:15 Uhr.' })).toBeInTheDocument();
    // Die Werte bleiben stehen, als veraltet gekennzeichnet
    expect(screen.getByText('1 von 4 frei')).toHaveClass('text-panel-soft');
    expect(screen.getByText('19:26')).toHaveClass('text-panel-soft');
    const trains = screen.getByRole('region', { name: 'Nächste Züge' });
    expect(within(trains).getByText('Ohne aktuelle Daten fährt hier kein Zug.')).toBeInTheDocument();
    expect(within(trains).getByText('Keine aktuellen Daten, letzter Stand 21.12., 19:13 Uhr.')).toBeInTheDocument();
    expect(screen.queryByText('Es schneit in Schwabmünchen.')).not.toBeInTheDocument();
  });

  it('turns a current answer into an old state while the tab stays open', async () => {
    mockApi();
    render(<HomePage />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Es schneit in Schwabmünchen.' })).toBeInTheDocument();

    vi.setSystemTime(new Date(NOW.getTime() + 6 * 60_000));
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(await screen.findByRole('heading', { level: 1, name: 'Keine neuen Daten. Stand vom 21.12., 19:15 Uhr.' })).toBeInTheDocument();
  });

  it('starts from the data in the first HTML without asking the API for it', () => {
    const fetchMock = mockApi();
    embed(fixture<LiveResponse>('/api/live'));
    render(<HomePage />);

    expect(screen.getByRole('heading', { level: 1, name: 'Es schneit in Schwabmünchen.' })).toBeInTheDocument();
    expect(fetchMock.mock.calls.map((call) => String(call[0]))).not.toContain('/api/live');
  });

  it('says when data is stale', async () => {
    const live = fixture<LiveResponse>('/api/live');
    mockApi({
      '/api/live': {
        ...live,
        trains: { ...live.trains, stale: true, departures: [] },
        charging: { ...live.charging, stale: true, updatedAt: null },
      },
      '/api/events': { events: [] },
    });
    render(<HomePage />);

    const trains = await screen.findByRole('region', { name: 'Nächste Züge' });
    expect(within(trains).getByText('Keine aktuellen Daten, letzter Stand 21.12., 19:13 Uhr.')).toBeInTheDocument();
    expect(within(trains).getByText('Ohne aktuelle Daten fährt hier kein Zug.')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Ladesäulen' })).getByText('Keine aktuellen Daten.')).toBeInTheDocument();
    expect(await screen.findByText('Noch nichts passiert.')).toBeInTheDocument();
  });

  it('reports an unreachable API', async () => {
    mockApi({ '/api/live': 503, '/api/events': 503 });
    render(<HomePage />);

    expect(await screen.findByText('Die Live-Daten konnten nicht geladen werden.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Schwabmünchen, live' })).toBeInTheDocument();
  });

  it('shows an empty board', async () => {
    const live = fixture<LiveResponse>('/api/live');
    mockApi({ '/api/live': { ...live, trains: { ...live.trains, departures: [] }, charging: { ...live.charging, sites: [] } } });
    render(<HomePage />);

    expect(await screen.findByText('In den nächsten zwei Stunden fährt kein Zug.')).toBeInTheDocument();
    expect(screen.getByText('Keine Ladesäulen bekannt.')).toBeInTheDocument();
  });
});
