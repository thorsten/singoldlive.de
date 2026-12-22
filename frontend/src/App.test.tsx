import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App, normalizePath } from './App';

describe('App', () => {
  it.each([
    ['/', 'Singoldlive – Schwabmünchen live in 3D', 'Schwabmünchen, live in 3D'],
    ['/impressum', 'Impressum – Singoldlive', 'Impressum'],
    ['/datenschutz/', 'Datenschutz – Singoldlive', 'Datenschutz'],
    ['/gibt-es-nicht', 'Seite nicht gefunden – Singoldlive', 'Seite nicht gefunden'],
  ])('renders %s', (path, title, heading) => {
    render(<App path={path} />);
    expect(document.title).toBe(title);
    expect(screen.getByRole('heading', { level: 1, name: heading })).toBeInTheDocument();
  });

  it('shows the disclaimer and the legal links in the footer', () => {
    render(<App path="/" />);
    const footer = screen.getByRole('contentinfo');
    expect(footer).toHaveTextContent(/kein Angebot der Bahn, der BRB oder der Stadt/i);
    expect(screen.getByRole('link', { name: 'Impressum' })).toHaveAttribute('href', '/impressum');
    expect(screen.getByRole('link', { name: 'Datenschutz' })).toHaveAttribute('href', '/datenschutz');
  });

  it('normalizes trailing slashes', () => {
    expect(normalizePath('')).toBe('/');
    expect(normalizePath('/impressum//')).toBe('/impressum');
  });
});
