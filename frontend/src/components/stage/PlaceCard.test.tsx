import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { LiveResponse } from '../../api/types';
import { fixture } from '../../test/api';
import { PLACE_TEXTS, PlaceCard } from './PlaceCard';

const live = fixture<LiveResponse>('/api/live');
const station = { ...(live.values.find((value) => value.key === 'station') as LiveResponse['values'][number]), key: 'station' as const };

describe('PlaceCard', () => {
  it('explains the view and names source and time of the data', async () => {
    const onClose = vi.fn();
    render(<PlaceCard value={station} block={live.trains} onClose={onClose} />);

    const card = screen.getByRole('region', { name: 'Ansicht Bahnhof' });
    expect(card).toHaveTextContent('Bahnhof: 18:26');
    expect(card).toHaveTextContent(PLACE_TEXTS.station);
    expect(card).toHaveTextContent('Quelle: Singoldtakt (DB InfraGO AG, OpenBoards). Stand 18:15 Uhr.');
    expect(screen.getByRole('link', { name: 'Was ist echt?' })).toHaveAttribute('href', '/methodik');

    await userEvent.click(screen.getByRole('button', { name: 'Ansicht schließen, ganze Stadt zeigen' }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('says when the data is stale or missing', () => {
    const { rerender } = render(<PlaceCard value={station} block={{ ...live.trains, stale: true }} onClose={() => undefined} />);
    expect(screen.getByRole('region')).toHaveTextContent('Veraltet, letzter Stand 18:15 Uhr.');

    rerender(<PlaceCard value={station} block={{ ...live.trains, stale: true, updatedAt: null }} onClose={() => undefined} />);
    expect(screen.getByRole('region')).toHaveTextContent('Keine aktuellen Daten.');
  });
});
