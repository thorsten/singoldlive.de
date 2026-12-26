import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MethodologyPage } from './MethodologyPage';

describe('MethodologyPage', () => {
  it('explains the bus stops and the gap of the on-demand bus', () => {
    render(<MethodologyPage />);
    const heading = screen.getByRole('heading', { name: 'Bushaltestellen' });
    expect(heading).toHaveAttribute('id', 'haltestellen');
    const text = document.body.textContent ?? '';
    expect(text).toContain('Fahrplan abgelaufen');
    expect(text).toContain('Lücke: Die eigenen Haltepunkte des AktiVVo');
  });

  it('keeps the heading of the sources and sends to the one full list on /ueber', () => {
    render(<MethodologyPage />);
    expect(screen.getByRole('heading', { name: 'Quellen und Lizenzen' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Quellen unter „Über das Projekt“' })).toHaveAttribute('href', '/ueber#quellen');
  });

  it('explains where the opening hours come from and how the states are computed', () => {
    render(<MethodologyPage />);
    expect(screen.getByRole('heading', { name: 'Orte und Öffnungszeiten' })).toHaveAttribute('id', 'orte');
    const text = document.body.textContent ?? '';
    expect(text).toContain('Stand des Kartenauszugs vom 22.12.2026');
    expect(text).toContain('wie Freiwillige sie dort eingetragen haben');
    expect(text).toContain('mit Mariä Himmelfahrt');
    expect(text).toContain('„kann heute früher schließen“');
    expect(text).toContain('Lieber unbekannt als falsch offen.');
    expect(text).toContain('Alles ohne Gewähr.');
    expect(text).toContain('Defibrillatoren erscheinen erst, wenn sie vor Ort bestätigt sind');
  });
});
