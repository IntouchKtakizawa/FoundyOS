/**
 * Production PWA / offline verification for FoundyOS.
 *
 * The service worker is only registered in production builds, so this script:
 *   1. starts `vite preview` against `dist/` on a private port,
 *   2. loads the app in headless Chromium and waits for the worker to install,
 *   3. checks the manifest and app icons,
 *   4. creates user data, cuts the network, reloads from cache, and opens every
 *      lazily-loaded app while offline,
 *   5. confirms the data survived and that `?app=` shortcuts still work online.
 *
 * Usage:
 *   npm run build && node scripts/verify-pwa.mjs
 *
 * Exits 0 only when every check passes. Never opens a visible browser window.
 */
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
// Port 4190 is on Node/undici's blocked-port list (Sieve), so `fetch` refuses it; 4390 is free.
const PORT = Number(process.env.PWA_PORT ?? 4390);
const BASE = `http://127.0.0.1:${PORT}`;

// Apps registered with React.lazy in src/apps/registry.tsx (must be precached as own chunks).
const LAZY_APPS = ['notes', 'code', 'paint', 'media', 'photos', 'calendar', 'tasks', 'clock', 'store', 'help'];
// Apps bundled eagerly into the main chunk (must open offline without any extra fetch).
const EAGER_APPS = ['files', 'terminal', 'editor', 'calculator', 'monitor', 'settings', 'snake'];

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}

async function waitForServer(url, timeoutMs = 20000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch {
      // not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  return false;
}

const preview = spawn(
  process.execPath,
  [join(ROOT, 'node_modules/vite/bin/vite.js'), 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'],
  { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, BROWSER: 'none' } },
);
let previewLog = '';
preview.stdout.on('data', (chunk) => (previewLog += chunk));
preview.stderr.on('data', (chunk) => (previewLog += chunk));

let browser;
let exitCode = 0;
let swOriginal = null;
const swDistPath = join(ROOT, 'dist/sw.js');
const restoreSw = () => {
  if (swOriginal === null) return;
  writeFileSync(swDistPath, swOriginal);
  swOriginal = null;
};
try {
  if (!(await waitForServer(BASE))) {
    throw new Error(`vite preview did not start on ${BASE}\n${previewLog}`);
  }

  // ---- Static PWA assets -------------------------------------------------
  const manifestRes = await fetch(`${BASE}/manifest.webmanifest`);
  const manifest = manifestRes.ok ? await manifestRes.json() : null;
  check('manifest is served', Boolean(manifest), `HTTP ${manifestRes.status}`);
  const sizes = manifest?.icons?.map((icon) => icon.sizes) ?? [];
  check('manifest declares app icons', sizes.includes('192x192') && sizes.includes('512x512'), sizes.join(', '));
  check('manifest has a maskable icon', Boolean(manifest?.icons?.some((icon) => icon.purpose === 'maskable')));
  check(
    'manifest is installable metadata',
    manifest?.display === 'standalone' && manifest?.start_url === '/' && manifest?.scope === '/',
    `${manifest?.display} · start ${manifest?.start_url} · scope ${manifest?.scope}`,
  );
  const iconUrls = [...new Set((manifest?.icons ?? []).map((icon) => `${BASE}${icon.src}`))];
  const iconStatuses = await Promise.all(
    iconUrls.map(async (url) => {
      const res = await fetch(url);
      return `${res.status} ${res.headers.get('content-type') ?? ''}`;
    }),
  );
  check('every manifest icon resolves', iconStatuses.every((status) => status.startsWith('200 image/png')), iconStatuses.join(' | '));

  const swRes = await fetch(`${BASE}/sw.js`);
  const swSource = await swRes.text();
  check('service worker is served without build placeholders', swRes.ok && !swSource.includes('self.__FOUNDY_'), `HTTP ${swRes.status}`);

  // ---- First visit: register, install, claim ------------------------------
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  let phase = 'online';
  page.on('pageerror', (error) => pageErrors.push(`[${phase}] ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(`[${phase}] ${message.text()}`);
  });

  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
  await page.getByTestId('dock-start').waitFor({ state: 'visible', timeout: 15000 });
  const ready = await page.evaluate(async () => {
    const registration = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise((resolve) => setTimeout(() => resolve(null), 15000)),
    ]);
    return registration ? { scope: registration.scope, state: registration.active?.state } : null;
  });
  check('service worker installs', ready?.state === 'activated', JSON.stringify(ready));

  // The first page load is not controlled until the worker claims clients; a reload confirms it.
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByTestId('dock-start').waitFor({ state: 'visible', timeout: 15000 });
  const controlled = await page.evaluate(() => Boolean(navigator.serviceWorker.controller));
  check('page is controlled by the service worker', controlled);

  const cacheInfo = await page.evaluate(async () => {
    const keys = await caches.keys();
    const out = {};
    for (const key of keys) out[key] = (await (await caches.open(key)).keys()).map((request) => new URL(request.url).pathname);
    return out;
  });
  const cacheNames = Object.keys(cacheInfo).filter((key) => key.startsWith('foundyos-shell-'));
  const cached = cacheNames.length ? cacheInfo[cacheNames[0]] : [];
  check('app-shell cache exists', cacheNames.length === 1, cacheNames.join(', '));
  check(
    'precache includes shell, styles, main bundle and icons',
    ['/', '/index.html', '/manifest.webmanifest', '/favicon.svg', '/icons/icon-192.png', '/icons/icon-512.png'].every((path) => cached.includes(path)) &&
      cached.some((path) => path.endsWith('.css')) &&
      cached.some((path) => /\/assets\/index-.*\.js$/.test(path)),
    `${cached.length} entries`,
  );
  check(
    'precache includes the lazily-loaded app chunks',
    LAZY_APPS.every((app) => cached.some((path) => path.includes(`/assets/${app[0].toUpperCase()}${app.slice(1)}-`))),
    LAZY_APPS.map((app) => `${app}:${cached.some((path) => path.includes(`/${app[0].toUpperCase()}${app.slice(1)}-`)) ? 'y' : 'n'}`).join(' '),
  );

  // ---- User data created before going offline ----------------------------
  await page.getByTestId('dock-notes').click();
  await page.getByTestId('window-notes').waitFor({ state: 'visible' });
  await page.getByTestId('notes-new').click();
  await page.getByTestId('notes-title').fill('Offline memo');
  await page.getByTestId('notes-editor').fill('Written before the network went away.');
  await page.waitForFunction(
    () => (document.querySelector('[data-testid="notes-status"]')?.textContent ?? '').startsWith('Saved'),
    undefined,
    { timeout: 8000 },
  );
  // Debounced writes are flushed by the store subscription; give the storage write a beat.
  await page.waitForTimeout(400);
  await page.getByTestId('window-close-notes').click({ force: true });

  // ---- Go offline ---------------------------------------------------------
  phase = 'offline';
  await context.setOffline(true);
  let reloadError = '';
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 15000 }).catch((error) => (reloadError = error.message.split('\n')[0]));
  await page.getByTestId('dock-start').waitFor({ state: 'visible', timeout: 15000 }).catch(() => undefined);
  // The desktop fades its 1.1 s boot splash; wait for it to leave before judging the offline boot.
  await page
    .waitForFunction(() => !document.querySelector('[data-testid="boot-screen"]'), undefined, { timeout: 8000 })
    .catch(() => undefined);
  const offlineState = await page.evaluate(() => ({
    title: document.title,
    online: navigator.onLine,
    start: Boolean(document.querySelector('[data-testid="dock-start"]')),
    boot: Boolean(document.querySelector('[data-testid="boot-screen"]')),
  }));
  check(
    'reload with no network boots the desktop from cache',
    !reloadError && offlineState.start && !offlineState.boot && offlineState.online === false,
    reloadError || JSON.stringify(offlineState),
  );

  // Every lazily-loaded app must open from the precache while offline.
  const appFailures = [];
  for (const app of [...EAGER_APPS, ...LAZY_APPS]) {
    if (!(await page.getByTestId(`dock-${app}`).count())) {
      appFailures.push(`${app}: not on dock`);
      continue;
    }
    await page.getByTestId(`dock-${app}`).click();
    const opened = await page
      .getByTestId(`window-${app}`)
      .waitFor({ state: 'visible', timeout: 8000 })
      .then(() => true)
      .catch(() => false);
    const boundary = opened && (await page.locator(`[data-testid="window-${app}"] .app-error`).count()) > 0;
    if (!opened || boundary) appFailures.push(`${app}: ${opened ? 'error boundary' : 'did not open'}`);
    if (opened) await page.getByTestId(`window-close-${app}`).click({ force: true });
  }
  check(
    'every app (eager + lazy) opens offline',
    appFailures.length === 0,
    appFailures.join('; ') || `${EAGER_APPS.length} eager + ${LAZY_APPS.length} lazy`,
  );

  // Settings should report offline mode with the offline cache active.
  await page.getByTestId('dock-settings').click();
  await page.getByTestId('window-settings').waitFor({ state: 'visible' });
  await page.getByTestId('settings-nav-performance').click();
  const networkBadge = (await page.getByTestId('settings-perf-network').textContent()) ?? '';
  check(
    'Settings reports Offline with cache active',
    networkBadge.includes('Offline') && networkBadge.includes('Offline cache active'),
    networkBadge.trim(),
  );
  await page.getByTestId('window-close-settings').click({ force: true });

  // The note written before the outage is still there.
  await page.getByTestId('dock-notes').click();
  await page.getByTestId('window-notes').waitFor({ state: 'visible' });
  const notesText = await page.getByTestId('notes-app').innerText();
  check('user data survives the offline reload', notesText.includes('Offline memo'), 'note found in Notes');
  await page.getByTestId('window-close-notes').click({ force: true });

  // ---- Back online: manifest shortcut -------------------------------------
  phase = 'online-again';
  await context.setOffline(false);
  // The first navigation after being offline may race the network coming back; retry once.
  await page.goto(`${BASE}/?app=terminal`, { waitUntil: 'domcontentloaded' });
  const shortcutOpened = await page
    .getByTestId('window-terminal')
    .waitFor({ state: 'visible', timeout: 12000 })
    .then(() => true)
    .catch(() => false);
  await page.waitForTimeout(300);
  const cleanedUrl = await page.evaluate(() => `${location.pathname}${location.search}`);
  check('?app=terminal shortcut opens Terminal and cleans the URL', shortcutOpened && cleanedUrl === '/', `url ${cleanedUrl}`);
  const afterOnline = await page.evaluate(async () => {
    const keys = await caches.keys();
    return { controlled: Boolean(navigator.serviceWorker.controller), caches: keys };
  });
  check('service worker stays in control after reconnecting', afterOnline.controlled && afterOnline.caches.length === 1, afterOnline.caches.join(', '));

  // ---- Update handshake: a new worker waits for the person, then swaps cleanly ----
  // Simulate a deploy by stamping a new build id into the built worker, then restore the file.
  swOriginal = readFileSync(swDistPath, 'utf8');
  const nextBuildId = `update-test-${Date.now().toString(36)}`;
  await page.evaluate(() => {
    localStorage.setItem('foundy.update.marker', 'kept');
    window.__beforeUpdate = true;
  });
  writeFileSync(swDistPath, swOriginal.replace(/const BUILD_ID = "[^"]+"/, `const BUILD_ID = "${nextBuildId}"`));
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    await registration?.update();
  });
  const bannerShown = await page
    .getByTestId('update-banner')
    .waitFor({ state: 'visible', timeout: 15000 })
    .then(() => true)
    .catch(() => false);
  const bannerText = bannerShown ? (await page.getByTestId('update-banner').innerText()).replace(/\s+/g, ' ').trim() : '';
  check(
    'a new build shows the Update ready banner without reloading on its own',
    bannerShown && bannerText.includes('new FoundyOS version is ready') && (await page.evaluate(() => window.__beforeUpdate === true)),
    bannerText || 'banner never appeared',
  );
  let reloaded = false;
  if (bannerShown) {
    await page.getByTestId('update-reload').click();
    reloaded = await page
      .waitForFunction(() => window.__beforeUpdate === undefined, undefined, { timeout: 15000 })
      .then(() => true)
      .catch(() => false);
    await page.getByTestId('dock-start').waitFor({ state: 'visible', timeout: 15000 }).catch(() => undefined);
    await page.waitForTimeout(500);
  }
  const afterUpdate = await page.evaluate(async () => ({
    marker: localStorage.getItem('foundy.update.marker'),
    caches: await caches.keys(),
    controller: Boolean(navigator.serviceWorker.controller),
    banner: Boolean(document.querySelector('[data-testid="update-banner"]')),
    start: Boolean(document.querySelector('[data-testid="dock-start"]')),
  }));
  check(
    'Reload to update activates the new worker, drops the old cache and keeps user data',
    reloaded &&
      afterUpdate.controller &&
      !afterUpdate.banner &&
      afterUpdate.start &&
      afterUpdate.marker === 'kept' &&
      afterUpdate.caches.length === 1 &&
      afterUpdate.caches[0] === `foundyos-shell-${nextBuildId}`,
    `reloaded ${reloaded} · caches ${afterUpdate.caches.join(', ')} · marker ${afterUpdate.marker}`,
  );
  restoreSw();

  const realPageErrors = pageErrors.filter((line) => !line.includes('net::ERR_INTERNET_DISCONNECTED'));
  check('no uncaught page errors', realPageErrors.length === 0, realPageErrors.slice(0, 4).join(' | '));
  const notableConsole = consoleErrors.filter(
    (line) => !/ERR_INTERNET_DISCONNECTED|Failed to load resource|net::ERR_FAILED/.test(line),
  );
  check('no console errors (network-cut noise ignored)', notableConsole.length === 0, notableConsole.slice(0, 4).join(' | '));
} catch (error) {
  console.error('PWA verification crashed:', error?.stack ?? error);
  exitCode = 1;
} finally {
  restoreSw();
  await browser?.close().catch(() => undefined);
  preview.kill('SIGTERM');
  // Give the child a moment to release the port before the process exits.
  await new Promise((resolve) => setTimeout(resolve, 300));
}

const failed = results.filter((result) => !result.ok);
console.log(`\n${results.length - failed.length}/${results.length} PWA checks passed.`);
if (failed.length) exitCode = 1;
process.exit(exitCode);
