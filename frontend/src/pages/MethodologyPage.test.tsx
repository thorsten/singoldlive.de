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

  it('says what of the trees is measured, estimated and drawn', () => {
    render(<MethodologyPage />);
    expect(screen.getByRole('heading', { name: 'Bäume' })).toHaveAttribute('id', 'baeume');
    const text = document.body.textContent ?? '';
    expect(text).toContain('Standort und Höhe der Bäume ab etwa 5,5 m (amtlich)');
    expect(text).toContain('die Breite der Baumkronen (aus der Höhe)');
    expect(text).toContain('Form und Farbe der Bäume');
    expect(text).toContain('Neu gepflanzte und gefällte Bäume können abweichen');
  });

  it('explains how the sun at a spot is computed and what the page does not know', () => {
    render(<MethodologyPage />);
    expect(screen.getByRole('heading', { name: 'Wann habe ich Sonne?' })).toHaveAttribute('id', 'sonne');
    const text = document.body.textContent ?? '';
    expect(text).toContain('Abschnitte von fünf Minuten');
    expect(text).toContain('Sonne, hinter Bäumen, Schatten');
    expect(text).toContain('Alles gilt bei freiem Himmel');
    expect(text).toContain('Bäume unter etwa 5,5 Metern kennt die Seite nicht');
    expect(text).toContain('Ein Gutachten ist das nicht');
    expect(text).toContain('Sie wird nicht übertragen und nicht gespeichert');
  });

  it('says that the tour of the kiosk is drawn and shows the same values as the start page', () => {
    render(<MethodologyPage />);
    expect(screen.getByRole('heading', { name: 'Kioskmodus' })).toHaveAttribute('id', 'kiosk');
    const text = (document.body.textContent ?? '').replace(/\s+/g, ' ');
    expect(text).toContain('Der Rundflug ist gezeichnet');
    expect(text).toContain('in 4 Minuten und 40 Sekunden einmal um die Stadt');
    expect(text).toContain('dieselben wie auf der Startseite');
  });

  it('says what of the weather warnings is shown, what is not, and when they count as stale', () => {
    render(<MethodologyPage />);
    expect(screen.getByRole('heading', { name: 'Amtliche Wetterwarnungen' })).toHaveAttribute('id', 'warnungen');
    const text = (document.body.textContent ?? '').replace(/\s+/g, ' ');
    expect(text).toContain('Warnzelle 809772200');
    expect(text).toContain('im Wortlaut des Deutschen Wetterdienstes');
    expect(text).toContain('Was wir nicht zeigen: Testmeldungen und Übungen');
    expect(text).toContain('Gelingt 15 Minuten lang kein Abruf');
    expect(text).toContain('„Keine amtliche Wetterwarnung“ steht dort nur nach einem frischen Abruf ohne Warnung');
    expect(text).toContain('SingoldLive ist kein Warndienst');
    // The table of stale limits and the first rule of the headline
    expect(screen.getByRole('row', { name: /^Wetterwarnungen 5 Minuten 15 Minuten/ })).toBeInTheDocument();
    const rules = screen.getByText('Der nächste Zug in höchstens 20 Minuten fällt aus.').closest('ol');
    expect(rules?.querySelectorAll('li')).toHaveLength(8);
    expect(rules?.querySelector('li')?.textContent).toContain('amtliche Wetterwarnung ab Stufe 3 von 4');
    expect(text).toContain('Beginn und Ende einer amtlichen Wetterwarnung');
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
