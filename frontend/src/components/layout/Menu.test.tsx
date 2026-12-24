import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { Menu } from './Menu';

describe('Menu', () => {
  it('stays closed until the button opens it', async () => {
    render(<Menu />);
    const button = screen.getByRole('button', { name: 'Menü öffnen' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('navigation', { name: 'Weitere Seiten' })).not.toBeInTheDocument();

    await userEvent.click(button);
    expect(screen.getByRole('button', { name: 'Menü schließen' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('navigation', { name: 'Weitere Seiten' })).toBeVisible();

    await userEvent.click(button);
    expect(screen.queryByRole('navigation', { name: 'Weitere Seiten' })).not.toBeInTheDocument();
  });

  it('links the pages and names every source and the disclaimer', async () => {
    render(<Menu />);
    await userEvent.click(screen.getByRole('button', { name: 'Menü öffnen' }));
    const links: [string, string][] = [
      ['Methodik', '/methodik'],
      ['Status', '/status'],
      ['Impressum', '/impressum'],
      ['Datenschutz', '/datenschutz'],
      ['© OpenStreetMap-Mitwirkende', 'https://www.openstreetmap.org/copyright'],
      ['Open-Meteo', 'https://open-meteo.com'],
      ['Deutscher Wetterdienst', 'https://www.dwd.de'],
      ['www.geodaten.bayern.de', 'https://www.geodaten.bayern.de'],
    ];
    for (const [name, href] of links) {
      expect(screen.getByRole('link', { name })).toHaveAttribute('href', href);
    }
    const panel = screen.getByRole('navigation', { name: 'Weitere Seiten' }).parentElement;
    expect(panel).toHaveTextContent('Quelle: DB InfraGO AG, OpenBoards');
    expect(panel).toHaveTextContent('Marktstammdatenregister');
    expect(panel).toHaveTextContent('Ladesäulenregister');
    expect(panel).toHaveTextContent('Buslinien: Augsburger Verkehrs- und Tarifverbund GmbH (AVV), CC BY 4.0, bearbeitet');
    expect(panel).toHaveTextContent('Radardaten: Deutscher Wetterdienst, bearbeitet (CC BY 4.0), über Bright Sky');
    expect(panel).toHaveTextContent('Bayerische Vermessungsverwaltung – www.geodaten.bayern.de (CC BY 4.0, bearbeitet)');
    // Datenschutzhinweis zum Merken (docs/DESIGN.md, Hauskarte)
    expect(panel).toHaveTextContent('Der Stern merkt ein Haus nur in diesem Browser (localStorage)');
    expect(screen.getByRole('link', { name: 'Mehr im Datenschutzhinweis' })).toHaveAttribute('href', '/datenschutz');
    expect(panel).toHaveTextContent(/kein Angebot der Bahn, der BRB oder der Stadt/i);
  });

  it('closes on Escape and gives the focus back to the button', async () => {
    render(<Menu />);
    await userEvent.click(screen.getByRole('button', { name: 'Menü öffnen' }));
    await userEvent.tab();
    expect(screen.getByRole('link', { name: 'Methodik' })).toHaveFocus();

    await userEvent.keyboard('{Escape}');
    expect(screen.getByRole('button', { name: 'Menü öffnen' })).toHaveFocus();
    expect(screen.queryByRole('link', { name: 'Methodik' })).not.toBeInTheDocument();
  });

  it('closes on a click outside, not on one inside', async () => {
    render(
      <>
        <Menu />
        <p>Stadt</p>
      </>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Menü öffnen' }));
    await userEvent.click(screen.getByText(/Wer das macht/));
    expect(screen.getByRole('navigation', { name: 'Weitere Seiten' })).toBeVisible();

    await userEvent.click(screen.getByText('Stadt'));
    expect(screen.queryByRole('navigation', { name: 'Weitere Seiten' })).not.toBeInTheDocument();
  });
});
