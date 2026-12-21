/**
 * One-off visual inspection helper. Runs headless Chromium and captures screenshots
 * of the key views into artifacts/ for manual review. Not part of the test suite.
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

await page.goto(base, { waitUntil: 'networkidle' });
await shot('desktop');

await page.getByTestId('dock-start').click();
await page.waitForTimeout(350);
await shot('start-menu');
await page.getByTestId('start-search').fill('welcome');
await page.waitForTimeout(200);
await shot('start-search');
await page.keyboard.press('Escape');

const apps = ['files', 'terminal', 'editor', 'calculator', 'monitor', 'settings', 'snake', 'tasks'];
for (const app of apps) {
  await page.getByTestId(`dock-${app}`).click();
  await page.waitForTimeout(550);
  const win = page.getByTestId(`window-${app}`);
  const box = await win.boundingBox();
  console.log(app, 'window', JSON.stringify(box));
  await shot(`app-${app}`);
  await page.getByTestId(`window-close-${app}`).click({ force: true });
  await page.waitForTimeout(150);
}

await page.getByTestId('notifications-button').click();
await page.waitForTimeout(350);
await shot('notifications');
await page.keyboard.press('Escape');

await page.getByTestId('theme-toggle').click();
await page.waitForTimeout(400);
await shot('desktop-light');
await page.getByTestId('dock-files').click();
await page.waitForTimeout(450);
await shot('files-light');
await page.getByTestId('window-close-files').click({ force: true });
await page.getByTestId('dock-settings').click();
await page.waitForTimeout(450);
await shot('settings-light');
await page.getByTestId('window-close-settings').click({ force: true });
await page.getByTestId('theme-toggle').click();
await page.waitForTimeout(250);

await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(500);
await shot('mobile-desktop');
await page.getByTestId('dock-start').click();
await page.waitForTimeout(350);
await shot('mobile-start');
await page.keyboard.press('Escape');
await page.getByTestId('dock-files').click();
await page.waitForTimeout(500);
await shot('mobile-files');
await page.getByTestId('window-close-files').click({ force: true });
await page.getByTestId('dock-calculator').click();
await page.waitForTimeout(500);
await shot('mobile-calculator');

console.log('issues', JSON.stringify(issues, null, 2));
await browser.close();
