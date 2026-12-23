import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { HOME_KEY } from '../../search/house';
import { mockCity } from '../../test/city';
import { HouseFinder } from './HouseFinder';

describe('HouseFinder', () => {
  it('offers places as targets and plans a way from a found house', async () => {
    mockCity();
    const user = userEvent.setup();
    const onPlace = vi.fn();
    const onRoute = vi.fn();
    render(<HouseFinder onPlace={onPlace} onRoute={onRoute} />);
    await user.type(screen.getByLabelText('Adresse suchen'), 'singoldwelle');
    const places = await screen.findByRole('list', { name: 'Orte als Ziel' });
    expect(places).toHaveTextContent('Ziel: Freibad Singoldwelle (Bad)');
    await user.click(within(places).getByRole('button'));
    expect(onPlace).toHaveBeenCalledWith(expect.objectContaining({ name: 'Freibad Singoldwelle', kind: 'pool' }));

    await user.type(screen.getByLabelText('Adresse suchen'), 'augsburger strase 1');
    await user.click(within(await screen.findByRole('list', { name: 'Treffer' })).getAllByRole('button')[0] as HTMLElement);
    await user.click(screen.getByRole('button', { name: 'Zum Bahnhof' }));
    expect(onRoute).toHaveBeenCalledWith('station', expect.objectContaining({ label: expect.stringMatching(/^Augsburger Straße 1/) as unknown }));
  });

  it('finds an address despite a typo, shows its height and remembers it', async () => {
    const fetchMock = mockCity();
    const user = userEvent.setup();
    const onChosen = vi.fn();
    render(<HouseFinder onChosen={onChosen} />);

    // Adressen laden erst beim Tippen
    expect(fetchMock).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText('Adresse suchen'), 'augsburger strase 1');
    const hits = await screen.findByRole('list', { name: 'Treffer' });
    await user.click(within(hits).getAllByRole('button')[0] as HTMLElement);

    expect(screen.getByText(/^Augsburger Straße 1/)).toBeInTheDocument();
    expect(onChosen).toHaveBeenCalledOnce();
    expect(await screen.findByText(/^\d+,\d m hoch$/)).toBeInTheDocument();
    expect(screen.getByText(/^Adresse: /)).toHaveTextContent('Bayerische Vermessungsverwaltung');

    await user.click(screen.getByRole('button', { name: 'Als mein Haus merken' }));
    expect(window.localStorage.getItem(HOME_KEY)).toContain('Augsburger Straße');
    expect(screen.getByText('(gemerkt)')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Nicht mehr merken' }));
    expect(window.localStorage.getItem(HOME_KEY)).toBeNull();
  });

  it('marks the height of a house known only from OpenStreetMap as estimated', async () => {
    mockCity();
    const user = userEvent.setup();
    render(<HouseFinder />);
    await user.type(screen.getByLabelText('Adresse suchen'), 'altmühlstr. 6');
    await user.click(within(await screen.findByRole('list', { name: 'Treffer' })).getAllByRole('button')[0] as HTMLElement);
    expect(await screen.findByText('etwa 5,7 m hoch (geschätzt)')).toBeInTheDocument();
  });

  it('shows the remembered house right away and says when nothing matches', async () => {
    window.localStorage.setItem(
      HOME_KEY,
      JSON.stringify({ street: 'Testweg', number: '2', x: 0, z: 0, buildings: [], sources: ['osm'] }),
    );
    mockCity();
    const user = userEvent.setup();
    render(<HouseFinder />);

    expect(screen.getByText(/^Testweg 2/)).toBeInTheDocument();
    expect(screen.getByText('(gemerkt)')).toBeInTheDocument();
    expect(screen.getByText('Höhe unbekannt')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Adresse suchen'), 'xyzxyz');
    expect(await screen.findByText('Keine Adresse gefunden.')).toBeInTheDocument();
  });

  it('reports when the addresses cannot be loaded', async () => {
    const fetchMock = mockCity();
    fetchMock.mockImplementation(() => Promise.resolve(new Response('', { status: 500 })));
    const user = userEvent.setup();
    render(<HouseFinder />);

    await user.click(screen.getByLabelText('Adresse suchen'));
    expect(await screen.findByText('Die Adressen konnten nicht geladen werden.')).toBeInTheDocument();
  });

  it('keeps the texts behind "Details" on the phone and the controls in view', async () => {
    window.localStorage.setItem(HOME_KEY, JSON.stringify({ street: 'Testweg', number: '2', x: 0, z: 0, buildings: [], sources: ['osm'], solar: 1 }));
    mockCity();
    const user = userEvent.setup();
    render(<HouseFinder onShow={vi.fn()} roof={{ sides: 2, registered: false, turnable: true }} />);

    // jsdom kennt kein CSS: Geprüft wird die Klasse, die unter sm ausblendet. Ab sm steht alles.
    const texts = () => [
      screen.getByText('Höhe unbekannt'),
      screen.getByText(/^Adresse: /),
      screen.getByText(/nur gezeichnet und zählen in keinem Wert mit/),
      screen.getByText('Gemerkt wird nur in diesem Browser, nichts davon geht an uns.'),
    ];
    const details = screen.getByRole('button', { name: 'Details' });
    expect(details).toHaveAttribute('aria-expanded', 'false');
    expect(details).toHaveClass('sm:hidden');
    for (const text of texts()) {
      expect(text).toHaveClass('max-sm:hidden');
    }
    // Was man in der Stadt sehen will, bleibt stehen
    for (const control of [screen.getByLabelText('Eigene Solarmodule'), screen.getByRole('button', { name: 'Dach drehen' }), screen.getByRole('button', { name: 'Zeigen' })]) {
      expect(control.closest('.max-sm\\:hidden')).toBeNull();
    }

    await user.click(details);
    expect(details).toHaveAttribute('aria-expanded', 'true');
    for (const text of texts()) {
      expect(text).not.toHaveClass('max-sm:hidden');
    }
    await user.click(details);
    expect(screen.getByText('Höhe unbekannt')).toHaveClass('max-sm:hidden');
  });

  describe('roof of my house', () => {
    const home = { street: 'Testweg', number: '2', x: 0, z: 0, buildings: [], sources: ['osm'] };
    const stored = () => JSON.parse(window.localStorage.getItem(HOME_KEY) ?? 'null') as Record<string, unknown> | null;

    it('sets own modules and turns an estimated roof, kept in localStorage only', async () => {
      window.localStorage.setItem(HOME_KEY, JSON.stringify({ ...home, solar: 1 }));
      mockCity();
      const user = userEvent.setup();
      render(<HouseFinder roof={{ sides: 2, registered: false, turnable: true }} />);

      const modules = screen.getByLabelText('Eigene Solarmodule');
      expect(modules).toHaveValue('1');
      expect(within(modules).getAllByRole('option').map((option) => option.textContent)).toEqual(['keine', 'Sonnenseite', 'andere Seite', 'beide Seiten']);
      await user.selectOptions(modules, 'beide Seiten');
      expect(stored()).toMatchObject({ street: 'Testweg', solar: 3, roofTurned: false });

      await user.click(screen.getByRole('button', { name: 'Dach drehen' }));
      expect(screen.getByRole('button', { name: 'Dach gedreht' })).toHaveAttribute('aria-pressed', 'true');
      expect(stored()).toMatchObject({ solar: 3, roofTurned: true });
      expect(screen.getByText(/nur gezeichnet und zählen in keinem Wert mit.*geschätzt, nicht vermessen/)).toBeInTheDocument();

      // Vergessen und neu merken: Die Einstellungen sind weg
      await user.click(screen.getByRole('button', { name: 'Nicht mehr merken' }));
      expect(stored()).toBeNull();
      expect(screen.queryByLabelText('Eigene Solarmodule')).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Als mein Haus merken' }));
      expect(stored()).toEqual(home);
      expect(screen.getByLabelText('Eigene Solarmodule')).toHaveValue('0');
    });

    it('flies to the remembered house on request', async () => {
      window.localStorage.setItem(HOME_KEY, JSON.stringify(home));
      mockCity();
      const onShow = vi.fn();
      render(<HouseFinder onShow={onShow} />);
      await userEvent.click(screen.getByRole('button', { name: 'Zeigen' }));
      expect(onShow).toHaveBeenCalledWith(home);
    });

    it('offers only what the roof allows', () => {
      // Gespeichert sind beide Seiten, das Dach hat nur eine
      window.localStorage.setItem(HOME_KEY, JSON.stringify({ ...home, solar: 3 }));
      mockCity();
      const { rerender } = render(<HouseFinder roof={{ sides: 1, registered: false, turnable: false }} />);
      expect(within(screen.getByLabelText('Eigene Solarmodule')).getAllByRole('option')).toHaveLength(2);
      expect(screen.getByLabelText('Eigene Solarmodule')).toHaveValue('1');
      expect(screen.queryByRole('button', { name: 'Dach drehen' })).not.toBeInTheDocument();

      rerender(<HouseFinder roof={{ sides: 2, registered: true, turnable: false }} />);
      expect(screen.queryByLabelText('Eigene Solarmodule')).not.toBeInTheDocument();
      expect(screen.getByText('Auf diesem Dach liegt schon eine Anlage, die Singoldstrom einzeln ausweist.')).toBeInTheDocument();

      rerender(<HouseFinder roof={{ sides: 0, registered: false, turnable: false }} />);
      expect(screen.queryByLabelText('Eigene Solarmodule')).not.toBeInTheDocument();
      rerender(<HouseFinder roof={null} />);
      expect(screen.queryByLabelText('Eigene Solarmodule')).not.toBeInTheDocument();
    });
  });
});
