// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { afterFirstHtml } from './firstHtml';

/** Attrappe des PerformanceObserver: merkt sich die Beobachter, der Test meldet das Bild selbst */
class FakeObserver {
  static supportedEntryTypes: string[] = ['largest-contentful-paint'];
  static all: FakeObserver[] = [];
  options: PerformanceObserverInit | undefined;
  disconnected = false;

  constructor(private readonly callback: (list: { getEntries: () => unknown[] }) => void) {
    FakeObserver.all.push(this);
  }
  observe(options: PerformanceObserverInit) {
    this.options = options;
  }
  disconnect() {
    this.disconnected = true;
  }
  report(entries: unknown[] = [{}]) {
    this.callback({ getEntries: () => entries });
  }
}

function container(html: string): HTMLElement {
  const element = document.createElement('div');
  element.innerHTML = html;
  return element;
}

describe('afterFirstHtml', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    FakeObserver.all = [];
    FakeObserver.supportedEntryTypes = ['largest-contentful-paint'];
    vi.stubGlobal('PerformanceObserver', FakeObserver);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('starts at once when the server sent no content', () => {
    const start = vi.fn();
    afterFirstHtml(container(''), start);
    expect(start).toHaveBeenCalledTimes(1);
    expect(FakeObserver.all).toHaveLength(0);
  });

  it('waits until the browser has reported the first HTML as painted', () => {
    const start = vi.fn();
    afterFirstHtml(container('<p>Karte</p>'), start);
    expect(start).not.toHaveBeenCalled();
    expect(FakeObserver.all[0]?.options).toEqual({ type: 'largest-contentful-paint', buffered: true });

    FakeObserver.all[0]?.report();
    expect(start).toHaveBeenCalledTimes(1);
    expect(FakeObserver.all[0]?.disconnected).toBe(true);
    // Die Frist löst nicht noch einmal aus
    vi.advanceTimersByTime(5000);
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('keeps waiting when the observer reports without an entry', () => {
    const start = vi.fn();
    afterFirstHtml(container('<p>Karte</p>'), start);
    FakeObserver.all[0]?.report([]);
    expect(start).not.toHaveBeenCalled();
  });

  it('starts after the limit when no picture is reported', () => {
    const start = vi.fn();
    afterFirstHtml(container('<p>Karte</p>'), start, 500);
    vi.advanceTimersByTime(499);
    expect(start).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(start).toHaveBeenCalledTimes(1);
    expect(FakeObserver.all[0]?.disconnected).toBe(true);
    FakeObserver.all[0]?.report();
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('starts at once in a hidden tab, where nothing is painted', () => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    const start = vi.fn();
    afterFirstHtml(container('<p>Karte</p>'), start);
    expect(start).toHaveBeenCalledTimes(1);
    expect(FakeObserver.all).toHaveLength(0);
  });

  it('starts at once when the browser does not report this picture', () => {
    FakeObserver.supportedEntryTypes = ['paint'];
    const start = vi.fn();
    afterFirstHtml(container('<p>Karte</p>'), start);
    expect(start).toHaveBeenCalledTimes(1);

    vi.stubGlobal('PerformanceObserver', undefined);
    const again = vi.fn();
    afterFirstHtml(container('<p>Karte</p>'), again);
    expect(again).toHaveBeenCalledTimes(1);
  });
});
