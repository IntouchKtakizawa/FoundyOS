import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

/**
 * Relative base (".") keeps the production build portable: it works at the site
 * root, on GitHub Pages project paths such as /FoundyOS/, and inside the
 * service-worker scope without extra configuration.
 */
export default defineConfig({
  base: './',
  plugins: [react()],
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.ts'],
    restoreMocks: true,
  },
});
