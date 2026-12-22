import { act, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { mockApi } from '../test/api';
import { useApi } from './useApi';

function Probe({ path, interval }: { path: string; interval: number | null }) {
  const state = useApi<{ n: number }>(path, interval);
  return <p>{state.status === 'ok' ? `n=${state.data.n}` : state.status}</p>;
}

describe('useApi', () => {
  it('polls only while the tab is visible and keeps the last answer on errors', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let n = 0;
    const fetchMock = mockApi();
    fetchMock.mockImplementation(() => {
      n += 1;
      return Promise.resolve(n === 3 ? new Response('{}', { status: 500 }) : new Response(JSON.stringify({ n })));
    });

    render(<Probe path="/api/x" interval={60_000} />);
    expect(await screen.findByText('n=1')).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(screen.getByText('n=2')).toBeInTheDocument();

    // Third answer fails: the second stays
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(screen.getByText('n=2')).toBeInTheDocument();

    // Hidden tab: no request
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(120_000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);

    // Back to the tab: fetch at once
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByText('n=4')).toBeInTheDocument();
  });

  it('reports an error without earlier answer', async () => {
    mockApi({ '/api/y': 500 });
    render(<Probe path="/api/y" interval={null} />);
    expect(await screen.findByText('error')).toBeInTheDocument();
  });
});
