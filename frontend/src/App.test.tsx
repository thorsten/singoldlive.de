import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { fixtureClock, mockApi } from './test/api';
import { App, normalizePath } from './App';

describe('App', () => {
  beforeEach(() => {
    fixtureClock();
    mockApi();
  });

  it.each([
    ['/impressum', 'Impressum – SingoldLive', 'Impressum'],
    ['/datenschutz/', 'Datenschutz – SingoldLive', 'Datenschutz'],
    ['/methodik', 'Methodik – SingoldLive', 'Methodik'],
    ['/status', 'Status – SingoldLive', 'Status'],
    ['/gibt-es-nicht', 'Seite nicht gefunden – SingoldLive', 'Seite nicht gefunden'],
    // Eigenes Stück (lazy): Die Überschrift kommt einen Takt später
    ['/ueber', 'Über das Projekt – SingoldLive', 'Über das Projekt'],
  ])('renders %s', async (path, title, heading) => {
    render(<App path={path} />);
    expect(document.title).toBe(title);
    expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeInTheDocument();
  });

  it('renders the start page from the API', async () => {
    render(<App path="/" />);
    expect(document.title).toBe('SingoldLive – Schwabmünchen live in 3D');
    expect(await screen.findByRole('heading', { level: 1, name: 'Es schneit in Schwabmünchen.' })).toBeInTheDocument();
  });

  it('has no footer: pages, the link to the sources and the disclaimer are in the menu of the header', async () => {
    render(<App path="/impressum" />);
    expect(screen.queryByRole('contentinfo')).not.toBeInTheDocument();
    await userEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: 'Menü öffnen' }));
    const pages = screen.getByRole('navigation', { name: 'Weitere Seiten' });
    expect(within(pages).getByRole('link', { name: 'Methodik' })).toHaveAttribute('href', '/methodik');
    expect(within(pages).getByRole('link', { name: 'Quellen' })).toHaveAttribute('href', '/ueber#quellen');
    expect(pages.parentElement).toHaveTextContent(/kein Angebot der Bahn, der BRB oder der Stadt/i);
  });

  it('offers the menu on the start page, in the head card and next to the city controls', async () => {
    render(<App path="/" />);
    await screen.findByRole('heading', { level: 1, name: 'Es schneit in Schwabmünchen.' });
    expect(screen.queryByRole('banner')).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Menü öffnen' })).toHaveLength(2);
  });

  it('names the contact address of this site in the imprint', () => {
    render(<App path="/impressum" />);
    expect(screen.getByRole('link', { name: 'thorsten@singoldlive.de' })).toHaveAttribute('href', 'mailto:thorsten@singoldlive.de');
  });

  it('renders the kiosk on its own: no skip link, no header, no report form', async () => {
    const { container } = render(<App path="/kiosk" />);
    expect(document.title).toBe('Kiosk – SingoldLive');
    expect(await screen.findByRole('heading', { level: 1, name: 'Es schneit in Schwabmünchen.' })).toBeInTheDocument();
    expect(screen.queryByRole('banner')).not.toBeInTheDocument();
    expect(container.querySelectorAll('a, button, dialog')).toHaveLength(0);
    expect(screen.getAllByRole('main')).toHaveLength(1);
  });

  it('normalizes trailing slashes', () => {
    expect(normalizePath('')).toBe('/');
    expect(normalizePath('/impressum//')).toBe('/impressum');
  });
});
