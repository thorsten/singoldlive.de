// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { clock, dateTime, embedded } from './format';

describe('format', () => {
  afterEach(() => {
    document.getElementById('probe')?.remove();
  });

  it('formats in local time', () => {
    expect(clock('2026-12-21T18:26:00+00:00')).toBe('19:26');
    expect(dateTime('2026-12-21T18:26:00+00:00')).toBe('21.12., 19:26');
  });

  it('reads embedded JSON and survives broken or missing data', () => {
    expect(embedded('probe')).toBeNull();
    const script = document.createElement('script');
    script.type = 'application/json';
    script.id = 'probe';
    script.textContent = '{"a":1}';
    document.body.append(script);
    expect(embedded<{ a: number }>('probe')).toEqual({ a: 1 });
    script.textContent = '{kaputt';
    expect(embedded('probe')).toBeNull();
    script.textContent = '';
    expect(embedded('probe')).toBeNull();
  });
});
