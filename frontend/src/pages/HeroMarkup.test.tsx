import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { fixtureClock, mockApi } from '../test/api';
import { HomePage } from './HomePage';

/**
 * Das erste HTML der Startseite steht dreimal: templates/_live_hero.html.twig (Server), frontend/e2e/server.mjs
 * (Testserver für Playwright und Lighthouse) und React. Weicht eine Kopie ab, ersetzt React beim Einhängen einen
 * anders gebauten Kopf, und Lighthouse zählt einen späten LCP (24.12.2026: Knopf „Orte“ fehlte im ersten HTML).
 * Verglichen wird der Aufbau von Kopf und Quellenzeile: Elemente, Klassen, aria-label, Platzhalter und das Ziel der
 * Links (neuer Tab). Text, Twig-Ausdrücke und der Inhalt der Überschrift bleiben außen vor, ebenso versteckte Teile
 * (die zugeklappte Menütafel).
 */
const root = join(__dirname, '..', '..', '..');
const SELECTORS = ['section[aria-labelledby="schlagzeile"]', 'p.absolute.bottom-1'];

function shape(element: Element, out: string[] = []): string[] {
  if (element.hasAttribute('hidden')) {
    return out;
  }
  const attributes = ['class', 'aria-label', 'placeholder', 'target', 'rel'].map((name) => `${name}=${(element.getAttribute(name) ?? '').trim().replace(/\s+/g, ' ')}`).join(' ');
  out.push(`${element.tagName.toLowerCase()} ${attributes}`);
  // Die Überschrift trägt je nach Antwort eine oder zwei Fassungen (kurz am Telefon); nur ihr eigenes Element zählt
  if (element.tagName !== 'H1') {
    for (const child of Array.from(element.children)) {
      shape(child, out);
    }
  }
  return out;
}

function parts(html: string): string[][] {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return SELECTORS.map((selector) => {
    const found = doc.querySelector(selector);
    if (found === null) {
      throw new Error(`${selector} fehlt`);
    }
    return shape(found);
  });
}

/** Twig: Ausdrücke und Anweisungen weg, der Aufbau bleibt */
function twig(): string {
  return readFileSync(join(root, 'templates', '_live_hero.html.twig'), 'utf8').replace(/\{%[\s\S]*?%\}|\{\{[\s\S]*?\}\}/g, '');
}

/** Testserver: das Markup steht in Template-Strings; Platzhalter ${…} weg, Strings aneinander */
function testServer(): string {
  const source = readFileSync(join(root, 'frontend', 'e2e', 'server.mjs'), 'utf8');
  const body = source.slice(source.indexOf('function liveHero'), source.indexOf('function liveNow'));
  return Array.from(body.matchAll(/`([^`]*)`/g), (match) => match[1] ?? '')
    .join('')
    .replace(/\$\{[^}]*\}/g, '');
}

describe('first HTML of the start page', () => {
  beforeEach(() => {
    fixtureClock();
  });

  it('builds head and source line like React, in Twig and in the test server', async () => {
    mockApi();
    const { container } = render(<HomePage />);
    await screen.findByRole('heading', { level: 1 });
    const react = parts(container.innerHTML);

    expect(parts(twig())).toEqual(react);
    expect(parts(testServer())).toEqual(react);
  });
});
