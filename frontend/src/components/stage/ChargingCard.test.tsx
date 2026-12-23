import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { ChargingSite, LiveResponse } from '../../api/types';
import { fixture } from '../../test/api';
import { ChargingCard, pointsText } from './ChargingCard';

const live = fixture<LiveResponse>('/api/live');
// Die Fixture stammt aus einer Antwort ohne Ladepunkte je Standort; die Zahlen hier sind selbst gebaut
const site = (points: Partial<ChargingSite>): ChargingSite => ({ ...(live.charging.sites[0] as ChargingSite), ...points });

describe('pointsText', () => {
  it('counts only points with a known state and names the silent ones', () => {
    expect(pointsText(site({ available: 1, occupied: 1, withoutStatus: 0 }))).toBe('1 von 2 Ladepunkten frei.');
    expect(pointsText(site({ available: 0, occupied: 1, withoutStatus: 1 }))).toBe(
      '0 von 1 Ladepunkt frei. 1 Ladepunkt meldet keinen Status oder ist außer Betrieb.',
    );
    expect(pointsText(site({ available: 0, occupied: 0, withoutStatus: 2 }))).toBe('2 Ladepunkte melden keinen Status oder sind außer Betrieb.');
  });

  it('says nothing without numbers', () => {
    expect(pointsText(site({}))).toBeNull();
    expect(pointsText(site({ available: null, occupied: null, withoutStatus: null }))).toBeNull();
    expect(pointsText(site({ available: 0, occupied: 0, withoutStatus: 0 }))).toBeNull();
  });
});

describe('ChargingCard', () => {
  it('names the site, its state, its points, source and time', async () => {
    const onClose = vi.fn();
    render(<ChargingCard site={site({ available: 1, occupied: 1, withoutStatus: 0 })} block={live.charging} onClose={onClose} />);

    const card = screen.getByRole('region', { name: 'Gewählte Ladesäule' });
    expect(card).toHaveTextContent('Musterstraße 1');
    expect(card).toHaveTextContent('Ladesäule: frei. 1 von 2 Ladepunkten frei.');
    expect(card).toHaveTextContent('Quelle: Singoldstrom (Ladesäulenregister). Stand 19:15 Uhr.');
    await userEvent.click(screen.getByRole('button', { name: 'Auswahl schließen' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('shows a site without name or numbers and says when the data is old or missing', () => {
    const { rerender } = render(
      <ChargingCard site={site({ name: null, state: 'unknown' })} block={{ ...live.charging, stale: true }} onClose={() => undefined} />,
    );
    const card = screen.getByRole('region', { name: 'Gewählte Ladesäule' });
    expect(card).toHaveTextContent('LadesäuleLadesäule: kein Status');
    expect(card).toHaveTextContent('Veraltet, letzter Stand 19:15 Uhr.');

    rerender(<ChargingCard site={site({ state: 'unknown' })} block={{ ...live.charging, stale: true, updatedAt: null }} onClose={() => undefined} />);
    expect(card).toHaveTextContent('Keine aktuellen Daten.');
  });
});
