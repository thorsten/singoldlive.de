// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { loadQuality, pixelRatio, QUALITY, QUALITY_KEY, QualityGovernor, saveQuality, startLevel } from './quality';

describe('quality', () => {
  it('lowers the pixel density by level and caps big windows', () => {
    expect(pixelRatio('high', 3, 402, 690)).toBe(2);
    expect(pixelRatio('medium', 3, 402, 690)).toBe(1.5);
    expect(pixelRatio('low', 3, 402, 690)).toBe(1);
    expect(pixelRatio('high', 1, 800, 600)).toBe(1);
    // Mac mini aus Phase 1: 2560 × 1222 bei hoch wäre 12,5 MP. Jede Stufe hat ihr eigenes Budget, sonst sähen in
    // einem so großen Fenster alle drei gleich aus
    const pixels = (['low', 'medium', 'high'] as const).map((level) => 2560 * 1222 * pixelRatio(level, 2, 2560, 1222) ** 2);
    expect(pixels.map((count) => Math.round(count / 100_000) / 10)).toEqual([1.5, 3, 6]);
    expect(pixels[2]).toBeLessThanOrEqual(QUALITY.high.maxPixels + 1);
    expect(pixelRatio('low', 1, 100_000, 100_000)).toBe(0.5);
    expect(QUALITY.low.shadows).toBe(false);
  });

  it('steps down after four slow seconds and up after twenty fast ones', () => {
    const governor = new QualityGovernor();
    expect([28, 25, 29].map((fps) => governor.second(fps))).toEqual([null, null, null]);
    expect(governor.second(20)).toBe('low');
    expect(governor.second(10)).toBeNull();
    for (let k = 0; k < 19; k++) {
      expect(governor.second(60)).toBeNull();
    }
    expect(governor.second(59)).toBe('medium');
    for (let k = 0; k < 20; k++) {
      governor.second(120, 120);
    }
    expect(governor.level).toBe('high');
    expect(governor.second(60)).toBeNull();
  });

  it('keeps a level set by hand until released', () => {
    const governor = new QualityGovernor('high');
    governor.set('low');
    for (let k = 0; k < 30; k++) {
      expect(governor.second(60)).toBeNull();
    }
    expect(governor.level).toBe('low');
    governor.set(null);
    for (let k = 0; k < 19; k++) governor.second(60);
    expect(governor.second(60)).toBe('medium');
  });
});

describe('startLevel', () => {
  it('starts low when the CPU renders and medium on a graphics card', () => {
    expect(startLevel('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)')).toBe('low');
    expect(startLevel('llvmpipe (LLVM 19.1.7, 256 bits)')).toBe('low');
    expect(startLevel('ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe('low');
    expect(startLevel('ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)')).toBe('medium');
    expect(startLevel('Apple GPU')).toBe('medium');
    expect(startLevel('')).toBe('medium');
  });

  it('remembers a fixed level in the browser and forgets it on automatic', () => {
    expect(loadQuality()).toBe('auto');
    saveQuality('high');
    expect(window.localStorage.getItem(QUALITY_KEY)).toBe('high');
    expect(loadQuality()).toBe('high');
    saveQuality('auto');
    expect(window.localStorage.getItem(QUALITY_KEY)).toBeNull();
    expect(loadQuality()).toBe('auto');
  });

  it('ignores a broken entry and a browser without storage', () => {
    window.localStorage.setItem(QUALITY_KEY, 'ultra');
    expect(loadQuality()).toBe('auto');
    const blocked = () => {
      throw new Error('blocked');
    };
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
    expect(loadQuality()).toBe('auto');
    expect(() => saveQuality('low')).not.toThrow();
    get.mockRestore();
    set.mockRestore();
  });
});
