import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SPIKE_VIEW } from '../../engine/spike';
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
    dispose = vi.fn();
    constructor(_canvas: HTMLCanvasElement, options: unknown) {
      engine.options.push(options);
    }
  },
}));

/** Versuch „Gelände“: der Schalter ?gelaende=… in Entwicklung und Tests */
describe('CityView with the terrain spike', () => {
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
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('starts the engine as before without the switch', async () => {
    render(<CityView target={null} />);
    await waitFor(() => expect(engine.options).toEqual([{ reducedMotion: false }]));
    expect(document.querySelector('[data-spike]')).toBeNull();
  });

  it('turns the terrain on, shows the numbers and offers the flat town', async () => {
    window.history.replaceState(null, '', '/?gelaende=1&blick=-700,100,420,-90,15');
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<CityView target={null} />);
    await waitFor(() => expect(engine.options.length).toBe(1));
    expect(engine.options[0]).toEqual({ reducedMotion: false, spike: { terrain: true, cutout: false, view: { x: -700, y: 0, z: 100, distance: 420, azimuth: -90, elevation: 15 } } });
    const canvas = document.querySelector('canvas') as HTMLCanvasElement;
    Object.assign(canvas.dataset, { fps: '31', triangles: '1200', calls: '40', workerMs: '250', tiles: '8' });
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(screen.getByText(/Gelände an · 31 Bilder\/s · 1\.200 Dreiecke · 40 Zeichenaufrufe · 8 Kacheln · Worker 250 ms/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'ohne Gelände' })).toHaveAttribute('href', '?gelaende=0&blick=-700%2C100%2C420%2C-90%2C15');
  });

  it('shows the same town flat with ?gelaende=0', async () => {
    window.history.replaceState(null, '', '/?gelaende=0');
    render(<CityView target={null} />);
    await waitFor(() => expect(engine.options).toEqual([{ reducedMotion: false, spike: { terrain: false, cutout: false } }]));
    expect(screen.getByRole('link', { name: 'mit Gelände' })).toHaveAttribute('href', '?gelaende=1');
  });

  it('keeps the cutout of eight tiles when switching', async () => {
    window.history.replaceState(null, '', '/?gelaende=0&ausschnitt=1');
    render(<CityView target={null} />);
    await waitFor(() => expect(engine.options).toEqual([{ reducedMotion: false, spike: { terrain: false, cutout: true, view: SPIKE_VIEW } }]));
    expect(screen.getByRole('link', { name: 'mit Gelände' })).toHaveAttribute('href', '?gelaende=1&ausschnitt=1');
  });
});
