import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { defineConfig, type Plugin } from 'vitest/config';
import react from '@vitejs/plugin-react';

/**
 * After `vite build`, stamp `dist/sw.js` with the list of hashed files in the
 * build so the service worker can precache the entire app shell for offline use.
 * The service worker itself is never cached and never caches user data.
 */
function foundyPwaPrecache(): Plugin {
  let outDir = 'dist';
  return {
    name: 'foundyos-pwa-precache',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir;
    },
    closeBundle() {
      const files: string[] = [];
      const walk = (dir: string) => {
        for (const entry of readdirSync(dir)) {
          const full = join(dir, entry);
          if (statSync(full).isDirectory()) walk(full);
          else files.push(full);
        }
      };
      walk(outDir);
      const precache = [
        '/',
        '/index.html',
        ...files
          .filter((file) => !file.endsWith(`${sep}sw.js`) && !file.endsWith('.map'))
          .map((file) => `/${relative(outDir, file).split(sep).join('/')}`),
      ];
      const swPath = join(outDir, 'sw.js');
      const buildId = Date.now().toString(36);
      const source = readFileSync(swPath, 'utf8');
      writeFileSync(
        swPath,
        source
          .replace('self.__FOUNDY_BUILD_ID__', JSON.stringify(buildId))
          .replace('self.__FOUNDY_PRECACHE__', JSON.stringify([...new Set(precache)])),
      );
    },
  };
}

export default defineConfig({
  plugins: [react(), foundyPwaPrecache()],
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.ts'],
    restoreMocks: true,
  },
});
