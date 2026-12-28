import { afterEach, describe, expect, it, vi } from 'vitest';
import { keepAwake, reloadDue } from './kiosk';

describe('reloadDue', () => {
  const loaded = new Date(2026, 11, 28, 14, 0).getTime();

  it('reloads in the hour after four at night', () => {
    expect(reloadDue(loaded, new Date(2026, 11, 29, 4, 5))).toBe(true);
  });

  it('does not reload during the day', () => {
    expect(reloadDue(loaded, new Date(2026, 11, 28, 20, 0))).toBe(false);
    expect(reloadDue(loaded, new Date(2026, 11, 29, 5, 0))).toBe(false);
  });

  it('does not reload again right after it has reloaded', () => {
    expect(reloadDue(new Date(2026, 11, 29, 4, 5).getTime(), new Date(2026, 11, 29, 4, 10))).toBe(false);
  });
});

describe('keepAwake', () => {
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'wakeLock');
  });

  function lock() {
    const release = vi.fn(() => Promise.resolve());
    const request = vi.fn(() => Promise.resolve({ release }));
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } });
    return { request, release };
  }

  it('asks the browser to keep the screen on and lets go at the end', async () => {
    const { request, release } = lock();
    const stop = keepAwake();
    expect(request).toHaveBeenCalledWith('screen');
    await Promise.resolve();
    stop();
    expect(release).toHaveBeenCalled();
  });

  it('asks again when the page comes back, because the browser drops the lock in a hidden tab', () => {
    const { request } = lock();
    const stop = keepAwake();
    document.dispatchEvent(new Event('visibilitychange'));
    expect(request).toHaveBeenCalledTimes(2);
    stop();
    document.dispatchEvent(new Event('visibilitychange'));
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('does nothing where the browser has no wake lock or refuses it', async () => {
    expect(() => keepAwake()()).not.toThrow();
    const request = vi.fn(() => Promise.reject(new Error('NotAllowedError')));
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } });
    const stop = keepAwake();
    await Promise.resolve();
    expect(() => stop()).not.toThrow();
  });
});
