import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { LiveResponse } from '../../api/types';
import { fixture } from '../../test/api';
import { PLACE_TEXTS, PlaceCard } from './PlaceCard';

const live = fixture<LiveResponse>('/api/live');
const charging = live.values.find((value) => value.key === 'charging') as LiveResponse['values'][number];

describe('PlaceCard', () => {
  it('explains the view and names source and time of the data', async () => {
    const onClose = vi.fn();
    render(<PlaceCard value={charging} block={live.charging} onClose={onClose} />);

    const card = screen.getByRole('region', { name: 'Ansicht Ladesäulen' });
    expect(card).toHaveTextContent('Ladesäulen: 1 von 4 frei');
    expect(card).toHaveTextContent(PLACE_TEXTS.charging);
    expect(card).toHaveTextContent('Quelle: Singoldstrom (Ladesäulenregister). Stand 19:15 Uhr.');
    expect(screen.getByRole('link', { name: 'Was ist echt?' })).toHaveAttribute('href', '/methodik');

    await userEvent.click(screen.getByRole('button', { name: 'Ansicht schließen, ganze Stadt zeigen' }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('says when the data is stale or missing', () => {
    const { rerender } = render(<PlaceCard value={charging} block={{ ...live.charging, stale: true }} onClose={() => undefined} />);
    expect(screen.getByRole('region')).toHaveTextContent('Veraltet, letzter Stand 19:15 Uhr.');

    rerender(<PlaceCard value={charging} block={{ ...live.charging, stale: true, updatedAt: null }} onClose={() => undefined} />);
    expect(screen.getByRole('region')).toHaveTextContent('Keine aktuellen Daten.');
  });
});
