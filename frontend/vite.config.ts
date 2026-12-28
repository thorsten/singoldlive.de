/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import { configDefaults } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import symfony from 'vite-plugin-symfony';

const devOrigin = process.env.VITE_DEV_SERVER_ORIGIN ?? 'http://localhost:5173';

export default defineConfig({
  plugins: [react(), tailwindcss(), symfony({ originOverride: devOrigin })],
  base: '/build/',
  build: {
    outDir: '../public/build',
    emptyOutDir: true,
    manifest: true,
    rollupOptions: {
      input: { app: './src/main.tsx' },
    },
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    origin: devOrigin,
    cors: true,
  },
  test: {
    globals: false,
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    // e2e/*.spec.ts gehören Playwright (npm run e2e)
    exclude: [...configDefaults.exclude, 'e2e/**'],
    // jsdom aufzubauen kostete fast die Hälfte der Laufzeit. Nur Tests von Komponenten (*.test.tsx) bekommen es von
    // selbst; ein *.test.ts, das das DOM braucht, verlangt es in der ersten Zeile: // @vitest-environment jsdom
    projects: [
      { extends: true, test: { name: 'dom', environment: 'jsdom', include: ['src/**/*.test.tsx'] } },
      { extends: true, test: { name: 'node', environment: 'node', include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'] } },
    ],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      // Der dünne WebGL-Teil und die Einstiege der Worker sind ausgenommen und mit Playwright geprüft (docs/DECISIONS.md)
      exclude: ['src/main.tsx', 'src/test/**', 'src/**/*.test.{ts,tsx}', 'src/vite-env.d.ts', 'src/engine/webgl/**', 'src/engine/tileWorker.entry.ts', 'src/engine/shade/sunWorker.entry.ts'],
      reporter: ['text-summary', 'text', 'lcov'],
      thresholds: { lines: 80, statements: 80, functions: 80, branches: 80 },
    },
  },
});
