import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { Menu } from './Menu';

describe('Menu', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/');
  });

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

  it('links the pages, the sources on /ueber and names the disclaimer', async () => {
    render(<Menu />);
    await userEvent.click(screen.getByRole('button', { name: 'Menü öffnen' }));
    const pages = screen.getByRole('navigation', { name: 'Weitere Seiten' });
    const links: [string, string][] = [
      ['Über das Projekt', '/ueber'],
      ['Methodik', '/methodik'],
      ['Status', '/status'],
      ['Quellen', '/ueber#quellen'],
      ['Impressum', '/impressum'],
      ['Datenschutz', '/datenschutz'],
    ];
    expect(within(pages).getAllByRole('link').map((link) => [link.textContent, link.getAttribute('href')])).toEqual(links);
    // Eintrag vier ist das Formular, keine Seite
    expect(within(pages).getAllByRole('listitem').map((item) => item.textContent?.replace('·', ''))).toEqual([
      'Über das Projekt',
      'Methodik',
      'Status',
      'Fehler gefunden?',
      'Quellen',
      'Impressum',
      'Datenschutz',
    ]);
    const panel = pages.parentElement;
    expect(panel).toHaveTextContent('Privates Projekt, kein Angebot der Bahn, der BRB oder der Stadt.');
    // Die langen Absätze sind umgezogen: Quellen nach /ueber#quellen, „Mein Haus“ in die Hauskarte und nach /datenschutz
    expect(panel).not.toHaveTextContent(/Woher die Daten kommen|Mein Haus|Wer das macht/);
    // Schilder der Stadt weichen der Tafel, die anderen bleiben stehen (engine/signLayout.ts)
    expect(panel).toHaveAttribute('data-block', 'passing');
  });

  it('marks the current page, with or without a trailing slash, and nothing on the start page', async () => {
    render(<Menu />);
    await userEvent.click(screen.getByRole('button', { name: 'Menü öffnen' }));
    expect(document.querySelector('[aria-current]')).toBeNull();
    cleanup();

    for (const [path, name] of [
      ['/ueber', 'Über das Projekt'],
      ['/methodik/', 'Methodik'],
      ['/datenschutz', 'Datenschutz'],
    ] as const) {
      window.history.replaceState(null, '', path);
      render(<Menu />);
      await userEvent.click(screen.getByRole('button', { name: 'Menü öffnen' }));
      expect([...document.querySelectorAll('[aria-current="page"]')].map((element) => element.textContent)).toEqual([name]);
      cleanup();
    }
  });

  it('closes after a click on a link: the sources on /ueber only jump, the page does not load again', async () => {
    window.history.replaceState(null, '', '/ueber');
    render(<Menu />);
    await userEvent.click(screen.getByRole('button', { name: 'Menü öffnen' }));
    const sources = screen.getByRole('link', { name: 'Quellen' });
    // jsdom lädt keine Seiten; der Sprung auf derselben Seite bleibt
    sources.addEventListener('click', (event) => event.preventDefault());
    await userEvent.click(sources);
    expect(screen.queryByRole('navigation', { name: 'Weitere Seiten' })).not.toBeInTheDocument();
  });

  it('closes on Escape and gives the focus back to the button', async () => {
    render(<Menu />);
    await userEvent.click(screen.getByRole('button', { name: 'Menü öffnen' }));
    await userEvent.tab();
    expect(screen.getByRole('link', { name: 'Über das Projekt' })).toHaveFocus();

    await userEvent.keyboard('{Escape}');
    expect(screen.getByRole('button', { name: 'Menü öffnen' })).toHaveFocus();
    expect(screen.queryByRole('link', { name: 'Über das Projekt' })).not.toBeInTheDocument();
  });

  it('closes on a click outside, not on one inside', async () => {
    render(
      <>
        <Menu />
        <p>Stadt</p>
      </>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Menü öffnen' }));
    await userEvent.click(screen.getByText(/Privates Projekt/));
    expect(screen.getByRole('navigation', { name: 'Weitere Seiten' })).toBeVisible();

    await userEvent.click(screen.getByText('Stadt'));
    expect(screen.queryByRole('navigation', { name: 'Weitere Seiten' })).not.toBeInTheDocument();
  });
});
