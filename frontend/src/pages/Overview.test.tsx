import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LiveResponse } from '../api/types';
import { resetPlants } from '../api/plants';
import type { CityView } from '../components/city/CityView';
import { PLACES } from '../engine/camera';
import { toLonLat } from '../engine/geo';
import { HOME_KEY } from '../search/house';
import { fixture, fixtureClock, mockApi } from '../test/api';
import { HomePage } from './HomePage';

// Die Stadt als Attrappe: Die Tests lesen, was die Seite ihr gibt, und tippen Schilder über die Rückrufe an
let city: ComponentProps<typeof CityView> | null = null;
vi.mock('../components/city/CityView', () => ({
  hasWebGl: () => true,
  viewCentre: () => null,
  CityView: (props: ComponentProps<typeof CityView>) => {
    city = props;
    return null;
  },
}));

const live = fixture<LiveResponse>('/api/live');
/** Echte, gekürzte Antwort von /api/plants (e2e/fixtures/README.md): sieben Dachanlagen, zwei Paare auf je einem Dach */
const plants = JSON.parse(readFileSync(join(__dirname, '..', '..', 'e2e', 'fixtures', 'plants.json'), 'utf8')) as unknown;
const value = (name: string) => screen.getByRole('button', { name: `${name} zeigen` });

describe('Überblick „Ladesäulen“ und „Dächer“', () => {
  beforeEach(() => {
    fixtureClock();
    resetPlants();
    window.localStorage.clear();
    city = null;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows no overview and loads no plants at the start', async () => {
    const fetchMock = mockApi();
    render(<HomePage />);
    await screen.findByRole('heading', { level: 1, name: /^Der nächste Zug nach Kempten kommt in neun Minuten\./ });
    expect(city?.overview).toBeNull();
    expect(city?.pois).toBeNull();
    expect(fetchMock.mock.calls.map(([url]) => String(url))).not.toContain('/api/plants');
  });

  it('shows all charging sites in the town instead of one fixed view, and closes on the second click', async () => {
    mockApi();
    const user = userEvent.setup();
    render(<HomePage />);
    await user.click(await screen.findByRole('button', { name: 'Ladesäulen zeigen' }));
    const card = screen.getByRole('region', { name: 'Ansicht Ladesäulen' });
    expect(within(card).getByTestId('lade-summe')).toHaveTextContent('25 von 73 Ladepunkten frei');
    // Kein fester Blick: Die Kamera bekommt die Orte, nicht ein Ziel
    expect(city?.target).toBeNull();
    expect(city?.overview?.hide).toBe('charging');
    expect(city?.overview?.points).toHaveLength(4);
    expect(city?.pois?.map((sign) => sign.name)).toEqual(['1 frei', '1 frei', '7 frei', 'kein Status']);
    expect(city?.poiGroup?.(city.pois ?? []).text).toBe('9 frei');
    expect(value('Ladesäulen')).toHaveAttribute('aria-pressed', 'true');

    await user.click(value('Ladesäulen'));
    expect(screen.queryByRole('region', { name: 'Ansicht Ladesäulen' })).toBeNull();
    expect(city?.overview).toBeNull();
    expect(city?.pois).toBeNull();
    // Wieder die ganze Stadt
    expect(city?.target).toMatchObject({ distance: 1010 });
  });

  it('keeps the same overview while only the status changes', async () => {
    mockApi();
    const user = userEvent.setup();
    render(<HomePage />);
    await user.click(await screen.findByRole('button', { name: 'Ladesäulen zeigen' }));
    const before = city?.overview;
    await user.click(screen.getByText('Ohne Status (1)'));
    expect(city?.overview).toBe(before);
  });

  it('opens the card of a site from its sign or the list and leads back to the overview', async () => {
    mockApi();
    const user = userEvent.setup();
    render(<HomePage />);
    await user.click(await screen.findByRole('button', { name: 'Ladesäulen zeigen' }));
    act(() => city?.onPoiPick?.('1089411'));
    const chosen = screen.getByRole('region', { name: 'Gewählte Ladesäule' });
    expect(within(chosen).getByRole('heading', { level: 2 })).toHaveTextContent('Gottlieb-Daimler-Straße 2');
    expect(city?.overview).toBeNull();
    expect(city?.selected).toBe('charging:1089411');
    expect(city?.target).toMatchObject({ framed: 'house', distance: 125 });

    await user.click(within(chosen).getAllByRole('button', { name: 'Zurück zu allen Ladesäulen' })[0] as HTMLElement);
    expect(screen.getByRole('region', { name: 'Ansicht Ladesäulen' })).toBeInTheDocument();
    expect(city?.overview?.points).toHaveLength(4);

    await user.click(screen.getByRole('button', { name: /Augsburger Str\. 82/ }));
    expect(screen.getByRole('region', { name: 'Gewählte Ladesäule' })).toHaveTextContent('Augsburger Str. 82');
    await user.keyboard('{Escape}');
    expect(screen.getByRole('region', { name: 'Ansicht Ladesäulen' })).toBeInTheDocument();
  });

  it('lists the entries of one place when several lie at the same point, and keeps far ones out of the view', async () => {
    // Selbst gebaut aus der Antwort in e2e/fixtures: drei Einträge am selben Punkt, einer weit außerhalb, einer mit
    // nur drei Nachkommastellen
    const at = toLonLat(-400, 300);
    const sites = [
      { id: 'a', name: 'Am Platz 6', ...at, state: 'free', available: 2, occupied: 0, withoutStatus: 0 },
      { id: 'b', name: 'Am Platz 6', ...at, state: 'unknown', available: 0, occupied: 0, withoutStatus: 2 },
      { id: 'c', name: 'Am Platz 6', ...at, state: 'occupied', available: 0, occupied: 1, withoutStatus: 0 },
      { id: 'far', name: 'Weit draußen 1', ...toLonLat(9000, 9000), state: 'free', available: 4, occupied: 0, withoutStatus: 0 },
      { id: 'rough', name: 'Ungefähr 3', lon: 10.754, lat: 48.194, state: 'unknown', available: 0, occupied: 0, withoutStatus: 1 },
    ];
    mockApi({ '/api/live': { ...live, generatedAt: new Date().toISOString(), charging: { ...live.charging, sites } } });
    const user = userEvent.setup();
    render(<HomePage />);
    await user.click(await screen.findByRole('button', { name: 'Ladesäulen zeigen' }));
    // Ein Ort, ein Zeichen; der Eintrag außerhalb zieht den Blick nicht weg
    expect(city?.overview?.points).toHaveLength(2);
    expect(city?.pois?.map((sign) => [sign.id, sign.name])).toEqual([
      ['a', '2 frei'],
      ['rough', 'kein Status'],
    ]);
    expect(screen.getByRole('list', { name: 'Standorte außerhalb der Karte' })).toHaveTextContent('Weit draußen 1');

    act(() => city?.onPoiPick?.('a'));
    const card = screen.getByRole('region', { name: 'Ansicht Ladesäulen' });
    expect(within(card).getAllByRole('listitem').map((item) => item.getAttribute('data-site'))).toEqual(['a', 'c', 'b']);
    await user.click(within(card).getByRole('button', { name: 'Alle Ladesäulen zeigen' }));
    expect(within(card).getByText('Ohne Status (2)')).toBeInTheDocument();

    act(() => city?.onPoiCluster?.(['rough']));
    const chosen = screen.getByRole('region', { name: 'Gewählte Ladesäule' });
    expect(chosen).toHaveTextContent('Lage ungefähr: Die Quelle nennt sie nur auf rund 100 Meter genau.');
  });

  it('shows the start view and one sentence when no charging data is there', async () => {
    mockApi({ '/api/live': { ...live, generatedAt: new Date().toISOString(), charging: { ...live.charging, sites: [], chargePoints: null, live: false, available: null, occupied: null } } });
    const user = userEvent.setup();
    render(<HomePage />);
    await user.click(await screen.findByRole('button', { name: 'Ladesäulen zeigen' }));
    expect(screen.getByTestId('lade-summe')).toHaveTextContent('Gerade sind keine Daten zu Ladesäulen da.');
    expect(city?.overview?.points).toEqual([]);
    expect(city?.pois).toEqual([]);
  });

  it('measures distances from the remembered house', async () => {
    window.localStorage.setItem(HOME_KEY, JSON.stringify({ street: 'Beispielweg', number: '1', x: 0, z: 0, buildings: [], sources: ['lod2'] }));
    mockApi();
    const user = userEvent.setup();
    render(<HomePage />);
    await user.click(await screen.findByRole('button', { name: 'Ladesäulen zeigen' }));
    expect(screen.getByRole('button', { name: /Augsburger Str\. 82/ })).toHaveTextContent(/frei · \d[\d,.]* k?m/);
    expect(screen.getByRole('region', { name: 'Ansicht Ladesäulen' })).toHaveTextContent('Entfernung von „Mein Haus“ (Luftlinie).');
  });

  it('shows all roofs with their installed power, without names, and loads the plants only then', async () => {
    const fetchMock = mockApi({ '/api/plants': plants });
    const user = userEvent.setup();
    render(<HomePage />);
    await user.click(await screen.findByRole('button', { name: 'Dächer zeigen' }));
    const card = screen.getByRole('region', { name: 'Ansicht Dächer' });
    await waitFor(() => expect(within(card).getByTestId('dach-zahl')).toHaveTextContent('5 Dächer sind in der Stadt zu sehen.'));
    expect(fetchMock.mock.calls.map(([url]) => String(url)).filter((url) => url === '/api/plants')).toHaveLength(1);
    expect(card).toHaveTextContent('Private Dächer zeigen wir nicht einzeln. Sie stecken nur im Gesamtwert.');
    expect(city?.overview).toMatchObject({ hide: null });
    expect(city?.overview?.points).toHaveLength(5);
    expect(city?.pois?.map((sign) => sign.name)).toEqual(['331 kW', '237 kW', '744 kW', '83 kW', '37 kW']);
    // Kein Firmenname und nichts außer Dachanlagen: weder am Schild noch im Namen des Knopfs oder in der Karte
    const names = (plants as { plants: { features: { properties: { name: string } }[] } }).plants.features.map((feature) => feature.properties.name);
    const shown = JSON.stringify([city?.pois, city?.poiGroup?.(city.pois ?? [])]) + (card.textContent ?? '');
    for (const name of names) {
      expect(shown).not.toContain(name);
    }

    const [first] = city?.pois ?? [];
    act(() => city?.onPoiPick?.(first?.id ?? ''));
    expect(city?.roofPick).toEqual({ id: first?.id });
    act(() => city?.onRoofPick?.({ set: 'lod2', i: 0, j: 0, index: 1, height: 9, estimated: false, x: 10, z: 20 }));
    expect(await screen.findByRole('region', { name: 'Gewähltes Haus' })).toBeInTheDocument();
    expect(city?.overview).toBeNull();
    expect(city?.target).toMatchObject({ x: 10, z: 20, framed: 'house' });
  });

  it('says so when the plants cannot be loaded', async () => {
    mockApi({ '/api/plants': 503 });
    const user = userEvent.setup();
    render(<HomePage />);
    await user.click(await screen.findByRole('button', { name: 'Dächer zeigen' }));
    await waitFor(() => expect(screen.getByTestId('dach-zahl')).toHaveTextContent('Gerade sind keine Daten zu einzelnen Dachanlagen da.'));
    expect(city?.overview).toBeNull();
  });

  it('keeps the fixed views of station and sky', async () => {
    mockApi();
    const user = userEvent.setup();
    render(<HomePage />);
    await user.click(await screen.findByRole('button', { name: 'Bahnhof zeigen' }));
    expect(city?.target).toMatchObject(PLACES.station);
    expect(city?.overview).toBeNull();
    await user.click(value('Himmel'));
    expect(city?.target).toMatchObject(PLACES.sky);
    expect(screen.getByRole('region', { name: 'Ansicht Himmel' })).toBeInTheDocument();
  });

  it('passes the rectangles of the panels to the town', async () => {
    mockApi();
    render(<HomePage />);
    await screen.findByRole('heading', { level: 1, name: /^Der nächste Zug nach Kempten kommt in neun Minuten\./ });
    // jsdom kennt kein Layout: Alle Rechtecke sind leer, also bleibt die Liste leer; „Nur Stadt“ sperrt nie etwas
    expect(city?.blocked).toEqual([]);
    expect(document.querySelectorAll('[data-block]').length).toBeGreaterThanOrEqual(3);
  });

  it('marks the open menu as a passing panel: the signs beside it stay where they are', async () => {
    mockApi();
    // jsdom kennt kein Layout: jedes Element 100 × 40 px, verborgene (hidden) keins
    const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const shown = this.closest('[hidden]') === null;
      return new DOMRect(0, 0, shown ? 100 : 0, shown ? 40 : 0);
    });
    render(<HomePage />);
    await screen.findByRole('heading', { level: 1, name: /^Der nächste Zug nach Kempten kommt in neun Minuten\./ });
    await waitFor(() => expect(city?.blocked?.length).toBeGreaterThanOrEqual(3));
    expect(city?.blocked?.some((panel) => panel.passing === true)).toBe(false);
    const lasting = city?.blocked ?? [];

    await userEvent.click(screen.getAllByRole('button', { name: 'Menü öffnen' })[0] as HTMLElement);
    await waitFor(() => expect(city?.blocked?.filter((panel) => panel.passing === true)).toHaveLength(1));
    expect(city?.blocked?.filter((panel) => panel.passing !== true)).toEqual(lasting);
    rect.mockRestore();
  });
});
