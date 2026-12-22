import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fixtureClock, mockApi } from '../test/api';
import { HomePage } from './HomePage';

const city = vi.hoisted(() => ({ onOff: undefined as (() => void) | undefined }));

// Die Stadt läuft in 3D: jsdom hat kein WebGL, deshalb ein Ersatz, der sich nur merkt, wie er das Ende meldet
vi.mock('../components/city/CityView', () => ({
  hasWebGl: () => true,
  CityView: ({ onOff }: { onOff?: () => void }) => {
    city.onOff = onOff;
    return null;
  },
}));

describe('HomePage with the 3D town', () => {
  beforeEach(() => {
    fixtureClock();
  });

  it('keeps trains, charging sites and events for screen readers only', async () => {
    mockApi();
    render(<HomePage />);

    expect(await screen.findByRole('region', { name: 'Nächste Züge' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Ladesäulen' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Gerade passiert' })).toBeInTheDocument();
    expect(screen.getByTestId('textfassung')).toHaveClass('sr-only');
  });

  it('shows the text once the town is gone, e.g. after a lost context', async () => {
    mockApi();
    render(<HomePage />);
    await screen.findByRole('region', { name: 'Nächste Züge' });

    act(() => city.onOff?.());
    expect(screen.getByTestId('textfassung')).not.toHaveClass('sr-only');
  });

  it('shows the error when the live data cannot be loaded', async () => {
    mockApi({ '/api/live': 503, '/api/events': 503 });
    render(<HomePage />);

    expect(await screen.findByText('Die Live-Daten konnten nicht geladen werden.')).toBeInTheDocument();
    expect(screen.getByTestId('textfassung')).not.toHaveClass('sr-only');
  });
});
