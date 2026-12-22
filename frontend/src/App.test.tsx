import { render, screen } from '@testing-library/react';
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
  ])('renders %s', (path, title, heading) => {
    render(<App path={path} />);
    expect(document.title).toBe(title);
    expect(screen.getByRole('heading', { level: 1, name: heading })).toBeInTheDocument();
  });

  it('renders the start page from the API', async () => {
    render(<App path="/" />);
    expect(document.title).toBe('SingoldLive – Schwabmünchen live in 3D');
    expect(await screen.findByRole('heading', { level: 1, name: 'Es schneit in Schwabmünchen.' })).toBeInTheDocument();
  });

  it('names every source, the disclaimer and the legal links in the footer', () => {
    render(<App path="/impressum" />);
    const footer = screen.getByRole('contentinfo');
    expect(footer).toHaveTextContent('Quelle: DB InfraGO AG, OpenBoards');
    expect(footer).toHaveTextContent('Marktstammdatenregister');
    expect(footer).toHaveTextContent('Ladesäulenregister');
    expect(footer).toHaveTextContent('Bayerische Vermessungsverwaltung');
    expect(footer).toHaveTextContent(/kein Angebot der Bahn, der BRB oder der Stadt/i);
    expect(screen.getByRole('link', { name: '© OpenStreetMap-Mitwirkende' })).toHaveAttribute('href', 'https://www.openstreetmap.org/copyright');
    expect(screen.getByRole('link', { name: 'Methodik' })).toHaveAttribute('href', '/methodik');
    expect(screen.getByRole('link', { name: 'Status' })).toHaveAttribute('href', '/status');
    expect(screen.getByRole('link', { name: 'Impressum' })).toHaveAttribute('href', '/impressum');
  });

  it('names the contact address of this site in the imprint', () => {
    render(<App path="/impressum" />);
    expect(screen.getByRole('link', { name: 'thorsten@singoldlive.de' })).toHaveAttribute('href', 'mailto:thorsten@singoldlive.de');
  });

  it('normalizes trailing slashes', () => {
    expect(normalizePath('')).toBe('/');
    expect(normalizePath('/impressum//')).toBe('/impressum');
  });
});
