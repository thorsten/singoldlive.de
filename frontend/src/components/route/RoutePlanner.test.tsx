import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TripRequest } from '../../engine/route/trip';
import type { TrainDeparture } from '../../engine/trains';
import { encodeTestPaths } from '../../test/paths';
import { saveHome } from '../../search/house';
import { RouteButtons } from './RouteButtons';
import { resetPathsCache, RoutePlanner } from './RoutePlanner';

// Selbst gebautes Beispiel: Hauptstraße von West nach Ost über einen Bahnübergang zu den Bahnsteigen 1 und 3
const network = vi.hoisted(() => ({ fail: false }));
vi.mock('../../engine/route/graph', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../engine/route/graph')>();
  return {
    ...original,
    loadPaths: () =>
      network.fail
        ? Promise.reject(new Error('offline'))
        : Promise.resolve(
            original.decodePaths(
              encodeTestPaths(
                [
                  [0, 0],
                  [200, 0, 1],
                  [400, 0],
                ],
                [
                  { a: 0, b: 1, name: 'Hauptstraße' },
                  { a: 1, b: 2, name: 'Bahnhofstraße' },
                ],
                [
                  [1, 390, 0],
                  [3, 400, 0],
                ],
              ),
            ),
          ),
  };
});

const from = { label: 'Am Bach 1', x: 0, z: 4 };
const base: TripRequest = { from, to: { label: 'Kirche', x: 300, z: 4 }, station: false, direction: 'east' };
const departure: TrainDeparture = {
  planned: '2026-12-23T10:48:00Z',
  expected: '2026-12-23T10:52:00Z',
  delayMin: 4,
  canceled: false,
  type: 'RE',
  destination: 'Augsburg Hbf',
  track: 'east',
};
const now = new Date('2026-12-23T10:20:00Z');

function setup(request: TripRequest, trains: { departures: TrainDeparture[]; stale: boolean } | null = null) {
  const props = {
    mode: 'foot' as const,
    trains,
    now,
    onMode: vi.fn(),
    onDirection: vi.fn(),
    onFrom: vi.fn(),
    onRoute: vi.fn(),
    onClose: vi.fn(),
  };
  const view = render(<RoutePlanner request={request} {...props} />);
  return { ...props, ...view };
}

describe('RoutePlanner', () => {
  beforeEach(() => {
    network.fail = false;
    resetPathsCache();
    saveHome(null);
  });

  it('shows length, duration and the directions and draws the route', async () => {
    const { onRoute, onMode, onClose } = setup(base);
    expect(screen.getByText('Wegenetz laden …')).toBeInTheDocument();
    expect(await screen.findByText('310 m, etwa 4 Minuten zu Fuß')).toBeInTheDocument();
    const list = screen.getByRole('list', { name: 'Wegbeschreibung von Am Bach 1 nach Kirche' });
    expect(list).toHaveTextContent('Hauptstraße');
    expect(list).toHaveTextContent('über den Bahnübergang, Schranke möglich');
    expect(screen.getByText('Über den Bahnübergang, Schranke möglich.')).toBeInTheDocument();
    await waitFor(() => expect(onRoute).toHaveBeenLastCalledWith(expect.objectContaining({ start: 'Start', end: 'Ziel' })));
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Rad' }));
    expect(onMode).toHaveBeenCalledWith('bike');
    await user.click(screen.getByRole('button', { name: 'Wegbeschreibung' }));
    expect(screen.getByRole('button', { name: 'Wegbeschreibung' })).toHaveAttribute('aria-expanded', 'true');
    await user.click(screen.getByRole('button', { name: 'Weg schließen' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('says when to leave for the next train, with the delay only beside it', async () => {
    const { onDirection, onRoute } = setup({ ...base, to: null, station: true }, { departures: [departure], stale: false });
    await waitFor(() => expect(document.querySelector('[data-route-summary]')).toHaveTextContent(/zu Fuß$/));
    // 404 m und der Bahnübergang (30 s) brauchen 5½ Minuten, dazu 3 Minuten Puffer
    expect(document.querySelector('[data-route-train]')).toHaveTextContent(/^Geh um 11:39 Uhr los für den Zug um 11:48 Uhr nach Augsburg Hbf\./);
    expect(screen.getByText('Zurzeit 4 min später gemeldet; Verspätungen können schrumpfen.')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Weg' })).toHaveTextContent('Nach: Bahnsteig Richtung Augsburg');
    await waitFor(() => expect(onRoute).toHaveBeenLastCalledWith(expect.objectContaining({ end: 'Bahnsteig' })));
    await userEvent.setup().click(screen.getByRole('button', { name: 'Süden' }));
    expect(onDirection).toHaveBeenCalledWith('west');
  });

  it('shows only way and duration when the train data are stale', async () => {
    setup({ ...base, to: null, station: true }, { departures: [departure], stale: true });
    expect(await screen.findByText(/etwa \d+ Minuten? zu Fuß/)).toBeInTheDocument();
    expect(screen.queryByText(/Geh um/)).not.toBeInTheDocument();
  });

  it('offers my house as start and explains missing parts', async () => {
    saveHome({ street: 'Am Bach', number: '1', x: 10, z: 3, buildings: [], sources: ['osm'] });
    const { onFrom, onRoute } = setup({ from: null, to: null, station: false, direction: 'east' });
    expect(screen.getByRole('region', { name: 'Weg' })).toHaveTextContent('Von: Haus wählen und „Von hier“ tippen');
    expect(screen.getByRole('region', { name: 'Weg' })).toHaveTextContent('Nach: Haus oder Ort wählen und „Hierher“ tippen');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Start: Mein Haus' }));
    expect(onFrom).toHaveBeenCalledWith({ label: 'Mein Haus, Am Bach 1', x: 10, z: 3 });
    await waitFor(() => expect(onRoute).toHaveBeenCalledWith(null));
  });

  it('says when start and target are the same or no way is known', async () => {
    const same = setup({ ...base, to: from });
    expect(await screen.findByText('Start und Ziel sind derselbe Ort.')).toBeInTheDocument();
    same.unmount();
    setup({ ...base, to: { label: 'Augsburg', x: 0, z: -9000 } });
    expect(await screen.findByText(/Wege nach draußen kennt sie nicht/)).toBeInTheDocument();
  });

  it('reports a network that cannot be loaded', async () => {
    network.fail = true;
    setup(base);
    expect(await screen.findByText('Das Wegenetz konnte nicht geladen werden.')).toBeInTheDocument();
  });
});

describe('RouteButtons', () => {
  it('offers start, target and the way to the station', async () => {
    const onRoute = vi.fn();
    render(<RouteButtons end={from} onRoute={onRoute} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Von hier' }));
    await user.click(screen.getByRole('button', { name: 'Hierher' }));
    await user.click(screen.getByRole('button', { name: 'Zum Bahnhof' }));
    expect(onRoute.mock.calls.map((call) => call[0])).toEqual(['from', 'to', 'station']);
  });
});

