import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fixtureClock, mockApi } from './test/api';
import { App, normalizePath, whenLoaded } from './App';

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
    expect(await screen.findByRole('heading', { level: 1, name: /^Der nächste Zug nach Kempten kommt in neun Minuten\./ })).toBeInTheDocument();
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
    await screen.findByRole('heading', { level: 1, name: /^Der nächste Zug nach Kempten kommt in neun Minuten\./ });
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
    expect(await screen.findByRole('heading', { level: 1, name: /^Der nächste Zug nach Kempten kommt in neun Minuten\./ })).toBeInTheDocument();
    expect(screen.queryByRole('banner')).not.toBeInTheDocument();
    expect(container.querySelectorAll('a, button, dialog')).toHaveLength(0);
    expect(screen.getAllByRole('main')).toHaveLength(1);
  });

  it('normalizes trailing slashes', () => {
    expect(normalizePath('')).toBe('/');
    expect(normalizePath('/impressum//')).toBe('/impressum');
  });
});

describe('whenLoaded', () => {
  beforeEach(() => {
    fixtureClock();
    mockApi();
  });

  it('starts pages of the main bundle at once', () => {
    const start = vi.fn();
    whenLoaded('/methodik', start);
    whenLoaded('/gibt-es-nicht', start);
    expect(start).toHaveBeenCalledTimes(2);
  });

  it('starts a page with its own chunk once the chunk is there, and the first render already has the text', async () => {
    const start = vi.fn();
    whenLoaded('/ueber/', start);
    expect(start).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(start).toHaveBeenCalledTimes(1));

    // Ohne Warten: kein leeres Bild hinter dem Suspense
    render(<App path="/ueber" />);
    expect(screen.getByRole('heading', { level: 1, name: 'Über das Projekt' })).toBeInTheDocument();
  });

  it('draws the kiosk in the first render once its chunk is there', async () => {
    const start = vi.fn();
    whenLoaded('/kiosk', start);
    await vi.waitFor(() => expect(start).toHaveBeenCalledTimes(1));
    const { container } = render(<App path="/kiosk" />);
    expect(container).not.toBeEmptyDOMElement();
  });
});
