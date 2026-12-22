import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { HOME_KEY } from '../../search/house';
import { mockCity } from '../../test/city';
import { HouseFinder } from './HouseFinder';

describe('HouseFinder', () => {
  it('finds an address despite a typo, shows its height and remembers it', async () => {
    const fetchMock = mockCity();
    const user = userEvent.setup();
    render(<HouseFinder />);

    // Adressen laden erst beim Tippen
    expect(fetchMock).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText('Adresse suchen'), 'augsburger strase 1');
    const hits = await screen.findByRole('list', { name: 'Treffer' });
    await user.click(within(hits).getAllByRole('button')[0] as HTMLElement);

    expect(screen.getByText(/^Augsburger Straße 1/)).toBeInTheDocument();
    expect(await screen.findByText(/^\d+,\d m hoch$/)).toBeInTheDocument();
    expect(screen.getByText(/^Adresse: /)).toHaveTextContent('Bayerische Vermessungsverwaltung');

    await user.click(screen.getByRole('button', { name: 'Als mein Haus merken' }));
    expect(window.localStorage.getItem(HOME_KEY)).toContain('Augsburger Straße');
    expect(screen.getByText('(gemerkt)')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Nicht mehr merken' }));
    expect(window.localStorage.getItem(HOME_KEY)).toBeNull();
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
});
