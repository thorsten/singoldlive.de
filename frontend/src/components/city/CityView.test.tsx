import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PLACES } from '../../engine/camera';
import { CityView, hasWebGl } from './CityView';

const engine = vi.hoisted(() => ({
  instances: [] as {
    start: ReturnType<typeof vi.fn>;
    setLive: ReturnType<typeof vi.fn>;
    flyTo: ReturnType<typeof vi.fn>;
    resize: ReturnType<typeof vi.fn>;
    setQuality: ReturnType<typeof vi.fn>;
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

  it('stays away without WebGL', () => {
    expect(hasWebGl()).toBe(false);
    const { container } = render(<CityView snowing={false} target={null} />);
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

  it('disappears when the engine cannot start or loses its context', async () => {
    withWebGl();
    engine.failStart = true;
    const { container } = render(<CityView snowing={false} target={null} />);
    await waitFor(() => expect(container).toBeEmptyDOMElement());

    engine.failStart = false;
    const second = render(<CityView snowing={false} target={null} />);
    const canvas = second.container.querySelector('canvas');
    await waitFor(() => expect(engine.instances.length).toBe(2));
    act(() => {
      canvas?.dispatchEvent(new CustomEvent('cityfailed'));
    });
    expect(second.container).toBeEmptyDOMElement();
  });
});
