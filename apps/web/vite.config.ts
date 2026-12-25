import preact from '@preact/preset-vite';
import { defineConfig } from 'vitest/config';

// GitHub Pages serves the site from /<repo-name>/. Override with VITE_BASE for a custom domain.
const base = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.VITE_BASE ?? '/Splendor-Twice/';

export default defineConfig(({ command }) => ({
  base: command === 'build' ? base : '/',
  plugins: [preact()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./test/setup.ts'],
  },
}));
