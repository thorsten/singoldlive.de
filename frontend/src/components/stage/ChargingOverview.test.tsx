import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { ChargingSite, LiveResponse } from '../../api/types';
import { toLonLat } from '../../engine/geo';
import { sortSites, splitSites } from '../../engine/overview';
import { fixture } from '../../test/api';
import { ChargingOverview, siteWord } from './ChargingOverview';

const live = fixture<LiveResponse>('/api/live');

// Selbst gebaute Standorte in der Form von /api/live: Zahlen je Standort, einer außerhalb, einer mit grober Lage
const site = (id: string, x: number, z: number, extra: Partial<ChargingSite> = {}): ChargingSite => ({ id, name: `Beispielweg ${id}`, ...toLonLat(x, z), state: 'unknown', ...extra });
const SITES: ChargingSite[] = [
  site('1', 0, 0, { state: 'free', available: 2, occupied: 1, withoutStatus: 0 }),
  site('2', 300, 0, { state: 'occupied', available: 0, occupied: 2, withoutStatus: 0 }),
  site('3', -300, 200),
  { id: '4', name: 'Beispielweg 4', lon: 10.754, lat: 48.194, state: 'free', available: 1, occupied: 0, withoutStatus: 0 },
  site('5', 9000, 0, { name: 'Weit draußen' }),
];
const block: LiveResponse['charging'] = { ...live.charging, sites: SITES, chargePoints: 47, live: true, available: 12, occupied: 5, outOfService: 1, unknown: 2, withoutLive: 27 };

function view(props: Partial<Parameters<typeof ChargingOverview>[0]> = {}, charging = block, home: { x: number; z: number } | null = null) {
  const { inside, outside } = splitSites(charging.sites, charging.stale);
  const handlers = { onOpen: vi.fn(), onAll: vi.fn(), onClose: vi.fn() };
  render(<ChargingOverview charging={charging} inside={sortSites(inside, home)} outside={outside} fromHome={home !== null} {...handlers} {...props} />);
  return handlers;
}

describe('ChargingOverview', () => {
  it('sums up the points and lists the sites: free first, then occupied, without status folded', async () => {
    const { onOpen, onClose } = view();
    const card = screen.getByRole('region', { name: 'Ansicht Ladesäulen' });
    expect(screen.getByTestId('lade-summe')).toHaveTextContent('12 von 47 Ladepunkten frei');
    expect(screen.getByTestId('lade-rest')).toHaveTextContent('belegt: 5 · außer Betrieb: 1 · Status veraltet: 2 · kein Status verfügbar: 27');
    const known = within(card).getByRole('list', { name: 'Standorte mit Status' });
    expect(within(known).getAllByRole('button').map((button) => button.textContent)).toEqual(['Beispielweg 12 von 3 frei', 'Beispielweg 4frei · Lage ungefähr', 'Beispielweg 2belegt']);
    expect(within(card).getByText('Ohne Status (1)')).toBeInTheDocument();
    expect(within(card).getByText('Je Standort zählen nur Ladepunkte mit Status.')).toBeInTheDocument();
    expect(card).toHaveTextContent('Quelle: Singoldstrom (Ladesäulenregister). Stand 18:17 Uhr.');

    await userEvent.click(within(known).getByRole('button', { name: /Beispielweg 2/ }));
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ site: expect.objectContaining({ id: '2' }) }));
    await userEvent.click(screen.getByRole('button', { name: 'Ansicht schließen, ganze Stadt zeigen' }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('lists sites outside the built town on their own, without a flight', () => {
    view();
    const outside = screen.getByRole('list', { name: 'Standorte außerhalb der Karte' });
    expect(outside).toHaveTextContent('Weit draußen');
    expect(within(outside).queryByRole('button')).toBeNull();
    expect(screen.getByText('Außerhalb der Karte (1)')).toBeInTheDocument();
  });

  it('shows the distance from the remembered house only when there is one', () => {
    view({}, block, { x: 0, z: 0 });
    expect(screen.getByRole('button', { name: /Beispielweg 2/ })).toHaveTextContent('belegt · 300 m');
    expect(screen.getByRole('region')).toHaveTextContent('Entfernung von „Mein Haus“ (Luftlinie).');
  });

  it('narrows the list to the entries of one place and leads back to all', async () => {
    const { onAll } = view({ at: ['3'] });
    expect(screen.queryByRole('list', { name: 'Standorte mit Status' })).toBeNull();
    expect(screen.getByRole('list', { name: 'Standorte ohne Status' })).toHaveTextContent('Beispielweg 3');
    expect(screen.queryByText(/Außerhalb der Karte/)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Alle Ladesäulen zeigen' }));
    expect(onAll).toHaveBeenCalledOnce();
  });

  it('says so when the data is stale or nothing is there', () => {
    view({}, { ...block, stale: true });
    expect(screen.getByTestId('lade-summe')).toHaveTextContent('Keine aktuellen Daten zum Status.');
    expect(screen.getByRole('region')).toHaveTextContent('Veraltet, letzter Stand 18:17 Uhr.');
    expect(screen.queryByRole('list', { name: 'Standorte mit Status' })).toBeNull();
  });

  it('shows only the number of points when the live state is older than 30 minutes or has no time', () => {
    view({}, { ...block, live: false, available: null, occupied: null, outOfService: null, unknown: null, withoutLive: null });
    expect(screen.getByTestId('lade-summe')).toHaveTextContent('47 Ladepunkte. Status gerade nicht abrufbar.');
    expect(screen.queryByTestId('lade-rest')).toBeNull();
    expect(screen.getByRole('region')).toHaveTextContent('Stand 18:17 Uhr.');
  });

  it('says so when no source reports a state for any point', () => {
    view({}, { ...block, chargePoints: 27, available: 0, occupied: 0, outOfService: 0, unknown: 0, withoutLive: 27 });
    expect(screen.getByTestId('lade-summe')).toHaveTextContent('27 Ladepunkte');
    expect(screen.getByTestId('lade-rest')).toHaveTextContent('kein Status verfügbar: 27');
  });

  it('has one sentence when no site is known', () => {
    view({}, { ...block, sites: [], chargePoints: null, live: false, available: null, occupied: null, updatedAt: null });
    expect(screen.getByTestId('lade-summe')).toHaveTextContent('Gerade sind keine Daten zu Ladesäulen da.');
    expect(screen.queryByRole('list')).toBeNull();
    expect(screen.getByRole('region')).toHaveTextContent('Keine aktuellen Daten.');
  });

  it('names a site in words', () => {
    expect(siteWord({ state: 'free', free: 1, taken: 0 })).toBe('frei');
    expect(siteWord({ state: 'free', free: 2, taken: 3 })).toBe('2 von 5 frei');
    expect(siteWord({ state: 'occupied', free: 0, taken: 3 })).toBe('belegt');
    expect(siteWord({ state: 'unknown', free: 0, taken: 0 })).toBe('kein Status');
  });
});
