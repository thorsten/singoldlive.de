import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LiveResponse } from '../api/types';
import { fixture, fixtureClock, mockApi } from '../test/api';
import KioskPage from './KioskPage';

describe('KioskPage', () => {
  beforeEach(() => {
    fixtureClock();
  });

  afterEach(() => {
    Reflect.deleteProperty(navigator, 'wakeLock');
  });

  it('shows headline, time, the four values and their details', async () => {
    mockApi();
    render(<KioskPage />);

    expect(await screen.findByRole('heading', { level: 1, name: /^Der nächste Zug nach Kempten kommt in neun Minuten\./ })).toBeInTheDocument();
    expect(screen.getAllByRole('term').map((term) => term.textContent)).toEqual(['Bahnhof', 'Dächer', 'Ladesäulen', 'Himmel']);
    expect(screen.getByText('25 von 73 frei')).toBeInTheDocument();
    expect(screen.getByText('18:17')).toBeInTheDocument();
  });

  it('names map and buildings, where all sources are, and whose offer it is not', async () => {
    mockApi();
    render(<KioskPage />);

    const line = await screen.findByText(/OpenStreetMap-Mitwirkende/);
    expect(line).toHaveTextContent('Gebäude: Bayerische Vermessungsverwaltung – www.geodaten.bayern.de, CC BY 4.0, bearbeitet');
    expect(line).toHaveTextContent('Alle Quellen: singoldlive.de/ueber');
    expect(line).toHaveTextContent('kein Angebot der Bahn, der BRB oder der Stadt');
  });

  it('offers nothing to operate: no button, no link, no field, and the city takes no input', async () => {
    mockApi();
    const { container } = render(<KioskPage />);
    await screen.findByRole('heading', { level: 1, name: /^Der nächste Zug nach Kempten kommt in neun Minuten\./ });

    expect(container.querySelectorAll('a, button, input, select, textarea, [tabindex]')).toHaveLength(0);
    expect(screen.getByTestId('kiosk-stadt')).toHaveAttribute('inert');
    expect(screen.getByRole('main')).toHaveClass('cursor-none');
  });

  it('marks an old answer as old', async () => {
    const live = fixture<LiveResponse>('/api/live');
    mockApi({ '/api/live': { ...live, generatedAt: '2026-12-22T17:00:00+01:00' } });
    render(<KioskPage />);

    expect(await screen.findByRole('heading', { level: 1, name: 'Keine neuen Daten. Stand vom 22.12., 17:00 Uhr.' })).toBeInTheDocument();
  });

  it('says so when no live data arrives', async () => {
    mockApi({ '/api/live': 503 });
    render(<KioskPage />);

    expect(await screen.findByText('Keine aktuellen Daten.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Schwabmünchen, live' })).toBeInTheDocument();
  });

  it('keeps the screen on', async () => {
    const request = vi.fn(() => Promise.resolve({ release: () => Promise.resolve() }));
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } });
    mockApi();
    render(<KioskPage />);

    await waitFor(() => expect(request).toHaveBeenCalledWith('screen'));
  });

  it('loads the page again at night, but only with a connection', async () => {
    mockApi();
    const reload = vi.fn();
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'], now: new Date(2026, 11, 28, 14, 0) });
    render(<KioskPage reload={reload} />);

    vi.setSystemTime(new Date(2026, 11, 29, 4, 2));
    vi.advanceTimersByTime(5 * 60_000);
    expect(reload).not.toHaveBeenCalled();
    online.mockReturnValue(true);
    vi.advanceTimersByTime(5 * 60_000);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
