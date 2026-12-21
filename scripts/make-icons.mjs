/**
 * Generates the PWA PNG icons in public/icons/ from the FoundyOS brand mark.
 * Run with `node scripts/make-icons.mjs` (headless Chromium, no visible window).
 */
import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';

const OUT = 'public/icons';
await mkdir(OUT, { recursive: true });

const GRADIENT = `
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#a78bfa" />
      <stop offset="0.55" stop-color="#6366f1" />
      <stop offset="1" stop-color="#22d3ee" />
    </linearGradient>
  </defs>`;
const GLYPH = `<path d="M21 45V19h15.5c6.4 0 10.5 3.6 10.5 9.1 0 3.6-1.9 6.3-5 7.6l5.8 9.3H39l-4.6-8H29v8h-8Zm8-14.4h6.7c2.3 0 3.8-1.2 3.8-3.2s-1.5-3.2-3.8-3.2H29v6.4Z" fill="#ffffff" />
  <circle cx="47.5" cy="45" r="3" fill="#ffffff" opacity="0.9" />`;

const variant = {
  // Rounded tile with transparent margin — used for browser tabs, home screens and shortcuts.
  any: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="100%" height="100%">${GRADIENT}
    <rect x="4" y="4" width="56" height="56" rx="16" fill="url(#g)" />${GLYPH}</svg>`,
  // Full-bleed background with the mark inside the 80% maskable safe zone.
  maskable: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="100%" height="100%">${GRADIENT}
    <rect width="64" height="64" fill="url(#g)" />
    <g transform="translate(32 32) scale(0.72) translate(-32 -32)">${GLYPH}</g></svg>`,
};

const browser = await chromium.launch({ headless: true });
const targets = [
  { file: 'icon-192.png', size: 192, kind: 'any' },
  { file: 'icon-512.png', size: 512, kind: 'any' },
  { file: 'icon-maskable-512.png', size: 512, kind: 'maskable' },
  { file: 'apple-touch-icon.png', size: 180, kind: 'maskable' },
];

for (const target of targets) {
  const page = await browser.newPage({ viewport: { width: target.size, height: target.size }, deviceScaleFactor: 1 });
  const background = target.kind === 'any' ? 'transparent' : '#6366f1';
  await page.setContent(
    `<!doctype html><html><body style="margin:0;background:${background}"><div style="width:${target.size}px;height:${target.size}px">${variant[target.kind]}</div></body></html>`,
  );
  await page.screenshot({ path: `${OUT}/${target.file}`, omitBackground: target.kind === 'any' });
  await page.close();
  console.log('wrote', `${OUT}/${target.file}`, `${target.size}x${target.size}`);
}
await browser.close();
