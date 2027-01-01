import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Poi } from '../../places/pois';
import { PoiCard, websiteText } from './PoiCard';
import { PharmacyNote } from './PlacesList';

vi.mock('../../places/config', async (original) => ({
  ...(await original<typeof import('../../places/config')>()),
  // Selbst gesetzt, nur für den Test: So sähe der Hinweis mit geprüfter Adresse und Nummer aus
  PHARMACY_FINDER: { name: 'Notdienstsuche', url: 'https://www.example.org/notdienst', phone: '0800 0000000', checked: '2027-01-01' },
}));

const EVENING = new Date('2026-12-21T19:15:00+01:00');

// Selbst gebaute Beispiele
const poi = (patch: Partial<Poi>): Poi => ({
  id: 'n1',
  kind: 'defibrillator',
  detail: null,
  name: '',
  x: -325.2,
  z: -253.2,
  address: 'Raiffeisenstraße 1',
  hours: null,
  check: '2026-02-01',
  wheelchair: null,
  phone: null,
  website: null,
  indoor: true,
  place: null,
  note: 'In Raiffeisenbank',
  confirmed: '2027-01-10',
  ...patch,
});

describe('card of a place', () => {
  it('shows a defibrillator with its note verbatim, the check date and the hint for indoor devices', () => {
    render(<PoiCard poi={poi({})} now={EVENING} onClose={vi.fn()} onBack={null} onWalk={vi.fn()} />);
    const card = screen.getByRole('region', { name: 'Gewählter Ort' });
    expect(within(card).getByRole('heading', { level: 2 })).toHaveTextContent('Defibrillator');
    const block = within(card).getByTestId('defibrillator');
    expect(block).toHaveTextContent('Standort laut OpenStreetMap: In Raiffeisenbank');
    expect(block).toHaveTextContent('In OpenStreetMap geprüft im Februar 2026.');
    expect(block).toHaveTextContent('Im Gebäude: vermutlich nur zu Öffnungszeiten erreichbar.');
    expect(block).toHaveTextContent('Vor Ort bestätigt am 10. Januar 2027.');
    expect(within(card).getByTestId('zustand')).toHaveTextContent('keine Zeiten eingetragen');
    expect(within(card).queryByRole('table')).not.toBeInTheDocument();
  });

  it('leaves out the week when a place is open around the clock every day', () => {
    const fuel = poi({ kind: 'fuel', name: 'Tankautomat', hours: '24/7', note: null, indoor: false });
    render(<PoiCard poi={fuel} now={EVENING} onClose={vi.fn()} onBack={null} onWalk={vi.fn()} />);
    const card = screen.getByRole('region', { name: 'Gewählter Ort' });
    expect(within(card).getByTestId('zustand')).toHaveTextContent('rund um die Uhr offen');
    expect(within(card).queryByRole('table')).not.toBeInTheDocument();
    expect(card).not.toHaveTextContent('Eingetragen:');
  });

  it('offers „Wann habe ich Sonne?“ only when the page can show it', () => {
    const onSun = vi.fn();
    const { rerender } = render(<PoiCard poi={poi({})} now={EVENING} onClose={vi.fn()} onBack={null} onWalk={vi.fn()} onSun={onSun} />);
    screen.getByRole('button', { name: 'Wann habe ich Sonne?' }).click();
    expect(onSun).toHaveBeenCalledTimes(1);
    rerender(<PoiCard poi={poi({})} now={EVENING} onClose={vi.fn()} onBack={null} onWalk={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Wann habe ich Sonne?' })).not.toBeInTheDocument();
  });

  it('shows hours it does not understand verbatim, and the pharmacy finder once it is checked', () => {
    render(<PharmacyNote />);
    expect(screen.getByRole('link', { name: 'example.org/notdienst' })).toHaveAttribute('rel', 'noopener');
    expect(screen.getByRole('link', { name: '0800 0000000' })).toHaveAttribute('href', 'tel:08000000000');
    render(
      <PoiCard
        poi={poi({ kind: 'doctors', name: 'Praxis', note: null, confirmed: null, check: null, indoor: false, hours: 'nach Vereinbarung', wheelchair: 'limited' })}
        now={EVENING}
        onClose={vi.fn()}
        onBack={null}
        onWalk={vi.fn()}
      />,
    );
    const card = screen.getByRole('region', { name: 'Gewählter Ort' });
    expect(card).toHaveTextContent('Eingetragen: nach Vereinbarung');
    expect(card).toHaveTextContent('Zeiten laut OpenStreetMap, ohne Gewähr.');
    expect(card).not.toHaveTextContent('Rollstuhlgerecht');
  });

  it('shortens websites for the visible text', () => {
    expect(websiteText('https://www.example.org/')).toBe('example.org');
    expect(websiteText('http://m.example.org/a/')).toBe('m.example.org/a');
  });
});
