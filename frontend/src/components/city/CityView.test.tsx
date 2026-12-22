import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PLACES } from '../../engine/camera';
import { CityView, hasWebGl, resetAddressCache } from './CityView';

const addressFiles = vi.hoisted(() => ({ fail: false }));
vi.mock('../../search/addressIndex', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../search/addressIndex')>();
  const { readFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const read = (name: string) => JSON.parse(readFileSync(join(__dirname, '..', '..', '..', '..', 'public', 'city', name), 'utf8')) as Parameters<typeof original.buildIndex>[0][number];
  return {
    ...original,
    loadAddresses: () =>
      addressFiles.fail ? Promise.reject(new Error('offline')) : Promise.resolve(original.buildIndex([read('addresses-lod2.json'), read('addresses-osm.json')])),
  };
});

const engine = vi.hoisted(() => ({
  instances: [] as {
    start: ReturnType<typeof vi.fn>;
    setLive: ReturnType<typeof vi.fn>;
    flyTo: ReturnType<typeof vi.fn>;
    resize: ReturnType<typeof vi.fn>;
    setQuality: ReturnType<typeof vi.fn>;
    setTrains: ReturnType<typeof vi.fn>;
    setCharging: ReturnType<typeof vi.fn>;
    setSolarGlow: ReturnType<typeof vi.fn>;
    setPlants: ReturnType<typeof vi.fn>;
    dispose: ReturnType<typeof vi.fn>;
  }[],
  failStart: false,
}));

vi.mock('../../engine/webgl/Engine', () => ({
  Engine: class {
    start = vi.fn(() => (engine.failStart ? Promise.reject(new Error('manifest')) : Promise.resolve()));
    setLive = vi.fn();
    flyTo = vi.fn();
    resize = vi.fn();
    setQuality = vi.fn();
    setTrains = vi.fn();
    setCharging = vi.fn();
    setSolarGlow = vi.fn();
    setPlants = vi.fn();
    dispose = vi.fn();
    constructor() {
      engine.instances.push(this);
    }
  },
}));

function withWebGl() {
  vi.stubGlobal('WebGLRenderingContext', class {});
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({} as RenderingContext);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn();
      disconnect = vi.fn();
    },
  );
}

describe('CityView', () => {
  beforeEach(() => {
    engine.instances.length = 0;
    engine.failStart = false;
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the still image without WebGL and nothing when it is missing', () => {
    expect(hasWebGl()).toBe(false);
    const { container } = render(<CityView snowing={false} target={null} />);
    const image = screen.getByRole('img', { name: /Standbild von Schwabmünchen/ });
    expect(image).toHaveAttribute('src', '/city/still.webp');
    expect(screen.getByText('Standbild: Dieser Browser zeigt die Stadt nicht in 3D.')).toBeInTheDocument();
    expect(container.querySelector('canvas')).toBeNull();
    fireEvent.error(image);
    expect(container).toBeEmptyDOMElement();
  });

  it('treats a failing context as no WebGL', () => {
    vi.stubGlobal('WebGLRenderingContext', class {});
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(hasWebGl()).toBe(false);
  });

  it('starts the engine, passes the weather and flies to places, houses and back', async () => {
    withWebGl();
    const user = userEvent.setup();
    const { rerender, unmount } = render(<CityView snowing={false} target={null} />);

    expect(screen.getByText('Die Stadt wird geladen …')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Die Stadt wird geladen …')).not.toBeInTheDocument());
    const created = engine.instances[0];
    expect(created?.start).toHaveBeenCalled();

    rerender(<CityView snowing target={null} />);
    expect(created?.setLive).toHaveBeenLastCalledWith({ snowing: true, cloudCover: null });
    expect(created?.setTrains).toHaveBeenLastCalledWith([], true);
    // Selbst gebautes Beispiel in der Form von Departure aus /api/live
    const departures = [
      { planned: '2026-12-22T12:00:00+01:00', expected: null, delayMin: 0, canceled: false, type: 'RE', destination: 'Augsburg Hbf', track: 'east' as const },
    ];
    rerender(<CityView snowing target={null} trains={{ departures, stale: false }} />);
    expect(created?.setTrains).toHaveBeenLastCalledWith(departures, false);
    expect(created?.setCharging).toHaveBeenLastCalledWith([], true);
    const sites = [{ id: 'x', name: null, lon: 10.76, lat: 48.18, state: 'free' as const }];
    rerender(<CityView snowing target={null} trains={{ departures, stale: false }} charging={{ sites, stale: false }} />);
    expect(created?.setCharging).toHaveBeenLastCalledWith(sites, false);

    await user.click(screen.getByRole('button', { name: 'Bahnhof' }));
    expect(created?.flyTo).toHaveBeenLastCalledWith(PLACES.station);
    await user.click(screen.getByRole('button', { name: 'Ganze Stadt' }));
    expect(created?.flyTo).toHaveBeenCalledTimes(2);

    const house = { x: 1, y: 3, z: 2, distance: 125, azimuth: 24, elevation: 34 };
    rerender(<CityView snowing target={house} />);
    expect(created?.flyTo).toHaveBeenLastCalledWith(house);

    unmount();
    expect(created?.dispose).toHaveBeenCalled();
  });

  it('lets the visitor fix the quality and shows the automatic level', async () => {
    withWebGl();
    const user = userEvent.setup();
    const { container } = render(<CityView snowing={false} target={null} />);
    await waitFor(() => expect(screen.queryByText('Die Stadt wird geladen …')).not.toBeInTheDocument());
    const created = engine.instances[0];
    expect(created?.setQuality).toHaveBeenLastCalledWith(null);

    const select = screen.getByRole('combobox', { name: 'Bildqualität' });
    expect(screen.getByRole('option', { name: 'automatisch' })).toBeInTheDocument();
    act(() => {
      container.querySelector('canvas')?.dispatchEvent(new CustomEvent('qualitychange', { detail: 'low' }));
    });
    expect(screen.getByRole('option', { name: 'automatisch (niedrig)' })).toBeInTheDocument();

    await user.selectOptions(select, 'high');
    expect(created?.setQuality).toHaveBeenLastCalledWith('high');
    await user.selectOptions(select, 'auto');
    expect(created?.setQuality).toHaveBeenLastCalledWith(null);
  });

  it('shows address and height of a clicked house and closes again', async () => {
    withWebGl();
    resetAddressCache();
    const user = userEvent.setup();
    const { container } = render(<CityView snowing={false} target={null} />);
    await waitFor(() => expect(screen.queryByText('Die Stadt wird geladen …')).not.toBeInTheDocument());
    const canvas = container.querySelector('canvas') as HTMLCanvasElement;
    const pick = (detail: unknown) =>
      act(() => {
        canvas.dispatchEvent(new CustomEvent('buildingpick', { detail }));
      });

    // Erster Eintrag in addresses-lod2.json: Adolph-Kolping-Straße 1, Gebäude 46 der LoD2-Kachel x0z-2
    pick({ set: 'lod2', i: 0, j: -2, index: 46, height: 8.44, estimated: false });
    expect(await screen.findByText('Adolph-Kolping-Straße 1')).toBeInTheDocument();
    expect(screen.getByText('8,4 m hoch')).toBeInTheDocument();

    pick({ set: 'osm', i: 9, j: 9, index: 0, height: 6, estimated: true });
    expect(await screen.findByText('Ohne Adresse')).toBeInTheDocument();
    expect(screen.getByText('etwa 6,0 m hoch (geschätzt)')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Auswahl schließen' }));
    expect(screen.queryByText('Ohne Adresse')).not.toBeInTheDocument();

    pick(null);
    expect(screen.queryByText(/m hoch/)).not.toBeInTheDocument();
  });

  it('keeps the height when the addresses cannot be loaded', async () => {
    withWebGl();
    resetAddressCache();
    addressFiles.fail = true;
    const { container } = render(<CityView snowing={false} target={null} />);
    await waitFor(() => expect(screen.queryByText('Die Stadt wird geladen …')).not.toBeInTheDocument());
    act(() => {
      container.querySelector('canvas')?.dispatchEvent(new CustomEvent('buildingpick', { detail: { set: 'lod2', i: 0, j: 0, index: 0, height: 12, estimated: false } }));
    });
    await waitFor(() => expect(screen.getByText('12,0 m hoch')).toBeInTheDocument());
    expect(screen.getByText('Haus')).toBeInTheDocument();
    addressFiles.fail = false;
  });

  it('loads the plants once the city runs and passes the glow of the modules', async () => {
    withWebGl();
    // Selbst gebautes Beispiel in der Form von /api/plants
    const plants = { type: 'FeatureCollection', features: [] };
    const fetcher = vi.fn(() => Promise.resolve(new Response(JSON.stringify({ plants }), { status: 200 })));
    vi.stubGlobal('fetch', fetcher);
    const { rerender } = render(<CityView snowing={false} target={null} solarGlow={0.4} />);
    await waitFor(() => expect(engine.instances[0]?.setPlants).toHaveBeenCalledWith(plants));
    expect(fetcher).toHaveBeenCalledWith('/api/plants', expect.objectContaining({ headers: { Accept: 'application/json' } }));
    expect(engine.instances[0]?.setSolarGlow).toHaveBeenLastCalledWith(0.4);
    rerender(<CityView snowing={false} target={null} />);
    expect(engine.instances[0]?.setSolarGlow).toHaveBeenLastCalledWith(null);
  });

  it('keeps the roofs empty when the plants cannot be loaded', async () => {
    withWebGl();
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('', { status: 503 }))));
    render(<CityView snowing={false} target={null} />);
    await waitFor(() => expect(engine.instances[0]?.setPlants).toHaveBeenCalledWith(null));
  });

  it('disappears when the engine cannot start or loses its context', async () => {
    withWebGl();
    engine.failStart = true;
    const { container } = render(<CityView snowing={false} target={null} />);
    await waitFor(() => expect(screen.getByRole('img', { name: /Standbild/ })).toBeInTheDocument());
    expect(container.querySelector('canvas')).toBeNull();

    engine.failStart = false;
    const second = render(<CityView snowing={false} target={null} />);
    const canvas = second.container.querySelector('canvas');
    await waitFor(() => expect(engine.instances.length).toBe(2));
    act(() => {
      canvas?.dispatchEvent(new CustomEvent('cityfailed'));
    });
    expect(second.container.querySelector('canvas')).toBeNull();
    expect(second.container.querySelector('img')).not.toBeNull();
  });
});
