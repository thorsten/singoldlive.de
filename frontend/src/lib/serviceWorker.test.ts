// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isInstalled, registerServiceWorker } from './serviceWorker';

function fakeNavigator(register: ReturnType<typeof vi.fn>, postMessage = vi.fn()): Navigator {
  return { serviceWorker: { register, ready: Promise.resolve({ active: { postMessage } }) } } as unknown as Navigator;
}

/** Bis die Kette aus register, ready und postMessage durch ist */
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('registerServiceWorker', () => {
  beforeEach(() => {
    vi.spyOn(performance, 'getEntriesByType').mockReturnValue([{ name: 'https://singoldlive.test/build/assets/app-abc.js' } as PerformanceEntry]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('registers /sw.js once the page has loaded', async () => {
    const register = vi.fn().mockResolvedValue({});
    const postMessage = vi.fn();
    registerServiceWorker(true, fakeNavigator(register, postMessage), false);
    expect(register).not.toHaveBeenCalled();

    window.dispatchEvent(new Event('load'));
    expect(register).toHaveBeenCalledWith('/sw.js');
    await settled();
    // Was die Seite schon geladen hat, nennt sie dem Service Worker; die ganze Stadt bestellt nur die installierte App
    expect(postMessage).toHaveBeenCalledTimes(1);
    expect(postMessage).toHaveBeenCalledWith({ type: 'cache-assets', urls: ['https://singoldlive.test/build/assets/app-abc.js'] });
  });

  it('reports build files that finish loading after the first message', async () => {
    // Die nachgeladene Engine: Anfrage vor dem Service Worker begonnen, fertig erst nach der ersten Nachricht
    const observers: { callback: PerformanceObserverCallback; options: PerformanceObserverInit | undefined }[] = [];
    vi.stubGlobal(
      'PerformanceObserver',
      class {
        constructor(private readonly callback: PerformanceObserverCallback) {}
        observe(options?: PerformanceObserverInit) {
          observers.push({ callback: this.callback, options });
        }
      },
    );
    const postMessage = vi.fn();
    registerServiceWorker(true, fakeNavigator(vi.fn().mockResolvedValue({}), postMessage), false);
    window.dispatchEvent(new Event('load'));
    await settled();
    // Frühere Tests haben eigene Listener für load hinterlassen: Es zählt der letzte
    expect(observers.at(-1)?.options).toEqual({ type: 'resource' });
    const entries = (names: string[]) => ({ getEntries: () => names.map((name) => ({ name })) }) as unknown as PerformanceObserverEntryList;
    const observer = observers.at(-1) as (typeof observers)[0];
    observer.callback(entries(['https://singoldlive.test/api/live']), {} as PerformanceObserver);
    expect(postMessage).toHaveBeenCalledTimes(1);
    observer.callback(entries(['https://singoldlive.test/build/assets/Engine-abc.js', 'https://singoldlive.test/city/lod2/x0z0.bin']), {} as PerformanceObserver);
    expect(postMessage).toHaveBeenLastCalledWith({ type: 'cache-assets', urls: ['https://singoldlive.test/build/assets/Engine-abc.js'] });
    vi.unstubAllGlobals();
  });

  it('asks for the whole city when the page runs as an installed app', async () => {
    const postMessage = vi.fn();
    registerServiceWorker(true, fakeNavigator(vi.fn().mockResolvedValue({}), postMessage), true);
    window.dispatchEvent(new Event('load'));
    await settled();
    expect(postMessage).toHaveBeenCalledWith({ type: 'cache-city' });
  });

  it('does nothing when disabled', () => {
    const register = vi.fn().mockResolvedValue({});
    registerServiceWorker(false, fakeNavigator(register), false);
    window.dispatchEvent(new Event('load'));
    expect(register).not.toHaveBeenCalled();
  });

  it('does nothing without service worker support', () => {
    const listener = vi.spyOn(window, 'addEventListener');
    registerServiceWorker(true, {} as Navigator, false);
    expect(listener).not.toHaveBeenCalled();
  });

  it('swallows a failed registration', async () => {
    const register = vi.fn().mockRejectedValue(new Error('blocked'));
    registerServiceWorker(true, fakeNavigator(register), true);
    window.dispatchEvent(new Event('load'));
    await expect(register.mock.results[0]?.value).rejects.toThrow('blocked');
    await settled();
  });
});

describe('isInstalled', () => {
  const win = (standaloneMedia: boolean, standalone?: boolean): Window =>
    ({ matchMedia: () => ({ matches: standaloneMedia }), navigator: { standalone } }) as unknown as Window;

  it('is true in a standalone window and on iOS from the home screen', () => {
    expect(isInstalled(win(true))).toBe(true);
    expect(isInstalled(win(false, true))).toBe(true);
  });

  it('is false in a browser tab, also without matchMedia', () => {
    expect(isInstalled(win(false))).toBe(false);
    expect(isInstalled({ navigator: {} } as unknown as Window)).toBe(false);
  });
});
