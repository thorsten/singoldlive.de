import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import type { LiveResponse } from '../api/types';
import { fixture, mockApi } from '../test/api';
import { HomePage } from './HomePage';

function embed(data: unknown) {
  const script = document.createElement('script');
  script.type = 'application/json';
  script.id = 'live-data';
  script.textContent = JSON.stringify(data);
  document.body.append(script);
}

describe('HomePage', () => {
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
