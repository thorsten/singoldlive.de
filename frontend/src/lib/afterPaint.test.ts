// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { afterPaint } from './afterPaint';

describe('afterPaint', () => {
  let frames: FrameRequestCallback[] = [];

  beforeEach(() => {
    vi.useFakeTimers();
    frames = [];
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('runs once after the frame is painted, not inside it', () => {
    const callback = vi.fn();
    afterPaint(callback);
    expect(callback).not.toHaveBeenCalled();
    frames[0]?.(16);
    expect(callback).not.toHaveBeenCalled();
    vi.advanceTimersByTime(0);
    expect(callback).toHaveBeenCalledTimes(1);
    // Der Zeitgeber für den verdeckten Tab löst nicht noch einmal aus
    vi.advanceTimersByTime(1000);
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('runs after the fallback when no frame comes, as in a hidden tab', () => {
    const callback = vi.fn();
    afterPaint(callback, 200);
    vi.advanceTimersByTime(199);
    expect(callback).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(callback).toHaveBeenCalledTimes(1);
    frames[0]?.(500);
    vi.advanceTimersByTime(10);
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('can be cancelled before and after the frame', () => {
    const first = vi.fn();
    afterPaint(first)();
    frames[0]?.(16);
    vi.advanceTimersByTime(1000);
    expect(first).not.toHaveBeenCalled();

    const second = vi.fn();
    const cancel = afterPaint(second);
    frames[1]?.(16);
    cancel();
    vi.advanceTimersByTime(1000);
    expect(second).not.toHaveBeenCalled();
  });
});
