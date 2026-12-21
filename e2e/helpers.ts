import { test as base, expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

export const STORAGE_KEY = 'foundyos.state.v1';

export interface PersistedNode {
  id: string;
  name: string;
  type: 'file' | 'folder';
  parentId: string | null;
  content: string;
  createdAt: number;
  updatedAt: number;
}

export interface PersistedSnapshot {
  version: number;
  settings: Record<string, unknown>;
  fs: { rootId: string; nodes: Record<string, PersistedNode> };
  notifications: Array<{
    id: string;
    title: string;
    body: string;
    appId?: string;
    createdAt: number;
    read: boolean;
  }>;
  snakeScores: Array<{ id: string; score: number; date: number }>;
}

/**
 * Every test runs with this auto fixture: console errors and uncaught page errors
 * fail the test after its body finishes.
 */
export const test = base.extend<{ consoleProblems: string[] }>({
  consoleProblems: [
    async ({ page }, use) => {
      const problems: string[] = [];
      page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
      page.on('console', (message) => {
        if (message.type() === 'error') problems.push(`console.error: ${message.text()}`);
      });
      await use(problems);
      expect(problems, 'the browser console should stay free of errors').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

/** Load the desktop and wait for the shell to mount. */
export async function gotoDesktop(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.getByTestId('os-root')).toBeVisible();
  await expect(page.getByTestId('topbar')).toBeVisible();
  await expect(page.getByTestId('dock')).toBeVisible();
}

/** Click a dock icon and return the window locator once it is visible and active. */
export async function launchFromDock(page: Page, appId: string): Promise<Locator> {
  await page.getByTestId(`dock-${appId}`).click();
  const win = page.getByTestId(`window-${appId}`);
  await expect(win).toBeVisible();
  await expect(win).toHaveAttribute('data-active', 'true');
  return win;
}

type Box = { x: number; y: number; width: number; height: number };

export async function zIndex(locator: Locator): Promise<number> {
  return Number(await locator.evaluate((element) => (element as HTMLElement).style.zIndex));
}

export async function boundingBoxOf(locator: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
  const box = await locator.boundingBox();
  if (!box) throw new Error('Expected the element to have a bounding box.');
  return box;
}

/**
 * Read a locator's bounding box once its entrance animation has finished.
 * Restoring a minimised window replays the CSS "window-in" animation, so a single
 * early measurement could catch the window mid-scale.
 */
export async function stableBox(locator: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
  // Wait for the element's own CSS animations (e.g. the "window-in" scale-in) to finish first.
  // Two samples taken during the first frames of an animation can match while the window is
  // still scaled down by its transform, which would record a shifted x/y (caught by the
  // session-restore geometry check: 780 px × 0.035 / 2 = 13.65 px).
  await locator
    .evaluate(async (element) => {
      const animations = typeof element.getAnimations === 'function' ? element.getAnimations() : [];
      await Promise.all(animations.map((animation) => animation.finished.catch(() => undefined)));
    })
    .catch(() => undefined);
  const same = (a: Box | null, b: Box) =>
    a !== null &&
    Math.abs(a.x - b.x) < 0.05 &&
    Math.abs(a.y - b.y) < 0.05 &&
    Math.abs(a.width - b.width) < 0.05 &&
    Math.abs(a.height - b.height) < 0.05;
  let previous: Box | null = null;
  let stableReads = 0;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const box = await boundingBoxOf(locator);
    if (same(previous, box)) {
      stableReads += 1;
      if (stableReads >= 2) return box;
    } else {
      stableReads = 0;
    }
    previous = box;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return previous ?? boundingBoxOf(locator);
}

export async function centerOf(locator: Locator): Promise<{ x: number; y: number }> {
  const box = await boundingBoxOf(locator);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Drag with the mouse from one viewport point to another (real pointer events). */
export async function drag(
  page: Page,
  from: { x: number; y: number },
  to: { x: number; y: number },
  steps = 8,
): Promise<void> {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps });
  await page.mouse.up();
}

export function expectClose(actual: number, expected: number, tolerance = 1.5): void {
  expect(
    Math.abs(actual - expected),
    `${actual} should be within ${tolerance}px of ${expected}`,
  ).toBeLessThanOrEqual(tolerance);
}

export async function readPersisted(page: Page): Promise<PersistedSnapshot> {
  const raw = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
  if (!raw) throw new Error('FoundyOS has not written its persisted state yet.');
  return JSON.parse(raw) as PersistedSnapshot;
}

/**
 * Start a test from a chosen persisted state: let the app write its default state,
 * patch the saved snapshot, then reload so the store rehydrates from storage.
 */
export async function seedPersisted(
  page: Page,
  mutate: (state: PersistedSnapshot) => void,
): Promise<void> {
  await gotoDesktop(page);
  const themeToggle = page.getByTestId('theme-toggle');
  await themeToggle.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await themeToggle.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  const state = await readPersisted(page);
  mutate(state);
  await page.evaluate(
    ({ key, value }) => localStorage.setItem(key, value),
    { key: STORAGE_KEY, value: JSON.stringify(state) },
  );
  await page.reload();
  await expect(page.getByTestId('os-root')).toBeVisible();
}

/** Type a command in Terminal and press Enter. */
export async function runCommand(page: Page, command: string): Promise<void> {
  const input = page.getByTestId('terminal-input');
  await input.click();
  await input.fill(command);
  await input.press('Enter');
}

/** Open the Files app from the dock, or focus it if it is already open. */
export async function openFiles(page: Page): Promise<Locator> {
  return launchFromDock(page, 'files');
}

/** Close a window if it exists. */
export async function closeWindow(page: Page, appId: string): Promise<void> {
  const win = page.getByTestId(`window-${appId}`);
  if ((await win.count()) > 0) {
    await page.getByTestId(`window-close-${appId}`).click();
    await expect(win).toHaveCount(0);
  }
}
