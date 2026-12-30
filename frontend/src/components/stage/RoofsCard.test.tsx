import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { LiveResponse } from '../../api/types';
import { fixture } from '../../test/api';
import { RoofsCard, roofsNow } from './RoofsCard';

const live = fixture<LiveResponse>('/api/live');
const value = live.values.find((entry) => entry.key === 'roofs') as LiveResponse['values'][number];

describe('roofsNow', () => {
  it('names the power now and its share of the installed power', () => {
    expect(roofsNow({ pvKw: 5370, installedKwp: 21480, stale: false }, 20)).toEqual({
      title: '5\u202f370 kW',
      text: 'Jetzt etwa 5\u202f370 kW (geschätzt), das sind 25 % der installierten Leistung von 21\u202f480 kW.',
    });
  });

  it('says that the sun has set instead of a bare zero', () => {
    expect(roofsNow({ pvKw: 0, installedKwp: 21480, stale: false }, -12)).toEqual({
      title: 'Die Sonne ist untergegangen',
      text: 'Die Sonne ist untergegangen, die Dächer liefern gerade nichts. Installiert sind 21\u202f480 kW.',
    });
    // Am Tag unter Schnee bleibt die Null eine Zahl
    expect(roofsNow({ pvKw: 0, installedKwp: 21480, stale: false }, 10).title).toBe('0 kW');
  });

  it('says when numbers are missing', () => {
    expect(roofsNow({ pvKw: null, installedKwp: null, stale: false }, 20)).toEqual({ title: 'keine aktuellen Daten', text: 'Zur jetzigen Leistung gibt es keine aktuellen Daten.' });
    expect(roofsNow({ pvKw: 300, installedKwp: 21480, stale: true }, 20).title).toBe('keine aktuellen Daten');
    expect(roofsNow({ pvKw: 300, installedKwp: null, stale: false }, null).text).toBe('Jetzt etwa 300 kW (geschätzt).');
  });
});

describe('RoofsCard', () => {
  it('shows power, the number of roofs and that private roofs stay out', async () => {
    const onClose = vi.fn();
    render(<RoofsCard value={value} solar={live.solar} sunElevation={-20} roofs={47} onClose={onClose} />);
    const card = screen.getByRole('region', { name: 'Ansicht Dächer' });
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Dächer: Die Sonne ist untergegangen');
    expect(screen.getByTestId('dach-zahl')).toHaveTextContent('47 Dächer sind in der Stadt zu sehen. Am Schild steht die installierte Leistung, nicht die jetzige');
    expect(card).toHaveTextContent('Private Dächer zeigen wir nicht einzeln. Sie stecken nur im Gesamtwert.');
    expect(card).toHaveTextContent('Quelle: Singoldstrom (Marktstammdatenregister, Open-Meteo). Stand 18:15 Uhr.');
    await userEvent.click(screen.getByRole('button', { name: 'Ansicht schließen, ganze Stadt zeigen' }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('covers one roof, none, loading and no answer', () => {
    const { rerender } = render(<RoofsCard value={value} solar={live.solar} sunElevation={null} roofs={1} onClose={() => undefined} />);
    expect(screen.getByTestId('dach-zahl')).toHaveTextContent('Ein Dach ist in der Stadt zu sehen.');
    rerender(<RoofsCard value={value} solar={live.solar} sunElevation={null} roofs={0} onClose={() => undefined} />);
    expect(screen.getByTestId('dach-zahl')).toHaveTextContent('weist Singoldstrom gerade keine Dachanlage einzeln aus');
    rerender(<RoofsCard value={value} solar={live.solar} sunElevation={null} roofs={null} onClose={() => undefined} />);
    expect(screen.getByTestId('dach-zahl')).toHaveTextContent('Die Dächer werden geladen …');
    rerender(<RoofsCard value={value} solar={{ ...live.solar, stale: true, updatedAt: null }} sunElevation={null} roofs="none" onClose={() => undefined} />);
    expect(screen.getByTestId('dach-zahl')).toHaveTextContent('Gerade sind keine Daten zu einzelnen Dachanlagen da.');
    expect(screen.getByRole('region')).toHaveTextContent('Keine aktuellen Daten.');
  });
});
