import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LiveResponse } from '../api/types';
import type { RadarResponse } from '../engine/radar';
import { altered, FIXTURE_NOW as NOW, fixture, fixtureClock, mockApi } from '../test/api';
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

    expect(await screen.findByRole('heading', { level: 1, name: /^Der nächste Zug nach Kempten kommt in neun Minuten\./ })).toBeInTheDocument();
    const values = screen.getAllByRole('term').map((term) => term.textContent);
    expect(values).toEqual(['Bahnhof', 'Dächer', 'Ladesäulen', 'Himmel']);
    expect(screen.getByText('25 von 73 frei')).toBeInTheDocument();

    const trains = screen.getByRole('region', { name: 'Nächste Züge' });
    expect(within(trains).getAllByRole('row')).toHaveLength(5);
    expect(within(trains).getByText('RE nach Kempten(Allgäu)Hbf')).toBeInTheDocument();
    expect(within(trains).getAllByText('pünktlich').length).toBeGreaterThan(0);

    const charging = screen.getByRole('region', { name: 'Ladesäulen' });
    expect(within(charging).getByText('Augsburger Str. 82:')).toBeInTheDocument();
    expect(within(charging).getAllByText('kein Status')).toHaveLength(1);

    const events = screen.getByRole('region', { name: 'Gerade passiert' });
    expect(await within(events).findByText('Sonnenuntergang um 16:25 Uhr.')).toBeInTheDocument();
  });

  it('shows a late train, an occupied site and the delay as an event', async () => {
    // Abgewandelte Antworten: Die echten kennen keinen verspäteten Zug und keinen belegten Standort
    mockApi(altered());
    render(<HomePage />);

    expect(await screen.findByRole('heading', { level: 1, name: /^Es schneit in Schwabmünchen\./ })).toBeInTheDocument();
    const trains = screen.getByRole('region', { name: 'Nächste Züge' });
    expect(within(trains).getByText('+7 min, 18:33')).toHaveClass('text-problem');
    expect(within(screen.getByRole('region', { name: 'Ladesäulen' })).getAllByText('belegt')).toHaveLength(1);
    const events = screen.getByRole('region', { name: 'Gerade passiert' });
    expect(await within(events).findByText('Der RE 18:26 nach Kempten ist sieben Minuten zu spät.')).toBeInTheDocument();
  });

  it('opens "Gerade passiert" with a tap on the headline, loads the events once and closes the same way', async () => {
    const fetchMock = mockApi();
    render(<HomePage />);
    await screen.findByRole('heading', { level: 1, name: /^Der nächste Zug nach Kempten kommt in neun Minuten\./ });

    const headline = screen.getByRole('button', { name: 'Gerade passiert zeigen' });
    expect(headline).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(headline);
    const card = screen.getByRole('region', { name: 'Ansicht Gerade passiert' });
    expect(headline).toHaveAttribute('aria-expanded', 'true');
    expect(within(card).getByRole('heading', { level: 2 })).toHaveTextContent('Gerade passiert');
    expect((await within(card).findAllByRole('listitem')).map((item) => item.textContent)).toEqual(['16:25Sonnenuntergang um 16:25 Uhr.', '08:05Sonnenaufgang um 08:05 Uhr.']);
    expect(within(card).getByRole('link', { name: 'Was ist echt?' })).toHaveAttribute('href', '/methodik');
    // Karte und Textfassung teilen sich einen Abruf
    expect(fetchMock.mock.calls.filter(([input]) => String(input) === '/api/events')).toHaveLength(1);

    await userEvent.click(headline);
    expect(screen.queryByRole('region', { name: 'Ansicht Gerade passiert' })).not.toBeInTheDocument();
    expect(headline).toHaveAttribute('aria-expanded', 'false');

    // Escape schließt wie bei jeder Karte
    await userEvent.click(headline);
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('region', { name: 'Ansicht Gerade passiert' })).not.toBeInTheDocument();
  });

  it('says so in the card when nothing has happened yet', async () => {
    mockApi({ '/api/events': { events: [] } });
    render(<HomePage />);

    await userEvent.click(await screen.findByRole('button', { name: 'Gerade passiert zeigen' }));
    expect(await within(screen.getByRole('region', { name: 'Ansicht Gerade passiert' })).findByText('Noch nichts passiert.')).toBeInTheDocument();
  });

  it('keeps the search behind the magnifier on a phone and focuses the field when it opens', async () => {
    mockApi();
    render(<HomePage />);

    const field = screen.getByLabelText('Adresse oder Ort suchen');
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
    expect(card).toHaveTextContent('Quelle: Singoldtakt (DB InfraGO AG, OpenBoards). Stand 18:15 Uhr.');
    expect(screen.getByRole('button', { name: 'Bahnhof zeigen' })).toHaveAttribute('aria-pressed', 'true');

    await userEvent.click(screen.getByRole('button', { name: 'Himmel zeigen' }));
    expect(screen.getByRole('region', { name: 'Ansicht Himmel' })).toHaveTextContent('Quelle: Open-Meteo.');

    await userEvent.click(screen.getByRole('button', { name: 'Ansicht schließen, ganze Stadt zeigen' }));
    expect(screen.queryByRole('region', { name: /^Ansicht/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Himmel zeigen' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('loads the radar grid only when somebody opens the sky and says when it has nothing', async () => {
    const fetchMock = mockApi();
    render(<HomePage />);

    await screen.findByRole('button', { name: 'Bahnhof zeigen' });
    const radarCalls = () => fetchMock.mock.calls.filter(([input]) => String(input) === '/api/radar').length;
    expect(radarCalls()).toBe(0);
    await userEvent.click(screen.getByRole('button', { name: 'Bahnhof zeigen' }));
    expect(radarCalls()).toBe(0);

    await userEvent.click(screen.getByRole('button', { name: 'Himmel zeigen' }));
    expect(await screen.findByText('Keine aktuellen Radardaten.')).toBeInTheDocument();
    expect(radarCalls()).toBe(1);
  });

  it('loads the radar grid without anybody asking when the radar reports rain, and shows the map in the sky view', async () => {
    const front = JSON.parse(readFileSync(join(__dirname, '..', '..', 'e2e', 'fixtures', 'radar-front.json'), 'utf8')) as RadarResponse;
    // Selbst gebaut in der Form des Blocks rain von /api/live (tests/Functional/Live/RadarTest.php)
    const rain: NonNullable<LiveResponse['rain']> = {
      updatedAt: '2026-12-22T17:15:00+00:00',
      stale: false,
      source: front.source,
      state: 'coming',
      kind: 'rain',
      startsAt: '2026-12-22T17:30:00+00:00',
      endsAt: null,
      mmH: 0,
      peakMmH: 12,
      text: 'Regen in etwa 15 Minuten, laut Radar auch noch um 20:15 Uhr.',
    };
    const fetchMock = mockApi({ '/api/live': { ...fixture<LiveResponse>('/api/live'), generatedAt: NOW.toISOString(), rain }, '/api/radar': front });
    render(<HomePage />);

    await waitFor(() => expect(fetchMock.mock.calls.some(([input]) => String(input) === '/api/radar')).toBe(true));
    await userEvent.click(await screen.findByRole('button', { name: 'Himmel zeigen' }));
    const view = screen.getByRole('region', { name: 'Ansicht Himmel' });
    expect(await within(view).findByRole('img', { name: /^Radarkarte, Messung, 18:15 Uhr, jetzt\./ })).toBeInTheDocument();
    expect(within(view).getByText(rain.text ?? '')).toBeInTheDocument();
    expect(within(view).getByRole('slider', { name: /Zeit der Radarkarte/ })).toHaveValue('6');
  });

  it('keeps quiet about a radar grid that cannot be loaded', async () => {
    mockApi({ '/api/radar': 500 });
    render(<HomePage />);

    await userEvent.click(await screen.findByRole('button', { name: 'Himmel zeigen' }));
    expect(await screen.findByText('Keine aktuellen Radardaten.')).toBeInTheDocument();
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

    expect(screen.getByRole('heading', { level: 1, name: 'Keine neuen Daten. Stand vom 22.12., 18:17 Uhr.' })).toBeInTheDocument();
    // Die Werte bleiben stehen, als veraltet gekennzeichnet
    expect(screen.getByText('25 von 73 frei')).toHaveClass('text-panel-soft');
    expect(screen.getByText('18:26')).toHaveClass('text-panel-soft');
    const trains = screen.getByRole('region', { name: 'Nächste Züge' });
    expect(within(trains).getByText('Ohne aktuelle Daten fährt hier kein Zug.')).toBeInTheDocument();
    expect(within(trains).getByText('Keine aktuellen Daten, letzter Stand 22.12., 18:15 Uhr.')).toBeInTheDocument();
    expect(screen.queryByText(/Der nächste Zug nach Kempten/)).not.toBeInTheDocument();
  });

  it('turns a current answer into an old state while the tab stays open', async () => {
    mockApi();
    render(<HomePage />);
    expect(await screen.findByRole('heading', { level: 1, name: /^Der nächste Zug nach Kempten kommt in neun Minuten\./ })).toBeInTheDocument();

    vi.setSystemTime(new Date(NOW.getTime() + 6 * 60_000));
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(await screen.findByRole('heading', { level: 1, name: 'Keine neuen Daten. Stand vom 22.12., 18:17 Uhr.' })).toBeInTheDocument();
  });

  it('starts from the data in the first HTML without asking the API for it', () => {
    const fetchMock = mockApi();
    embed(fixture<LiveResponse>('/api/live'));
    render(<HomePage />);

    expect(screen.getByRole('heading', { level: 1, name: /^Der nächste Zug nach Kempten kommt in neun Minuten\./ })).toBeInTheDocument();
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
    expect(within(trains).getByText('Keine aktuellen Daten, letzter Stand 22.12., 18:15 Uhr.')).toBeInTheDocument();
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
