import { afterEach, vi } from 'vitest';

// Tests without a DOM run in node (vite.config.ts): testing-library and the stand-ins for jsdom load only with a DOM
if (typeof window !== 'undefined') {
  await import('./setup.dom');
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
