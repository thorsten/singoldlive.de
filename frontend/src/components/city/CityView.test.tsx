import { fixture } from '../../test/api';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { RadarResponse } from '../../engine/radar';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HOME_KEY, saveHome, saveHomeSettings } from '../../search/house';
import { CLEAR, skyState, type SkyInput } from '../../engine/sky';
import { CityView, hasWebGl, viewCentre } from './CityView';
import type { PoiSignInput } from '../../engine/poiSigns';
import { resetPlants } from '../../api/plants';

/** Selbst gebauter Wetterblock in der Form von /api/live: Schneefall, 4 cm Schnee, 4200 m Sicht */
const snowy: SkyInput = {
  stale: false,
  weatherCode: 73,
  cloudCover: 100,
  precipitation: 0.3,
  snowing: true,
  snowDepth: 0.04,
  windSpeed: 11.2,
  windDirection: 250,
  visibility: 4200,
};

const engine = vi.hoisted(() => ({
  instances: [] as {
    start: ReturnType<typeof vi.fn>;
    setLive: ReturnType<typeof vi.fn>;
    setRadar: ReturnType<typeof vi.fn>;
    flyTo: ReturnType<typeof vi.fn>;
    resize: ReturnType<typeof vi.fn>;
    setQuality: ReturnType<typeof vi.fn>;
    setTrains: ReturnType<typeof vi.fn>;
    setCharging: ReturnType<typeof vi.fn>;
    setSolarGlow: ReturnType<typeof vi.fn>;
    setPlants: ReturnType<typeof vi.fn>;
    setAddresses: ReturnType<typeof vi.fn>;
    needsAddresses: ReturnType<typeof vi.fn>;
    setHome: ReturnType<typeof vi.fn>;
    setRoute: ReturnType<typeof vi.fn>;
    setPois: ReturnType<typeof vi.fn>;
    setBlocked: ReturnType<typeof vi.fn>;
    setSelected: ReturnType<typeof vi.fn>;
    setOverview: ReturnType<typeof vi.fn>;
    pickPlant: ReturnType<typeof vi.fn>;
    setSpotMode: ReturnType<typeof vi.fn>;
    setSpot: ReturnType<typeof vi.fn>;
    setLightPreview: ReturnType<typeof vi.fn>;
    pickSpotAtCentre: ReturnType<typeof vi.fn>;
    dispose: ReturnType<typeof vi.fn>;
  }[],
  failStart: false,
  needsAddresses: false,
}));

vi.mock('../../engine/webgl/Engine', () => ({
  Engine: class {
    start = vi.fn(() => (engine.failStart ? Promise.reject(new Error('manifest')) : Promise.resolve()));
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
    needsAddresses = vi.fn(() => engine.needsAddresses);
    setHome = vi.fn();
    setRoute = vi.fn();
    setPois = vi.fn();
    setBlocked = vi.fn();
    setSelected = vi.fn();
    setOverview = vi.fn();
    pickPlant = vi.fn();
    setSpotMode = vi.fn();
    setSpot = vi.fn();
    setLightPreview = vi.fn();
    pickSpotAtCentre = vi.fn();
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

/**
 * Wartet, bis die Stadt bereit ist und die Effekte dazu gelaufen sind. React schreibt das DOM (Hinweis „wird geladen“
 * weg) einen Task vor den Effekten, wenn setState aus einem Promise kommt; unter Last prüfte der Test sonst dazwischen.
 * setQuality ruft der Effekt mit state, also im selben Durchgang wie alle anderen.
 */
async function cityReady(): Promise<void> {
  await waitFor(() => {
    expect(screen.queryByText('Die Stadt wird geladen …')).not.toBeInTheDocument();
    expect(engine.instances[0]?.setQuality).toHaveBeenCalled();
  });
}

describe('CityView', () => {
  beforeEach(() => {
    engine.instances.length = 0;
    engine.failStart = false;
    resetPlants();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the still image without WebGL and nothing when it is missing', () => {
    expect(hasWebGl()).toBe(false);
    const onOff = vi.fn();
    const { container } = render(<CityView target={null} onOff={onOff} />);
    expect(onOff).toHaveBeenCalledTimes(1);
    const image = screen.getByRole('img', { name: /Standbild von Schwabmünchen/ });
    expect(image).toHaveAttribute('src', '/city/still.webp');
    expect(screen.getByText('Standbild: Dieser Browser zeigt die Stadt nicht in 3D.')).toBeInTheDocument();
    expect(container.querySelector('canvas')).toBeNull();
    fireEvent.error(image);
    expect(container.querySelector('img')).toBeNull();
  });

  it('treats a failing context as no WebGL', () => {
    vi.stubGlobal('WebGLRenderingContext', class {});
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(hasWebGl()).toBe(false);
  });

  it('starts the engine, passes the weather and flies to houses', async () => {
    withWebGl();
    const { rerender, unmount } = render(<CityView target={null} />);

    expect(screen.getByText('Die Stadt wird geladen …')).toBeInTheDocument();
    await cityReady();
    const created = engine.instances[0];
    expect(created?.start).toHaveBeenCalled();

    expect(created?.setLive).toHaveBeenLastCalledWith(CLEAR);
    rerender(<CityView weather={snowy} target={null} />);
    expect(created?.setLive).toHaveBeenLastCalledWith(skyState(snowy));
    expect(skyState(snowy)).toMatchObject({ precipitation: 'snow', snowCover: true, clouds: 1, fog: 4200 });
    // Veraltetes Wetter: klarer Himmel nach Sonnenstand (docs/PLAN.md 5.1)
    rerender(<CityView weather={{ ...snowy, stale: true }} target={null} />);
    expect(created?.setLive).toHaveBeenLastCalledWith(CLEAR);
    // Radar: ohne Antwort null, mit Bildern das Feld zum Rechnen (Antwort des Backends, Front selbst gebaut)
    expect(created?.setRadar).toHaveBeenLastCalledWith(null);
    rerender(<CityView weather={snowy} radar={fixture<RadarResponse>('/api/radar')} target={null} />);
    expect(created?.setRadar).toHaveBeenLastCalledWith(null);
    const front = JSON.parse(readFileSync(join(__dirname, '..', '..', '..', 'e2e', 'fixtures', 'radar-front.json'), 'utf8')) as RadarResponse;
    rerender(<CityView weather={snowy} radar={front} target={null} />);
    expect(created?.setRadar).toHaveBeenLastCalledWith(expect.objectContaining({ width: 81, height: 81 }));
    rerender(<CityView weather={snowy} target={null} />);
    expect(created?.setTrains).toHaveBeenLastCalledWith([], true);
    // Selbst gebautes Beispiel in der Form von Departure aus /api/live
    const departures = [
      { planned: '2026-12-22T12:00:00+01:00', expected: null, delayMin: 0, canceled: false, type: 'RE', destination: 'Augsburg Hbf', track: 'east' as const },
    ];
    rerender(<CityView weather={snowy} target={null} trains={{ departures, stale: false }} />);
    expect(created?.setTrains).toHaveBeenLastCalledWith(departures, false);
    expect(created?.setCharging).toHaveBeenLastCalledWith([], true);
    const sites = [{ id: 'x', name: null, lon: 10.76, lat: 48.18, state: 'free' as const }];
    rerender(<CityView weather={snowy} target={null} trains={{ departures, stale: false }} charging={{ sites, stale: false }} />);
    expect(created?.setCharging).toHaveBeenLastCalledWith(sites, false);

    const house = { x: 1, y: 3, z: 2, distance: 125, azimuth: 24, elevation: 34 };
    rerender(<CityView weather={snowy} target={house} />);
    expect(created?.flyTo).toHaveBeenLastCalledWith(house);

    unmount();
    expect(created?.dispose).toHaveBeenCalled();
  });

  it('lets the visitor fix the quality and shows the automatic level', async () => {
    withWebGl();
    const user = userEvent.setup();
    const { container } = render(<CityView target={null} />);
    await cityReady();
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
    expect(window.localStorage.getItem('singoldlive-quality')).toBe('high');
    await user.selectOptions(select, 'auto');
    expect(created?.setQuality).toHaveBeenLastCalledWith(null);
    expect(window.localStorage.getItem('singoldlive-quality')).toBeNull();
  });

  it('starts with the quality remembered in the browser', async () => {
    withWebGl();
    window.localStorage.setItem('singoldlive-quality', 'high');
    render(<CityView target={null} />);
    await cityReady();
    expect(engine.instances[0]?.setQuality).toHaveBeenLastCalledWith('high');
    expect(screen.getByRole('combobox', { name: 'Bildqualität' })).toHaveValue('high');
  });

  it('passes the signs of the filter only once there is one, and reports taps on them', async () => {
    withWebGl();
    const onPoiPick = vi.fn();
    const onPoiCluster = vi.fn();
    const props = { target: null, onPoiPick, onPoiCluster };
    const { container, rerender } = render(<CityView {...props} pois={null} />);
    await cityReady();
    const created = engine.instances[0];
    // Ohne Filter ruft die Seite die Engine gar nicht: kein Paket, keine Arbeit
    expect(created?.setPois).not.toHaveBeenCalled();
    const sign: PoiSignInput = { id: 'n1', x: 1, z: 2, name: 'Café', kind: 'Café', state: 'offen bis 18:00', tone: 'open', suffix: null, glyph: '<svg></svg>', place: null };
    rerender(<CityView {...props} pois={[sign]} />);
    expect(created?.setPois).toHaveBeenLastCalledWith([sign]);
    rerender(<CityView {...props} pois={null} />);
    expect(created?.setPois).toHaveBeenLastCalledWith(null);
    expect(created?.setPois).toHaveBeenCalledTimes(2);
    act(() => {
      container.querySelector('canvas')?.dispatchEvent(new CustomEvent('poipick', { detail: 'n1' }));
      container.querySelector('canvas')?.dispatchEvent(new CustomEvent('poicluster', { detail: ['n1', 'n2'] }));
    });
    expect(onPoiPick).toHaveBeenLastCalledWith('n1');
    expect(onPoiCluster).toHaveBeenLastCalledWith(['n1', 'n2']);
  });

  it('reads the centre of the view from the canvas', () => {
    const root = document.createElement('div');
    expect(viewCentre(root)).toBeNull();
    root.innerHTML = '<canvas data-target="10.5 -20.0"></canvas>';
    expect(viewCentre(root)).toEqual({ x: 10.5, z: -20 });
    root.innerHTML = '<canvas data-target="x"></canvas>';
    expect(viewCentre(root)).toBeNull();
    expect(viewCentre()).toBeNull();
  });

  it('reports clicked houses, shows the buttons it is given and puts up the sign of my house', async () => {
    withWebGl();
    window.localStorage.removeItem(HOME_KEY);
    const onPick = vi.fn();
    const onHomeRoof = vi.fn();
    const onChargingPick = vi.fn();
    const onStopPick = vi.fn();
    const { container } = render(
      <CityView target={null} onPick={onPick} onChargingPick={onChargingPick} onStopPick={onStopPick} onHomeRoof={onHomeRoof} controls={<button type="button">Nur Stadt</button>} />,
    );
    await cityReady();
    expect(screen.getByRole('button', { name: 'Nur Stadt' })).toBeInTheDocument();
    const pick = { set: 'lod2', i: 0, j: -2, index: 46, height: 8.44, estimated: false };
    act(() => {
      container.querySelector('canvas')?.dispatchEvent(new CustomEvent('buildingpick', { detail: pick }));
    });
    expect(onPick).toHaveBeenLastCalledWith(pick);
    act(() => {
      container.querySelector('canvas')?.dispatchEvent(new CustomEvent('chargingpick', { detail: '900001' }));
    });
    expect(onChargingPick).toHaveBeenLastCalledWith('900001');
    act(() => {
      container.querySelector('canvas')?.dispatchEvent(new CustomEvent('stoppick', { detail: 'de:09772:7203' }));
    });
    expect(onStopPick).toHaveBeenLastCalledWith('de:09772:7203');

    const created = engine.instances[0];
    expect(created?.setHome).toHaveBeenLastCalledWith(null);
    act(() => {
      saveHome({ street: 'Testweg', number: '2', x: 12, z: -34, buildings: [], sources: ['osm'] });
    });
    expect(created?.setHome).toHaveBeenLastCalledWith({ x: 12, z: -34, buildings: [], solar: 0, roofTurned: false });
    // Eigene Module und gedrehtes Dach gehen mit an die Stadt; sie meldet, was das Dach zulässt
    act(() => {
      saveHomeSettings({ solar: 2, roofTurned: true });
    });
    expect(created?.setHome).toHaveBeenLastCalledWith({ x: 12, z: -34, buildings: [], solar: 2, roofTurned: true });
    const roof = { sides: 2, registered: false, turnable: true };
    act(() => {
      container.querySelector('canvas')?.dispatchEvent(new CustomEvent('homeroof', { detail: roof }));
    });
    expect(onHomeRoof).toHaveBeenLastCalledWith(roof);
    act(() => {
      saveHome(null);
    });
    expect(created?.setHome).toHaveBeenLastCalledWith(null);
  });

  it('passes panels, the chosen sign and the overview to the town and reports a chosen roof', async () => {
    withWebGl();
    const onRoofPick = vi.fn();
    const props = { target: null, onRoofPick };
    const { container, rerender } = render(<CityView {...props} />);
    await cityReady();
    const created = engine.instances[0];
    // Ohne Überblick ruft die Seite die Engine gar nicht
    expect(created?.setOverview).not.toHaveBeenCalled();
    expect(created?.setBlocked).not.toHaveBeenCalled();
    expect(created?.setSelected).toHaveBeenLastCalledWith(null);
    const blocked = [{ left: 0, top: 0, right: 100, bottom: 40 }];
    const points = [{ x: 10, z: 20 }];
    const group = () => ({ count: '2', text: 'Dächer', label: '2 Dächer' });
    const sign = { id: 'p1' } as PoiSignInput;
    rerender(<CityView {...props} blocked={blocked} selected="charging:7" overview={{ points, hide: 'charging', sign: 128 }} pois={[sign]} poiGroup={group} roofPick={{ id: 'SEE1' }} />);
    expect(created?.setBlocked).toHaveBeenLastCalledWith(blocked);
    expect(created?.setSelected).toHaveBeenLastCalledWith('charging:7');
    expect(created?.setOverview).toHaveBeenLastCalledWith(points, 'charging', 128);
    expect(created?.setPois).toHaveBeenLastCalledWith([sign], group);
    expect(created?.pickPlant).toHaveBeenLastCalledWith('SEE1');
    const pick = { set: 'lod2', i: 1, j: 2, index: 3, height: 9, estimated: false };
    act(() => {
      container.querySelector('canvas')?.dispatchEvent(new CustomEvent('roofpick', { detail: pick }));
    });
    expect(onRoofPick).toHaveBeenLastCalledWith(pick);
    rerender(<CityView {...props} blocked={blocked} overview={null} />);
    expect(created?.setOverview).toHaveBeenLastCalledWith(null, null, undefined);
    expect(created?.setOverview).toHaveBeenCalledTimes(2);
  });

  it('lets a tap choose a spot, marks it and previews the light only while the sun card is open', async () => {
    withWebGl();
    const onSpotPick = vi.fn();
    const props = { target: null, onSpotPick };
    const { container, rerender } = render(<CityView {...props} />);
    await cityReady();
    const created = engine.instances[0];
    // Ohne die Karte ruft die Seite die Engine gar nicht
    expect(created?.setSpotMode).not.toHaveBeenCalled();
    expect(created?.setLightPreview).not.toHaveBeenCalled();
    rerender(<CityView {...props} sun={{ spot: null, light: null, centre: 0 }} />);
    expect(created?.setSpotMode).toHaveBeenLastCalledWith(true);
    expect(created?.setSpot).toHaveBeenLastCalledWith(null);
    expect(created?.setLightPreview).toHaveBeenLastCalledWith(null);
    expect(created?.pickSpotAtCentre).not.toHaveBeenCalled();
    const spot = { x: 1, y: 2, z: 3, normal: { x: 0, y: 1, z: 0 }, kind: 'ground' as const };
    act(() => {
      container.querySelector('canvas')?.dispatchEvent(new CustomEvent('spotpick', { detail: spot }));
      // Daneben getippt: nichts gewählt
      container.querySelector('canvas')?.dispatchEvent(new CustomEvent('spotpick', { detail: null }));
    });
    expect(onSpotPick).toHaveBeenCalledTimes(1);
    expect(onSpotPick).toHaveBeenLastCalledWith(spot);
    const light = new Date('2027-06-21T13:00:00Z');
    rerender(<CityView {...props} sun={{ spot, light, centre: 1 }} />);
    expect(created?.setSpot).toHaveBeenLastCalledWith(spot);
    expect(created?.setLightPreview).toHaveBeenLastCalledWith(light);
    expect(created?.pickSpotAtCentre).toHaveBeenCalledTimes(1);
    rerender(<CityView {...props} sun={null} />);
    expect(created?.setSpotMode).toHaveBeenLastCalledWith(false);
    expect(created?.setSpot).toHaveBeenLastCalledWith(null);
    expect(created?.setLightPreview).toHaveBeenLastCalledWith(null);
  });

  it('loads the plants once the city runs and passes the glow of the modules', async () => {
    withWebGl();
    // Selbst gebautes Beispiel in der Form von /api/plants
    const plants = { type: 'FeatureCollection', features: [] };
    const fetcher = vi.fn(() => Promise.resolve(new Response(JSON.stringify({ plants }), { status: 200 })));
    vi.stubGlobal('fetch', fetcher);
    const { rerender } = render(<CityView target={null} solarGlow={0.4} />);
    await waitFor(() => expect(engine.instances[0]?.setPlants).toHaveBeenCalledWith(plants));
    expect(fetcher).toHaveBeenCalledWith('/api/plants', expect.objectContaining({ headers: { Accept: 'application/json' } }));
    expect(engine.instances[0]?.setSolarGlow).toHaveBeenLastCalledWith(0.4);
    rerender(<CityView target={null} />);
    expect(engine.instances[0]?.setSolarGlow).toHaveBeenLastCalledWith(null);
  });

  it('loads the addresses when a large plant may need neighbouring roofs', async () => {
    withWebGl();
    engine.needsAddresses = true;
    // Selbst gebaute Beispiele in der Form von /api/plants und der Adressdateien (scripts/city/FORMAT.md)
    const file = (set: string, entries: unknown[]) => ({ format: 1, set, attribution: '', streets: ['Werkstraße'], entries });
    const fetcher = vi.fn((url: string) => {
      const body =
        url === '/api/plants'
          ? { plants: { type: 'FeatureCollection', features: [] } }
          : file(url.includes('lod2') ? 'lod2' : 'osm', url.includes('lod2') ? [[0, '1', 10, 20, 'lod2', -1, 2, 7]] : [[0, '1', 10, 20, 'osm', 0, 0, 3]]);
      return Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
    });
    vi.stubGlobal('fetch', fetcher);
    render(<CityView target={null} />);
    await waitFor(() =>
      expect(engine.instances[0]?.setAddresses).toHaveBeenCalledWith([
        ['lod2', -1, 2, 7, 'Werkstraße 1'],
        ['osm', 0, 0, 3, 'Werkstraße 1'],
      ]),
    );
    engine.needsAddresses = false;
  });

  it('keeps the roofs empty when the plants cannot be loaded', async () => {
    withWebGl();
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('', { status: 503 }))));
    render(<CityView target={null} />);
    await waitFor(() => expect(engine.instances[0]?.setPlants).toHaveBeenCalledWith(null));
  });

  it('disappears when the engine cannot start or loses its context', async () => {
    withWebGl();
    engine.failStart = true;
    const { container } = render(<CityView target={null} />);
    await waitFor(() => expect(screen.getByRole('img', { name: /Standbild/ })).toBeInTheDocument());
    expect(container.querySelector('canvas')).toBeNull();

    engine.failStart = false;
    const onOff = vi.fn();
    const second = render(<CityView target={null} onOff={onOff} />);
    const canvas = second.container.querySelector('canvas');
    await waitFor(() => expect(engine.instances.length).toBe(2));
    act(() => {
      canvas?.dispatchEvent(new CustomEvent('cityfailed'));
    });
    expect(second.container.querySelector('canvas')).toBeNull();
    expect(second.container.querySelector('img')).not.toBeNull();
    expect(onOff).toHaveBeenCalledTimes(1);
  });
});
/** Bilder, die die Seite mit new Image() lädt (das Standbild über der ladenden Stadt); jsdom lädt keine */
const images = vi.hoisted(() => ({ created: [] as { src: string; fetchPriority: string; onload: (() => void) | null; onerror: (() => void) | null }[] }));

describe('CityView start still', () => {
  const still = (container: HTMLElement) => container.querySelector('[data-start-still]');
  const drawImage = vi.fn();
  let clock: ReturnType<typeof vi.spyOn> | undefined;
  const dispatch = (container: HTMLElement, name: string, detail?: unknown) =>
    act(() => {
      container.querySelector('canvas')?.dispatchEvent(new CustomEvent(name, { detail }));
    });
  /** Zwei Bilder später nimmt die Seite das Standbild weg (requestAnimationFrame) */
  const frames = () =>
    act(async () => {
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(undefined))));
    });

  beforeEach(() => {
    engine.instances.length = 0;
    engine.failStart = false;
    images.created.length = 0;
    withWebGl();
    drawImage.mockClear();
    // Die vier Sekunden des Standbilds zählen ab dem Start der Seite (performance.now). In einem langsamen Lauf
    // (Docker mit Coverage) ist die Datei bis hierher schon länger unterwegs, und das Standbild ging sofort
    // (27.12.2026: „fading“ statt „shown“ und „loading“). Die Uhr steht deshalb am Anfang.
    clock = vi.spyOn(performance, 'now').mockReturnValue(0);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage } as unknown as RenderingContext);
    vi.stubGlobal(
      'Image',
      class {
        src = '';
        decoding = '';
        fetchPriority = '';
        naturalWidth = 720;
        naturalHeight = 1096;
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        constructor() {
          images.created.push(this);
        }
      },
    );
  });
  afterEach(() => {
    clock?.mockRestore();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('lays the still over the loading city, toned for snow, and draws it into its own canvas', async () => {
    // Der Ton folgt dem Sonnenstand zur Uhr des Rechners: mittags wäre die verschneite Stadt voll hell.
    // Deshalb steht die Uhr hier fest auf einem Abend
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-22T17:17:00Z'));
    const { container } = render(<CityView target={null} weather={snowy} />);
    expect(still(container)).toHaveAttribute('data-start-still', 'loading');
    expect(still(container)).toHaveAttribute('aria-hidden', 'true');
    // jsdom ist 1024 × 768: das breite Bild, mit niedriger Priorität und erst nach dem ersten Bild der Seite geladen
    expect(images.created[0]).toMatchObject({ src: '', fetchPriority: 'low' });
    await waitFor(() => expect(images.created[0]?.src).toBe('/city/still.webp'));
    const picture = still(container)?.firstElementChild as HTMLElement;
    expect(picture.style.filter).toMatch(/^brightness\(0\.\d+\) saturate\(0\.[01]\d*\)$/);
    expect(picture.style.height).toBe('768px');
    act(() => images.created[0]?.onload?.());
    expect(still(container)).toHaveAttribute('data-start-still', 'shown');
    expect(drawImage).toHaveBeenCalledWith(images.created[0], 0, 0);
    // Kein zweites Canvas im Dokument: „canvas“ bleibt die Stadt
    expect(container.querySelectorAll('canvas')).toHaveLength(1);
    await cityReady();
    expect(still(container)).not.toBeNull();
  });

  it('fades out once all tiles in the picture are drawn', async () => {
    const { container } = render(<CityView target={null} />);
    await cityReady();
    expect(still(container)).toHaveAttribute('data-start-still', 'loading');
    dispatch(container, 'visibleready');
    await frames();
    expect(still(container)).toHaveAttribute('data-start-still', 'fading');
    expect(still(container)).toHaveClass('opacity-0');
    fireEvent.transitionEnd(still(container) as Element);
    expect(still(container)).toBeNull();
  });

  it('goes at once when the view moves, and without fading with reduced motion', async () => {
    const first = render(<CityView target={null} />);
    await cityReady();
    dispatch(first.container, 'viewmoved');
    expect(still(first.container)).toHaveAttribute('data-start-still', 'fading');
    // Ohne transitionend (verdeckter Tab) räumt ein Zeitgeber auf
    await waitFor(() => expect(still(first.container)).toBeNull(), { timeout: 2000 });
    first.unmount();

    vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({ matches: query.includes('reduce'), media: query }) as MediaQueryList);
    const second = render(<CityView target={null} />);
    dispatch(second.container, 'viewmoved');
    expect(still(second.container)).toBeNull();
  });

  it('stays at most four seconds, even if tiles in the picture are still missing', async () => {
    const now = vi.spyOn(performance, 'now').mockReturnValue(5000);
    const { container } = render(<CityView target={null} />);
    await cityReady();
    // Vier Sekunden sind um, der Zeitgeber läuft sofort ab
    await waitFor(() => expect(still(container)).toHaveAttribute('data-start-still', 'fading'));
    now.mockRestore();
  });

  it('gives way when the still cannot be loaded', () => {
    const { container } = render(<CityView target={null} />);
    act(() => images.created[0]?.onerror?.());
    expect(still(container)).toBeNull();
    expect(container.querySelector('canvas')).not.toBeNull();
  });
});
