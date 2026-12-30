import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LiveResponse } from '../api/types';
import type { CityView } from '../components/city/CityView';
import { addresses, resetAddressCache } from '../components/house/chosen';
import { resetPathsCache } from '../components/house/RouteView';
import { HOME_KEY } from '../search/house';
import { fixture, fixtureClock, mockApi } from '../test/api';
import { HomePage } from './HomePage';

// Die Stadt als Attrappe: Die Tests klicken über ihre Rückrufe auf Häuser und auf das Schild „Mein Haus“
let city: ComponentProps<typeof CityView> | null = null;
vi.mock('../components/city/CityView', () => ({
  hasWebGl: () => true,
  CityView: (props: ComponentProps<typeof CityView>) => {
    city = props;
    return null;
  },
}));

async function house(street: string, number: string) {
  const index = await addresses();
  const found = index.addresses.find((a) => a.street === street && a.number === number);
  if (found === undefined) {
    throw new Error(`${street} ${number} fehlt in public/city`);
  }
  return found;
}

async function search(user: ReturnType<typeof userEvent.setup>, text: string) {
  await user.type(screen.getByLabelText('Adresse oder Ort suchen'), text);
  await user.click(within(await screen.findByRole('listbox', { name: 'Treffer' })).getAllByRole('option')[0] as HTMLElement);
}

const cards = () => document.querySelectorAll('[data-card]');

describe('Hauskarte', () => {
  beforeEach(() => {
    fixtureClock();
    resetAddressCache();
    resetPathsCache();
    window.localStorage.clear();
    city = null;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('opens „Wann habe ich Sonne?“ from the house, hands spot and centre to the town and leads back', async () => {
    mockApi();
    // Der Worker der Schattenrechnung: hier nur eine Attrappe ohne Antwort
    vi.stubGlobal(
      'Worker',
      class {
        onmessage = null;
        postMessage = vi.fn();
        terminate = vi.fn();
      },
    );
    const user = userEvent.setup();
    render(<HomePage />);
    await search(user, 'augsburger strase 1');
    const card = await screen.findByRole('region', { name: 'Gewähltes Haus' });
    expect(city?.sun).toBeNull();
    await user.click(within(card).getByRole('button', { name: 'Wann habe ich Sonne?' }));
    const sun = await screen.findByRole('region', { name: 'Wann habe ich Sonne?' });
    expect(cards()).toHaveLength(1);
    expect(city?.sun).toEqual({ spot: null, light: null, centre: 0 });
    await user.click(within(sun).getByRole('button', { name: 'Stelle in der Bildmitte wählen' }));
    expect(city?.sun?.centre).toBe(1);
    const spot = { x: 1, y: 2, z: 3, normal: { x: 0, y: 1, z: 0 }, kind: 'ground' as const };
    act(() => city?.onSpotPick?.(spot));
    expect(city?.sun?.spot).toEqual(spot);
    expect(within(sun).getByTestId('sonnensatz')).toHaveTextContent('Rechne …');
    // Zurück zum Haus: Stelle und Vorschau gehen mit der Karte
    await user.click(within(sun).getAllByRole('button', { name: 'Zurück zum Haus' })[0] as HTMLElement);
    expect(await screen.findByRole('region', { name: 'Gewähltes Haus' })).toBeInTheDocument();
    expect(city?.sun).toBeNull();
    vi.unstubAllGlobals();
  });

  it('lists every number of a long street and lets the keyboard choose one', async () => {
    mockApi();
    const user = userEvent.setup();
    render(<HomePage />);
    const field = screen.getByRole('combobox', { name: 'Adresse oder Ort suchen' });
    await user.type(field, 'augsburger str');
    const list = await screen.findByRole('listbox', { name: 'Treffer' });
    const options = within(list).getAllByRole('option');
    // Mehr als die neun, die früher kamen; die Liste rollt
    expect(options.length).toBeGreaterThan(9);
    expect(list).toHaveClass('overflow-y-auto');
    expect(field).toHaveAttribute('aria-expanded', 'true');

    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(options[1]).toHaveAttribute('aria-selected', 'true');
    expect(field).toHaveAttribute('aria-activedescendant', options[1]?.id);
    expect(field).toHaveFocus();
    await user.keyboard('{End}');
    expect(options.at(-1)).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{ArrowDown}');
    expect(options[0]).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{ArrowUp}{Home}');
    expect(options[0]).toHaveAttribute('aria-selected', 'true');
    const chosen = options[1]?.textContent ?? '';
    await user.keyboard('{ArrowDown}{Enter}');
    expect(within(screen.getByRole('region', { name: 'Gewähltes Haus' })).getByRole('heading', { level: 2 })).toHaveTextContent(chosen);

    // Escape leert nur die Liste, die Karte bleibt offen
    await user.type(field, 'singoldstr');
    await screen.findByRole('listbox', { name: 'Treffer' });
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox', { name: 'Treffer' })).not.toBeInTheDocument();
    expect(field).toHaveValue('');
    expect(screen.getByRole('region', { name: 'Gewähltes Haus' })).toBeInTheDocument();
    // Eingabe ohne Auswahl nimmt den ersten Treffer
    await user.type(field, 'singoldstr 1{Enter}');
    expect(within(screen.getByRole('region', { name: 'Gewähltes Haus' })).getByRole('heading', { level: 2 })).toHaveTextContent('Singoldstraße 1');
  });

  it('opens the same card from the search and from a click in the town, never two cards', async () => {
    mockApi();
    const user = userEvent.setup();
    render(<HomePage />);
    await search(user, 'augsburger strase 1');
    const card = screen.getByRole('region', { name: 'Gewähltes Haus' });
    expect(within(card).getByRole('heading', { level: 2 })).toHaveTextContent('Augsburger Straße 1');
    expect(within(card).getByRole('heading', { level: 2 })).toHaveFocus();
    // Mit offener Karte steht die kurze Überschrift in einer Zeile, als dasselbe h1
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);

    const target = await house('Augsburger Straße', '1');
    const ref = target.buildings[0];
    if (ref === undefined) {
      throw new Error('Gebäude fehlt');
    }
    act(() => city?.onPick?.({ ...ref, height: 8.6, estimated: false, x: target.x, z: target.z }));
    const clicked = screen.getByRole('region', { name: 'Gewähltes Haus' });
    await waitFor(() => expect(within(clicked).getByRole('heading', { level: 2 })).toHaveTextContent('Augsburger Straße 1'));
    expect(clicked).toHaveTextContent('8,6 m hoch');
    expect(cards()).toHaveLength(1);
    // Klick daneben schließt das Haus
    act(() => city?.onPick?.(null));
    expect(cards()).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: 'Bahnhof zeigen' }));
    expect(screen.queryByRole('region', { name: 'Gewähltes Haus' })).not.toBeInTheDocument();
    expect(cards()).toHaveLength(1);
    act(() => city?.onChargingPick?.(fixture<LiveResponse>('/api/live').charging.sites[0]?.id ?? ''));
    expect(screen.getByRole('region', { name: 'Gewählte Ladesäule' })).toBeInTheDocument();
    expect(cards()).toHaveLength(1);
  });

  it('remembers a house, forgets it and brings it back with modules and roof on undo', async () => {
    mockApi();
    const user = userEvent.setup();
    const home = await house('Augsburger Straße', '1');
    window.localStorage.setItem(HOME_KEY, JSON.stringify({ ...home, solar: 3, roofTurned: true }));
    render(<HomePage />);
    act(() => city?.onHomePick?.());
    const card = screen.getByRole('region', { name: 'Gewähltes Haus' });
    const star = within(card).getByRole('button', { name: 'Als mein Haus merken' });
    // Hinweis zum Merken am Stern (bis 26.12.2026 im Menü), auch für Screenreader
    expect(star).toHaveAccessibleDescription('☆ nur in diesem Browser');
    expect(star).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() => expect(card).toHaveTextContent('Mein Haus · '));

    await user.click(star);
    expect(star).toHaveAttribute('aria-pressed', 'false');
    expect(window.localStorage.getItem(HOME_KEY)).toBeNull();
    const toast = screen.getByRole('status');
    expect(toast).toHaveTextContent('Nicht mehr gemerkt');
    await user.click(within(toast).getByRole('button', { name: 'Rückgängig' }));
    expect(JSON.parse(window.localStorage.getItem(HOME_KEY) ?? '{}')).toMatchObject({ street: 'Augsburger Straße', solar: 3, roofTurned: true });
    expect(star).toHaveAttribute('aria-pressed', 'true');

    // Ein anderes Haus merken: dasselbe Rückgängig
    await search(user, 'singoldstr 1');
    await user.click(within(screen.getByRole('region', { name: 'Gewähltes Haus' })).getByRole('button', { name: 'Als mein Haus merken' }));
    expect(screen.getByRole('status')).toHaveTextContent('Augsburger Straße 1 nicht mehr gemerkt');
    await user.click(screen.getByRole('button', { name: 'Rückgängig' }));
    expect(JSON.parse(window.localStorage.getItem(HOME_KEY) ?? '{}')).toMatchObject({ street: 'Augsburger Straße', solar: 3 });
  });

  it('names OpenStreetMap as the source of an address only it knows, in the source line', async () => {
    mockApi();
    const user = userEvent.setup();
    render(<HomePage />);
    await search(user, 'augsburger strase 1');
    expect(screen.queryAllByText(/^Karte und Adresse ©/)).toHaveLength(0);
    expect(screen.getAllByText(/^Karte ©/)[0]).toHaveTextContent(
      'Karte © OpenStreetMap-Mitwirkende · Gebäude und Adressen: Bayerische Vermessungsverwaltung – www.geodaten.bayern.de, CC BY 4.0, bearbeitet',
    );
    await search(user, 'altmühlstr. 6');
    await waitFor(() => expect(screen.getAllByText(/^Karte und Adresse ©/).length).toBeGreaterThan(0));
  });

  it('lets the toast go after eight seconds', async () => {
    mockApi();
    const home = await house('Augsburger Straße', '1');
    window.localStorage.setItem(HOME_KEY, JSON.stringify(home));
    render(<HomePage />);
    act(() => city?.onHomePick?.());
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    act(() => screen.getByRole('button', { name: 'Als mein Haus merken' }).click());
    expect(screen.getByRole('status')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(8000));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('offers own modules only on the remembered house with a known roof', async () => {
    mockApi();
    const user = userEvent.setup();
    const home = await house('Augsburger Straße', '1');
    window.localStorage.setItem(HOME_KEY, JSON.stringify(home));
    render(<HomePage />);
    act(() => city?.onHomeRoof?.({ sides: 1, registered: false, turnable: true }));
    act(() => city?.onHomePick?.());
    // Zu dritt in einer Zeile: Die Karte wird nicht höher (docs/DESIGN.md)
    expect(screen.getByRole('button', { name: 'Solarmodule' }).parentElement).toHaveClass('grid-cols-3');
    await user.click(screen.getByRole('button', { name: 'Solarmodule' }));
    const sides = screen.getByRole('group', { name: 'Seite des Dachs' });
    expect(within(sides).getAllByRole('button').map((b) => b.textContent)).toEqual(['Keine', 'Sonnenseite']);
    await user.click(within(sides).getByRole('button', { name: 'Sonnenseite' }));
    await user.click(screen.getByRole('button', { name: 'Dach drehen' }));
    expect(JSON.parse(window.localStorage.getItem(HOME_KEY) ?? '{}')).toMatchObject({ solar: 1, roofTurned: true });

    await search(user, 'singoldstr 1');
    const foreign = screen.getByRole('region', { name: 'Gewähltes Haus' });
    expect(within(foreign).queryByRole('button', { name: 'Solarmodule' })).not.toBeInTheDocument();
    expect(within(foreign).getByRole('button', { name: /Anderer Weg/ }).parentElement).toHaveClass('grid');
    // Ohne „Solarmodule“ teilen sich „Anderer Weg“ und „Wann habe ich Sonne?“ die Zeile
    expect(within(foreign).getByRole('button', { name: /Anderer Weg/ }).parentElement).toHaveClass('grid-cols-2');
    expect(within(foreign).getByRole('button', { name: 'Wann habe ich Sonne?' })).toBeInTheDocument();
  });

  it('walks to the station, goes back with the arrow and with Escape, and closes on the last Escape', async () => {
    const fetchMock = mockApi();
    const user = userEvent.setup();
    render(<HomePage />);
    await search(user, 'augsburger strase 1');
    const card = screen.getByRole('region', { name: 'Gewähltes Haus' });
    // Gehzeit erst mit offener Karte: Das Wegenetz lädt jetzt
    await waitFor(() => expect(within(card).getByRole('button', { name: /^Zum Bahnhof etwa \d+ min zu Fuß$/ })).toBeInTheDocument());
    expect(fetchMock.mock.calls.map((call) => String(call[0]))).toContain('/city/osm/paths.bin');

    await user.click(within(card).getByRole('button', { name: /^Zum Bahnhof/ }));
    await waitFor(() => expect(card.querySelector('[data-route-summary]')).toHaveTextContent(/^Los um \d\d:\d\d Uhr|etwa/));
    expect(within(card).getByRole('list', { name: /^Wegbeschreibung von Augsburger Straße 1 nach Gleis 3, Richtung Augsburg$/ })).toBeInTheDocument();
    await user.click(within(card).getByRole('button', { name: 'Richtung Süden' }));
    expect(within(card).getByRole('list', { name: /nach Gleis 1, Richtung Süden$/ })).toBeInTheDocument();
    await user.click(within(card).getByRole('button', { name: 'Rad' }));
    expect(within(card).getByRole('button', { name: 'Rad' })).toHaveAttribute('aria-pressed', 'true');

    await user.click(within(card).getByRole('button', { name: 'Zurück zum Haus' }));
    expect(within(card).getByRole('button', { name: /^Zum Bahnhof/ })).toBeInTheDocument();
    await user.click(within(card).getByRole('button', { name: /^Zum Bahnhof/ }));
    await user.keyboard('{Escape}');
    expect(within(card).queryByRole('button', { name: 'Zurück zum Haus' })).not.toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('region', { name: 'Gewähltes Haus' })).not.toBeInTheDocument();
    // Keine Adresse und keine Koordinate in einer Anfrage: nur feste Dateien und die eigene API
    expect(fetchMock.mock.calls.map((call) => String(call[0])).every((url) => /^\/(city\/[\w./-]+|api\/[a-z]+)$/.test(url))).toBe(true);
  });

  it('gives only way and time when the train data is stale', async () => {
    const live = fixture<LiveResponse>('/api/live');
    mockApi({ '/api/live': { ...live, trains: { ...live.trains, stale: true } } });
    const user = userEvent.setup();
    render(<HomePage />);
    await search(user, 'augsburger strase 1');
    await user.click(screen.getByRole('button', { name: /^Zum Bahnhof/ }));
    const card = screen.getByRole('region', { name: 'Gewähltes Haus' });
    await waitFor(() => expect(card.querySelector('[data-route-train]')).toHaveTextContent('Die Zugdaten sind veraltet: keine Zeit zum Losgehen, nur Weg und Dauer.'));
    expect(card).not.toHaveTextContent('Los um');
  });

  it('fills From with the house, swaps, takes a click in the town for the empty field and opens a way to a place', async () => {
    mockApi();
    const user = userEvent.setup();
    render(<HomePage />);
    await search(user, 'augsburger strase 1');
    await user.click(screen.getByRole('button', { name: /Anderer Weg/ }));
    const from = screen.getByRole('combobox', { name: 'Von' });
    const to = screen.getByRole('combobox', { name: 'Nach' });
    expect(from).toHaveValue('Augsburger Straße 1');
    expect(to).toHaveValue('');
    await user.click(screen.getByRole('button', { name: 'Start und Ziel tauschen' }));
    expect(from).toHaveValue('');
    expect(to).toHaveValue('Augsburger Straße 1');

    const other = await house('Singoldstraße', '1');
    const ref = other.buildings[0];
    if (ref === undefined) {
      throw new Error('Gebäude fehlt');
    }
    act(() => city?.onPick?.({ ...ref, height: 7, estimated: true, x: other.x, z: other.z }));
    await waitFor(() => expect(from).toHaveValue('Singoldstraße 1'));
    expect(cards()).toHaveLength(1);

    await user.type(screen.getByLabelText('Adresse oder Ort suchen'), 'singoldwelle');
    await user.click(within(await screen.findByRole('listbox', { name: 'Treffer' })).getByRole('option', { name: /Singoldwelle/ }));
    const way = screen.getByRole('region', { name: 'Weg' });
    expect(within(way).getByRole('combobox', { name: 'Nach' })).toHaveValue('Freibad Singoldwelle');
    await user.type(within(way).getByRole('combobox', { name: 'Von' }), 'augsburger strase 1');
    await user.click(within(await within(way).findByRole('listbox', { name: 'Treffer für Von' })).getAllByRole('option')[0] as HTMLElement);
    expect(await within(way).findByRole('list', { name: 'Wegbeschreibung von Augsburger Straße 1 nach Freibad Singoldwelle' })).toBeInTheDocument();
    await user.click(within(way).getByRole('button', { name: 'Weg schließen' }));
    expect(cards()).toHaveLength(0);
  });
});
