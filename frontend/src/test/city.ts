import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { vi } from 'vitest';

/** Ersetzt fetch für /city/…: liefert die echten Dateien aus public/city, sonst 404 */
export function mockCity() {
  const fetchMock = vi.fn((input: RequestInfo | URL) => {
    const path = String(input);
    if (!path.startsWith('/city/')) {
      return Promise.resolve(new Response('{}', { status: 404 }));
    }
    try {
      return Promise.resolve(new Response(readFileSync(join(__dirname, '..', '..', '..', 'public', path))));
    } catch {
      return Promise.resolve(new Response('', { status: 404 }));
    }
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}
