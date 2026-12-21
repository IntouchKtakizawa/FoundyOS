/**
 * Visual inspection helper. Runs headless Chromium and captures screenshots of the key views
 * into artifacts/pass-*.png for manual review. Not part of the test suite.
 *
 * Usage:  node scripts/browser-pass.mjs            (dev server on 127.0.0.1:5173)
 *         FOUNDYOS_URL=http://127.0.0.1:4173 node scripts/browser-pass.mjs
 */
import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';

const base = process.env.FOUNDYOS_URL ?? 'http://127.0.0.1:5173';
await mkdir('artifacts', { recursive: true });
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const issues = [];
page.on('console', (message) => {
  if (message.type() === 'error' || message.type() === 'warning') {
    issues.push(`${message.type()}: ${message.text()}`);
  }
});
page.on('pageerror', (error) => issues.push(`pageerror: ${error.message}`));

const shot = async (name) => {
  await page.screenshot({ path: `artifacts/pass-${name}.png` });
  console.log('shot', name);
};

/** Wait out the boot splash and any opening animation so shots are not caught mid-transition. */
const settle = async (ms = 550) => page.waitForTimeout(ms);

const closeWindow = async (app) => {
  await page.getByTestId(`window-close-${app}`).click({ force: true });
  await page.waitForTimeout(200);
};

const openFromDock = async (app) => {
  await page.getByTestId(`dock-${app}`).click();
  await page.getByTestId(`window-${app}`).waitFor({ state: 'visible', timeout: 8000 });
  await settle(650);
};

const openFromStart = async (app) => {
  await page.getByTestId('dock-start').click();
  await settle(300);
  await page.getByTestId('start-search').fill(app);
  await settle(250);
  await page.getByTestId(`start-app-${app}`).first().click();
  await page.getByTestId(`window-${app}`).waitFor({ state: 'visible', timeout: 8000 });
  await settle(650);
};

await page.goto(base, { waitUntil: 'networkidle' });
await page.getByTestId('dock-start').waitFor({ state: 'visible', timeout: 15000 });
await page.waitForFunction(() => !document.querySelector('[data-testid="boot-screen"]'), undefined, { timeout: 8000 }).catch(() => {});
await settle(400);
await shot('desktop');

// ---- Start menu ------------------------------------------------------------
await page.getByTestId('dock-start').click();
await settle(350);
await shot('start-menu');
await page.getByTestId('start-search').fill('welcome');
await settle(200);
await shot('start-search');
await page.getByTestId('start-search').fill('foundy');
await settle(200);
await shot('start-foundy');
await page.keyboard.press('Escape');

// ---- The seven original apps ------------------------------------------------
const originalApps = ['files', 'terminal', 'editor', 'calculator', 'monitor', 'settings', 'snake'];
for (const app of originalApps) {
  await openFromDock(app);
  await shot(`app-${app}`);
  await closeWindow(app);
}

// ---- Ten v1.1 apps -----------------------------------------------------------
// Photos: put one of the captured screenshots into the library so the grid is not just an empty state.
await openFromDock('photos');
if (issues.length === 0) {
  await page.getByTestId('photos-upload-input').setInputFiles('artifacts/pass-desktop.png');
  await settle(900);
  await shot('app-photos');
  await closeWindow('photos');
}

for (const app of ['notes', 'code', 'paint', 'media', 'calendar', 'tasks', 'clock', 'store', 'help']) {
  await openFromDock(app);
  await shot(`app-${app}`);
  await closeWindow(app);
}

// ---- Settings sections worth showing separately --------------------------------
await openFromDock('settings');
for (const section of ['personalization', 'storage', 'backup']) {
  await page.getByTestId(`settings-nav-${section}`).click();
  await settle(350);
  await shot(`settings-${section}`);
}
await page.getByTestId('settings-nav-appearance').click();
await settle(300);
await closeWindow('settings');

// ---- Notification centre -----------------------------------------------------
await page.getByTestId('notifications-button').click();
await settle(350);
await shot('notifications');
await page.keyboard.press('Escape');

// ---- Light theme ---------------------------------------------------------------
await page.getByTestId('theme-toggle').click();
await settle(400);
await shot('desktop-light');
await openFromDock('files');
await shot('files-light');
await closeWindow('files');
await openFromDock('settings');
await shot('settings-light');
await closeWindow('settings');
await page.getByTestId('theme-toggle').click();
await settle(250);

// ---- Phone width (390 × 844) -----------------------------------------------------
await page.setViewportSize({ width: 390, height: 844 });
await settle(550);
await shot('mobile-desktop');
await page.getByTestId('dock-start').click();
await settle(350);
await shot('mobile-start');
await page.keyboard.press('Escape');
await page.getByTestId('dock-files').click();
await page.getByTestId('window-files').waitFor({ state: 'visible' });
await settle(600);
await shot('mobile-files');
await closeWindow('files');
await page.getByTestId('dock-calculator').click();
await page.getByTestId('window-calculator').waitFor({ state: 'visible' });
await settle(600);
await shot('mobile-calculator');
await closeWindow('calculator');
// v1.1 apps are launched from the Start menu at phone width (the dock keeps the seven original apps).
await openFromStart('notes');
await shot('mobile-notes');
await closeWindow('notes');

// ---- Tablet width (834 × 1112) -----------------------------------------------------
await page.setViewportSize({ width: 834, height: 1112 });
await settle(600);
await shot('tablet-desktop');
// At tablet and phone widths the dock keeps the seven original apps; extra apps launch from Start.
await openFromStart('notes');
await shot('tablet-notes');
await closeWindow('notes');

console.log('issues', JSON.stringify(issues, null, 2));
await browser.close();
process.exit(issues.length ? 1 : 0);
