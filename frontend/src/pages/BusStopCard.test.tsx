import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CityView } from '../components/city/CityView';
import { resetPathsCache } from '../components/house/RouteView';
import { resetBusStops } from '../engine/busStops';
import { resetPlaces } from '../search/places';
import { fixture, fixtureClock, mockApi } from '../test/api';
import { HomePage } from './HomePage';

// Die Stadt als Attrappe: Die Tests wählen Haltestellen über ihren Rückruf
let city: ComponentProps<typeof CityView> | null = null;
vi.mock('../components/city/CityView', () => ({
  hasWebGl: () => true,
  CityView: (props: ComponentProps<typeof CityView>) => {
    city = props;
    return null;
  },
}));

// Selbst gebautes Beispiel im Aufbau von public/city/stops-avv.json, mit einem Fahrplan, der zur Uhr der Fixtures gilt
const avv = (validTo: string, lines: unknown[]) => ({
  validFrom: '2026-12-13',
  validTo,
  entries: [['de:09772:7203', 'Krankenhaus', -12160, 3720, lines, null]],
});
const ELEVEN = Array.from({ length: 11 }, (_, k) => [String(700 + k), ['Augsburg Hauptbahnhof', 'Schwabmünchen Bahnhof'], k === 2 ? 1 : 0]);

describe('Karte der Bushaltestelle', () => {
  beforeEach(() => {
    fixtureClock();
    resetBusStops();
    resetPlaces();
    resetPathsCache();
    window.localStorage.clear();
    city = null;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows name, shelter, lines, the on-demand bus and the footer', async () => {
    mockApi({ '/city/stops-avv.json': avv('2027-12-12', ELEVEN) });
    const user = userEvent.setup();
    render(<HomePage />);
    act(() => city?.onStopPick?.('de:09772:7203'));
    const card = await screen.findByRole('region', { name: 'Gewählte Bushaltestelle' });
    expect(within(card).getByRole('heading', { level: 2 })).toHaveTextContent('Krankenhaus');
    expect(card).toHaveTextContent('Bushaltestelle · mit Wartehäuschen und Bank');
    const list = within(card).getByRole('list', { name: 'Linien' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(5);
    expect(list).toHaveTextContent('700nach Augsburg Hauptbahnhof oder Schwabmünchen Bahnhof');
    expect(within(list).getAllByText('nur an Schultagen')).toHaveLength(1);
    await user.click(within(card).getByRole('button', { name: 'Alle 11 Linien' }));
    expect(within(list).getAllByRole('listitem')).toHaveLength(11);

    const rufbus = await within(card).findByTestId('rufbus');
    expect(rufbus).toHaveTextContent('Rufbus AktiVVo');
    // Montag, 21.12.2026
    expect(rufbus).toHaveTextContent('Hält hier auf Bestellung. Heute 6 bis 24 Uhr, an Feiertagen 7 bis 24 Uhr.');
    expect(within(rufbus).getByRole('link', { name: '0800 288 2222' })).toHaveAttribute('href', 'tel:08002882222');
    const booking = within(rufbus).getByRole('link', { name: 'Beim AVV buchen' });
    expect(booking).toHaveAttribute('href', 'https://www.avv-augsburg.de/aktivvo-buchung');
    expect(booking).toHaveAttribute('target', '_blank');
    expect(booking).toHaveAttribute('rel', 'noopener');
    expect(card).toHaveTextContent('Laut Fahrplan, ohne Verspätungen und Ausfälle. Gültig vom 13.12.2026 bis 12.12.2027.');
    expect(card).toHaveTextContent('Quelle: AVV, CC BY 4.0, bearbeitet; Lage: OpenStreetMap. Rufbus geprüft am 24.12.2026.');

    await user.click(within(card).getByRole('button', { name: 'Hierher laufen' }));
    const route = screen.getByRole('region', { name: 'Weg' });
    expect(within(route).getByDisplayValue('Bushaltestelle Krankenhaus')).toBeInTheDocument();
  });

  it('says the timetable has expired instead of showing lines', async () => {
    // Die echte Datei in public/city gilt bis 31.12.2025
    mockApi();
    render(<HomePage />);
    act(() => city?.onStopPick?.('de:09772:7203'));
    const card = await screen.findByRole('region', { name: 'Gewählte Bushaltestelle' });
    expect(card).toHaveTextContent('Fahrplan abgelaufen.');
    expect(within(card).queryByRole('list', { name: 'Linien' })).not.toBeInTheDocument();
    expect(card).toHaveTextContent('Gültig vom 15.12.2024 bis 31.12.2025.');
  });

  it('opens a stop that only the timetable knows and names the timetable as source of its place', async () => {
    mockApi({ '/city/stops-avv.json': { ...avv('2027-12-12', ELEVEN.slice(0, 2)), entries: [['de:09772:7236', 'Breitweg', 1810, -6010, [['711', ['Bobingen Bahnhof'], 0]], null]] } });
    render(<HomePage />);
    act(() => city?.onStopPick?.('de:09772:7236'));
    const card = await screen.findByRole('region', { name: 'Gewählte Bushaltestelle' });
    expect(within(card).getByRole('heading', { level: 2 })).toHaveTextContent('Breitweg');
    expect(card).toHaveTextContent('Bushaltestelle');
    expect(card).toHaveTextContent('711nach Bobingen Bahnhof');
    expect(card).toHaveTextContent('Lage: Fahrplan des AVV (in OpenStreetMap nicht eingetragen).');
  });

  it('shows no lines without the timetable of the AVV and no on-demand bus without meta', async () => {
    mockApi({ '/city/stops-avv.json': 404, '/api/meta': 503 });
    render(<HomePage />);
    act(() => city?.onStopPick?.('de:09772:7203'));
    const card = await screen.findByRole('region', { name: 'Gewählte Bushaltestelle' });
    expect(card).toHaveTextContent('Keine aktuellen Fahrplandaten.');
    expect(card).not.toHaveTextContent('Gültig vom');
    await waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/meta', expect.anything()));
    expect(within(card).queryByTestId('rufbus')).not.toBeInTheDocument();
  });

  it('says when no line stops there and ignores unknown stops', async () => {
    mockApi({ '/city/stops-avv.json': avv('2027-12-12', []) });
    render(<HomePage />);
    act(() => city?.onStopPick?.('de:unbekannt'));
    await waitFor(() => expect(fetch).toHaveBeenCalledWith('/city/stops-osm.json'));
    expect(screen.queryByRole('region', { name: 'Gewählte Bushaltestelle' })).not.toBeInTheDocument();
    act(() => city?.onStopPick?.('de:09772:7203'));
    expect(await screen.findByRole('region', { name: 'Gewählte Bushaltestelle' })).toHaveTextContent('Laut Fahrplan fährt hier keine Linie.');
  });

  it('offers stops as destinations in the search', async () => {
    mockApi();
    const user = userEvent.setup();
    render(<HomePage />);
    await user.type(screen.getByRole('combobox', { name: 'Adresse oder Ort suchen' }), 'Bushaltestelle Kranken');
    const list = await screen.findByRole('listbox', { name: 'Treffer' });
    await user.click(within(list).getByRole('option', { name: /Bushaltestelle Krankenhaus/ }));
    expect(within(screen.getByRole('region', { name: 'Weg' })).getByDisplayValue('Bushaltestelle Krankenhaus')).toBeInTheDocument();
    expect(fixture<{ rufbus: unknown }>('/api/meta').rufbus).toBeTruthy();
  });
});
