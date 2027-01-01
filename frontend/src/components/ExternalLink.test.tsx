import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ExternalLink } from './ExternalLink';

const src = join(__dirname, '..');
const root = join(src, '..', '..');

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return sources(path);
    }
    return /\.tsx$/.test(entry.name) && !/\.test\.tsx$/.test(entry.name) ? [path] : [];
  });
}

describe('ExternalLink', () => {
  it('opens in a new tab without handing over the window', () => {
    render(<ExternalLink href="https://www.example.org/" className="text-lime">Beispiel</ExternalLink>);

    const link = screen.getByRole('link', { name: 'Beispiel' });
    expect(link).toHaveAttribute('href', 'https://www.example.org/');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener');
    expect(link).toHaveClass('text-lime');
  });

  it('is the only way the frontend writes a link with a fixed outside address', () => {
    const plain = sources(src).filter((path) => /<a\b[^>]*href="https?:/.test(readFileSync(path, 'utf8')));

    expect(plain.map((path) => path.slice(src.length + 1))).toEqual([]);
  });

  it('gives every outside link in the first HTML of server and test server a new tab', () => {
    for (const file of [join(root, 'templates', '_live_hero.html.twig'), join(root, 'frontend', 'e2e', 'server.mjs')]) {
      const outside = readFileSync(file, 'utf8').match(/<a\b[^>]*href="https?:[^>]*>/g) ?? [];

      expect(outside.length).toBeGreaterThan(0);
      for (const tag of outside) {
        expect(tag).toContain('target="_blank" rel="noopener"');
      }
    }
  });
});
