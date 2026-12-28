import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PrivacyPage } from './PrivacyPage';

describe('PrivacyPage', () => {
  // Stand bis 26.12.2026 als Absatz „Mein Haus“ im Menü; kurz steht der Hinweis am Stern der Hauskarte
  it('says in full that the star keeps a house in this browser only, and names the one exception', () => {
    render(<PrivacyPage />);
    const text = (document.body.textContent ?? '').replace(/\s+/g, ' ');
    expect(text).toContain('speichert Ihr Browser diese Adresse im lokalen Speicher (localStorage)');
    expect(text).toContain('Sie verlässt Ihr Gerät nicht, wird nicht an uns übertragen und dient nur der Anzeige');
    expect(text).toContain('an uns geht sie nur, wenn Sie sie selbst mit einer Meldung mitschicken');
    expect(text).toContain('eigene Solarmodule und ein gedrehtes Dach');
    expect(screen.getByRole('link', { name: 'Fehler melden' })).toHaveAttribute('href', '#fehler-melden');
    expect(screen.getByRole('heading', { name: 'Fehler melden' })).toHaveAttribute('id', 'fehler-melden');
  });

  it('says that the kiosk keeps the screen on and stores nothing', () => {
    render(<PrivacyPage />);
    expect(screen.getByRole('heading', { name: 'Kioskmodus' })).toBeInTheDocument();
    const text = (document.body.textContent ?? '').replace(/\s+/g, ' ');
    expect(text).toContain('bittet die Seite den Browser, den Bildschirm nicht abzuschalten');
    expect(text).toContain('Gespeichert oder übertragen wird dabei nichts');
  });

  it('says that the spot for the sun stays in the browser', () => {
    render(<PrivacyPage />);
    const text = (document.body.textContent ?? '').replace(/\s+/g, ' ');
    expect(text).toContain('Die Stelle, die Sie für „Wann habe ich Sonne?“ antippen, bleibt in Ihrem Browser.');
    expect(text).toContain('Die Stelle wird nicht übertragen und nicht gespeichert');
  });
});
