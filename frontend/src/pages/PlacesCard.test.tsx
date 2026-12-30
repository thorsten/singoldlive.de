import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CityView } from '../components/city/CityView';
import { resetPathsCache } from '../components/house/RouteView';
import { resetBusStops } from '../engine/busStops';
import { resetPois } from '../places/pois';
import { resetPlaces } from '../search/places';
import { HOME_KEY } from '../search/house';
import { fixtureClock, mockApi } from '../test/api';
import { HomePage } from './HomePage';

// Die Stadt als Attrappe: Die Tests lesen die Schilder des Filters und tippen sie über die Rückrufe an
let city: ComponentProps<typeof CityView> | null = null;
vi.mock('../components/city/CityView', () => ({
  hasWebGl: () => true,
  viewCentre: () => ({ x: -330, z: -630 }),
  CityView: (props: ComponentProps<typeof CityView>) => {
    city = props;
    return null;
  },
}));

const placesButton = () => screen.getByRole('button', { name: 'Orte' });

describe('Filter „Orte“', () => {
  // Die Tafel lädt erst mit dem ersten Klick nach (lazy in HomePage). Unter Last (Docker, Coverage) dauerte das im ersten
  // Test länger als die eine Sekunde, die findByRole wartet; hier vorab laden, dann zählt nur noch das Zeichnen
  beforeAll(async () => {
    await import('../components/places/PlacesFeature');
  });

  beforeEach(() => {
    fixtureClock();
    resetBusStops();
    resetPlaces();
    resetPois();
    resetPathsCache();
    window.localStorage.clear();
    city = null;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('loads nothing and shows no sign without the filter', async () => {
    const fetchMock = mockApi();
    render(<HomePage />);
    await screen.findByRole('heading', { level: 1 });
    expect(city?.pois).toBeNull();
    expect(fetchMock.mock.calls.map(([url]) => String(url)).filter((url) => url.includes('pois'))).toEqual([]);
    expect(placesButton()).toHaveAttribute('aria-pressed', 'false');
  });

  it('shows the groups, the open places of a group as signs and closes the filter again', async () => {
    mockApi();
    const user = userEvent.setup();
    render(<HomePage />);
    await user.click(placesButton());
    const card = await screen.findByRole('region', { name: 'Orte' });
    expect(placesButton()).toHaveAttribute('aria-pressed', 'true');
    expect(within(card).getByText('Entfernung von der Bildmitte')).toBeInTheDocument();
    const groups = within(card).getByRole('group', { name: 'Gruppe' });
    expect(within(groups).getAllByRole('button').map((button) => button.textContent)).toEqual(['Essen und Trinken', 'Einkaufen', 'Gesundheit', 'Alltag', 'Notfall']);
    expect(within(card).getByRole('button', { name: 'Nur offene' })).toHaveAttribute('aria-pressed', 'true');
    // Ohne Gruppe: Liste, aber kein Schild
    await within(card).findAllByRole('listitem');
    expect(city?.pois).toBeNull();

    await user.click(within(groups).getByRole('button', { name: 'Essen und Trinken' }));
    expect(within(groups).getByRole('button', { name: 'Essen und Trinken' })).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() => expect(city?.pois?.length ?? 0).toBeGreaterThan(0));
    expect(city?.pois?.every((sign) => sign.tone === 'open' || sign.tone === 'closing')).toBe(true);
    const rows = within(within(card).getByRole('list', { name: 'Liste der Orte' })).getAllByRole('listitem');
    expect(rows).toHaveLength(city?.pois?.length ?? -1);
    expect(rows[0]).toHaveTextContent(/offen bis|schließt bald/);
    expect(rows[0]).toHaveTextContent(/\d+ m|km/);

    // Auch geschlossene: mit „zu“ in Liste und auf dem Schild
    await user.click(within(card).getByRole('button', { name: 'Nur offene' }));
    await waitFor(() => expect(city?.pois?.some((sign) => sign.tone === 'closed' && sign.suffix === 'zu')).toBe(true));

    // Gleiche Gruppe noch einmal: kein Filter mehr
    await user.click(within(groups).getByRole('button', { name: 'Essen und Trinken' }));
    await waitFor(() => expect(city?.pois).toBeNull());

    await user.click(within(groups).getByRole('button', { name: 'Einkaufen' }));
    await waitFor(() => expect(city?.pois?.length ?? 0).toBeGreaterThan(0));
    await user.click(within(card).getByRole('button', { name: 'Orte schließen' }));
    expect(screen.queryByRole('region', { name: 'Orte' })).not.toBeInTheDocument();
    expect(city?.pois).toBeNull();
    // Wieder geöffnet: ohne Gruppe
    await user.click(placesButton());
    const again = await screen.findByRole('region', { name: 'Orte' });
    expect(within(again).getByRole('button', { name: 'Einkaufen' })).toHaveAttribute('aria-pressed', 'false');
    await user.click(placesButton());
    expect(screen.queryByRole('region', { name: 'Orte' })).not.toBeInTheDocument();
  });

  it('opens the card of a place from the list, flies there and goes back with Escape', async () => {
    mockApi();
    const user = userEvent.setup();
    render(<HomePage />);
    await user.click(placesButton());
    const card = await screen.findByRole('region', { name: 'Orte' });
    await user.click(within(card).getByRole('button', { name: 'Nur offene' }));
    await user.click(within(card).getByRole('button', { name: 'Essen und Trinken' }));
    await waitFor(() => expect(card.querySelector('[data-poi-row="n691519171"]')).not.toBeNull());
    await user.click(card.querySelector('[data-poi-row="n691519171"]') as HTMLElement);
    const place = await screen.findByRole('region', { name: 'Gewählter Ort' });
    expect(city?.target).toMatchObject({ x: -522.6, z: 151.8, framed: 'house' });
    expect(within(place).getByRole('heading', { level: 2 })).toHaveTextContent('Bäckerei Müller');
    expect(place).toHaveTextContent('Bäckerei · Mindelheimer Straße 15');
    expect(within(place).getByTestId('zustand')).toHaveTextContent('zu, öffnet morgen um 5:30');
    const today = within(place).getAllByRole('row').find((tr) => tr.getAttribute('aria-current') === 'date');
    expect(today).toHaveTextContent('Dienstag (heute)05:30–18:00');
    expect(within(place).getByRole('link', { name: 'mueller-aus-tradition.de' })).toHaveAttribute('rel', 'noopener');
    expect(within(place).getByRole('link', { name: '+49 8232 72024' })).toHaveAttribute('href', 'tel:+49823272024');
    expect(place).toHaveTextContent('Zeiten laut OpenStreetMap, ohne Gewähr, geprüft im Juli 2022.');
    expect(within(place).getByRole('link', { name: 'Stimmt nicht? In OpenStreetMap melden' }).getAttribute('href')).toMatch(/^https:\/\/www\.openstreetmap\.org\/note\/new#map=19\//);
    expect(place).not.toHaveTextContent('Rollstuhlgerecht');
    // Filter bleibt, solange die Karte des Orts offen ist
    expect(city?.pois?.length ?? 0).toBeGreaterThan(0);

    await user.keyboard('{Escape}');
    expect(await screen.findByRole('region', { name: 'Orte' })).toBeInTheDocument();
    const row = () => screen.getByRole('region', { name: 'Orte' }).querySelector('[data-poi-row="n691519171"]') as HTMLElement;
    await user.click(row());
    await user.click(within(await screen.findByRole('region', { name: 'Gewählter Ort' })).getAllByRole('button', { name: 'Zurück zur Liste' })[0] as HTMLElement);
    await user.click(row());
    await user.click(within(await screen.findByRole('region', { name: 'Gewählter Ort' })).getByRole('button', { name: 'Hierher laufen' }));
    const route = await screen.findByRole('region', { name: 'Weg' });
    expect(within(route).getAllByRole('combobox').at(-1)).toHaveValue('Bäckerei Müller');
    expect(city?.pois).toBeNull();
    // Orte mit Zeiten gibt es auch im Feld „Von“
    const from = within(route).getAllByRole('combobox')[0] as HTMLElement;
    await user.type(from, 'Sonnen-Apotheke');
    await waitFor(() => expect(within(route).getAllByRole('option').map((option) => option.textContent)).toContain('Sonnen-Apotheke (Apotheke · zu, öffnet morgen um 8:00)'));
    await user.click(within(route).getAllByRole('option').find((option) => option.textContent?.startsWith('Sonnen-Apotheke')) as HTMLElement);
    expect(from).toHaveValue('Sonnen-Apotheke');
  });

  it('opens a place from its sign and lists places that stay together', async () => {
    mockApi();
    const user = userEvent.setup();
    render(<HomePage />);
    await user.click(placesButton());
    const card = await screen.findByRole('region', { name: 'Orte' });
    await user.click(within(card).getByRole('button', { name: 'Nur offene' }));
    await user.click(within(card).getByRole('button', { name: 'Gesundheit' }));
    await waitFor(() => expect(city?.pois?.length ?? 0).toBeGreaterThan(0));
    const sign = city?.pois?.[0];
    act(() => city?.onPoiPick?.(sign?.id ?? ''));
    const place = await screen.findByRole('region', { name: 'Gewählter Ort' });
    expect(within(place).getByRole('heading', { level: 2 })).toHaveTextContent(sign?.name ?? 'x');
    act(() => city?.onPoiPick?.('unknown'));
    const ids = city?.pois?.slice(0, 2).map((entry) => entry.id) ?? [];
    act(() => city?.onPoiCluster?.(ids));
    const list = await screen.findByRole('region', { name: 'Orte' });
    expect(list).toHaveTextContent('2 Orte an dieser Stelle');
    await user.click(within(list).getByRole('button', { name: 'Alle zeigen' }));
    expect(list).not.toHaveTextContent('an dieser Stelle');
  });

  it('puts 112 on top of the emergency group, without defibrillators', async () => {
    mockApi();
    const user = userEvent.setup();
    render(<HomePage />);
    await user.click(placesButton());
    const card = await screen.findByRole('region', { name: 'Orte' });
    await user.click(within(card).getByRole('button', { name: 'Notfall' }));
    const note = within(card).getByTestId('notfall');
    expect(within(note).getByRole('link', { name: '112 anrufen' })).toHaveAttribute('href', 'tel:112');
    expect(note).toHaveTextContent('Im Notfall zuerst 112 anrufen.');
    expect(note).toHaveTextContent('Welche Apotheke Notdienst hat, steht hier nicht. Das sagt die Notdienstsuche der Bayerischen Landesapothekerkammer; außerdem hängt der Notdienst an jeder Apotheke aus.');
    await user.click(within(card).getByRole('button', { name: 'Nur offene' }));
    const list = within(card).getByRole('list', { name: 'Liste der Orte' });
    await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(5));
    expect(list).toHaveTextContent('Wertachklinik Schwabmünchen');
    expect(list).not.toHaveTextContent('Defibrillator');
    await user.click(within(list).getByRole('button', { name: /^Sonnen-Apotheke/ }));
    const place = await screen.findByRole('region', { name: 'Gewählter Ort' });
    expect(place).toHaveTextContent('Rollstuhlgerecht');
    expect(place).toHaveTextContent('Welche Apotheke Notdienst hat, steht hier nicht.');
  });

  it('counts the distance from the remembered house and explains an empty list', async () => {
    window.localStorage.setItem(HOME_KEY, JSON.stringify({ street: 'Fuggerstraße', number: '1', x: -330, z: -300, buildings: [], sources: [] }));
    vi.setSystemTime(new Date('2026-12-25T10:00:00+01:00'));
    mockApi();
    const user = userEvent.setup();
    render(<HomePage />);
    await user.click(placesButton());
    const card = await screen.findByRole('region', { name: 'Orte' });
    expect(card).toHaveTextContent('Entfernung von Mein Haus');
    await user.click(within(card).getByRole('button', { name: 'Essen und Trinken' }));
    expect(await within(card).findByText(/^Heute ist Feiertag/)).toBeInTheDocument();
  });

  it('opens the card of a place from the search', async () => {
    mockApi();
    const user = userEvent.setup();
    render(<HomePage />);
    const field = screen.getByRole('combobox', { name: 'Adresse oder Ort suchen' });
    await user.type(field, 'Bäckerei Müller');
    await waitFor(() => expect(screen.getAllByRole('option').map((element) => element.textContent)).toContain('Bäckerei Müller (Bäckerei · zu, öffnet morgen um 5:30)'));
    const option = screen.getAllByRole('option').find((element) => element.textContent?.includes('(Bäckerei ·')) as HTMLElement;
    await user.click(option);
    const place = await screen.findByRole('region', { name: 'Gewählter Ort' });
    expect(within(place).queryByRole('button', { name: 'Zurück zur Liste' })).not.toBeInTheDocument();
    expect(city?.target).toMatchObject({ x: -522.6, z: 151.8 });
    await user.click(within(place).getByRole('button', { name: 'Ort schließen' }));
    expect(screen.queryByRole('region', { name: 'Gewählter Ort' })).not.toBeInTheDocument();
  });

  it('shows more rows on request', async () => {
    mockApi();
    const user = userEvent.setup();
    render(<HomePage />);
    await user.click(placesButton());
    const card = await screen.findByRole('region', { name: 'Orte' });
    await user.click(within(card).getByRole('button', { name: 'Nur offene' }));
    const list = within(card).getByRole('list', { name: 'Liste der Orte' });
    await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(40));
    await user.click(within(card).getByRole('button', { name: 'Alle 181 zeigen' }));
    expect(within(list).getAllByRole('listitem')).toHaveLength(181);
  });

  it('says so when the places cannot be loaded', async () => {
    mockApi({ '/city/pois-osm.json': 404 });
    const user = userEvent.setup();
    render(<HomePage />);
    await user.click(placesButton());
    const card = await screen.findByRole('region', { name: 'Orte' });
    expect(await within(card).findByText('Die Orte konnten nicht geladen werden.')).toBeInTheDocument();
  });
});
