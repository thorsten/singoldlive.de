import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { StatusResponse } from '../api/types';
import { fixture, mockApi } from '../test/api';
import { StatusPage } from './StatusPage';

describe('StatusPage', () => {
  it('lists every source with its age', async () => {
    mockApi();
    render(<StatusPage />);

    expect(await screen.findByText(/Alle Pflichtquellen sind aktuell/)).toBeInTheDocument();
    expect(screen.getByText('Open-Meteo')).toBeInTheDocument();
    expect(screen.getAllByRole('row')).toHaveLength(6);
  });

  it('marks a stale required source', async () => {
    const status = fixture<StatusResponse>('/api/status');
    const weather = status.sources['weather'];
    if (weather === undefined) {
      throw new Error('fixture without weather');
    }
    mockApi({
      '/api/status': {
        ...status,
        ok: false,
        sources: {
          ...status.sources,
          weather: { ...weather, stale: true, updatedAt: null, lastError: { at: '2026-12-21T18:15:00+00:00', message: 'HTTP 500' } },
        },
      },
    });
    render(<StatusPage />);

    expect(await screen.findByText(/Mindestens eine Pflichtquelle ist veraltet\./)).toBeInTheDocument();
    expect(screen.getByText('veraltet (nach 90 min)')).toHaveClass('text-problem');
    expect(screen.getByText('veraltet (nach 90 min)').nextElementSibling).toHaveTextContent('21.12., 19:15 Uhr');
  });

  it('treats 503 as stale', async () => {
    mockApi({ '/api/status': 503 });
    render(<StatusPage />);

    expect(await screen.findByText(/Pflichtquelle ist veraltet, oder der Status ist nicht erreichbar/)).toBeInTheDocument();
  });
});
