import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadPlants, resetPlants } from './plants';

const answer = (body: unknown, ok = true) => vi.fn(() => Promise.resolve({ ok, json: () => Promise.resolve(body) } as Response));

describe('loadPlants', () => {
  afterEach(resetPlants);

  it('asks once per visit, whoever asks first', async () => {
    const fetcher = answer({ plants: { features: [] } });
    expect(await loadPlants(fetcher)).toEqual({ features: [] });
    expect(await loadPlants(fetcher)).toEqual({ features: [] });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledWith('/api/plants', { headers: { Accept: 'application/json' } });
  });

  it('returns null without an answer and asks again next time', async () => {
    const failing = answer(null, false);
    expect(await loadPlants(failing)).toBeNull();
    expect(await loadPlants(failing)).toBeNull();
    expect(failing).toHaveBeenCalledTimes(2);
    const broken = vi.fn(() => Promise.reject(new Error('offline')));
    expect(await loadPlants(broken)).toBeNull();
    expect(await loadPlants(answer({ plants: null }))).toBeNull();
  });
});
