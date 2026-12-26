import { render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CityView } from './CityView';

const engine = vi.hoisted(() => ({ options: [] as unknown[] }));

vi.mock('../../engine/webgl/Engine', () => ({
  Engine: class {
    start = vi.fn(() => Promise.resolve());
    setLive = vi.fn();
    setRadar = vi.fn();
    flyTo = vi.fn();
    resize = vi.fn();
    setQuality = vi.fn();
    setTrains = vi.fn();
    setCharging = vi.fn();
    setSolarGlow = vi.fn();
    setPlants = vi.fn();
    setAddresses = vi.fn();
    needsAddresses = vi.fn(() => false);
    setHome = vi.fn();
    setRoute = vi.fn();
    setBlocked = vi.fn();
    setSelected = vi.fn();
    setOverview = vi.fn();
    dispose = vi.fn();
    constructor(_canvas: HTMLCanvasElement, options: unknown) {
      engine.options.push(options);
    }
  },
}));

/** Gelände (docs/PLAN.md 5.7): Normalfall für alle; ein Build mit VITE_TERRAIN=0 schaltet es ab, die Adresse nie */
describe('CityView and the terrain', () => {
  beforeEach(() => {
    engine.options.length = 0;
    vi.stubGlobal('WebGLRenderingContext', class {});
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({} as RenderingContext);
    vi.stubGlobal('ResizeObserver', class {
      observe = vi.fn();
      disconnect = vi.fn();
    });
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('{}', { status: 404 }))));
  });

  afterEach(() => {
    window.history.replaceState(null, '', '/');
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('starts the engine with the terrain, whatever the address says', async () => {
    window.history.replaceState(null, '', '/?gelaende=0&ausschnitt=1');
    render(<CityView target={null} />);
    await waitFor(() => expect(engine.options).toEqual([{ reducedMotion: false, terrain: true }]));
    expect(document.querySelector('[data-spike]')).toBeNull();
  });

  it('keeps the internal switch to draw the town flat', async () => {
    vi.stubEnv('VITE_TERRAIN', '0');
    render(<CityView target={null} />);
    await waitFor(() => expect(engine.options).toEqual([{ reducedMotion: false, terrain: false }]));
  });
});
