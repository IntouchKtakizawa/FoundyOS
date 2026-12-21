import type { Locator, Page } from '@playwright/test';
import { boundingBoxOf, expect, gotoDesktop, test } from './helpers';

/**
 * v1.1 responsive coverage. These tests run in the `tablet` (834×1112) and `mobile`
 * (390×844, touch) Playwright projects; each describe pins its own viewport so the
 * assertions do not depend on which project is driving them.
 */

const TABLET = { width: 834, height: 1112 };
const PHONE = { width: 390, height: 844 };
const WORK_TOP = 44;
const DOCK_RESERVE = 92;

const COMPACT_APPS = ['files', 'terminal', 'editor', 'calculator', 'monitor', 'settings', 'snake'];
const EXTRA_APPS = ['notes', 'tasks', 'calendar', 'clock', 'store', 'help', 'photos', 'media', 'code', 'paint'];

type Viewport = { width: number; height: number };

async function horizontalMetrics(page: Page): Promise<{ scrollWidth: number; innerWidth: number }> {
  return page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
}

/** Bounding box measured once the element's own entrance animations have finished. */
async function settledBox(locator: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
  await locator.evaluate(async (element) => {
    await Promise.all(element.getAnimations().map((animation) => animation.finished.catch(() => undefined)));
  });
  return boundingBoxOf(locator);
}

/** Open Start, search for an app by name and launch it — no reliance on a dock button being visible. */
async function launchFromStart(page: Page, appId: string, name: string): Promise<Locator> {
  await page.getByTestId('start-button').click();
  await expect(page.getByTestId('start-menu')).toBeVisible();
  await page.getByTestId('start-search').fill(name);
  await page.getByTestId(`start-app-${appId}`).click();
  await expect(page.getByTestId('start-menu')).toHaveCount(0);
  const win = page.getByTestId(`window-${appId}`);
  await expect(win).toBeVisible();
  await expect(win).toHaveAttribute('data-active', 'true');
  return win;
}

async function expectInsideWorkArea(page: Page, appId: string, viewport: Viewport): Promise<void> {
  const win = page.getByTestId(`window-${appId}`);
  await expect
    .poll(async () => {
      const box = await win.boundingBox();
      if (!box) return false;
      return (
        box.x >= -0.5 &&
        box.x + box.width <= viewport.width + 0.5 &&
        box.y >= WORK_TOP - 0.5 &&
        box.y + box.height <= viewport.height - DOCK_RESERVE + 0.5
      );
    })
    .toBe(true);
}

async function expectStartMenuInsideViewport(page: Page, viewport: Viewport): Promise<void> {
  const menu = page.getByTestId('start-menu');
  await expect(menu).toBeVisible();
  const box = await settledBox(menu);
  const dock = (await page.getByTestId('dock').boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(-0.5);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 0.5);
  expect(box.y).toBeGreaterThanOrEqual(WORK_TOP - 0.5);
  expect(box.y + box.height).toBeLessThanOrEqual(dock.y + 0.5);
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height + 0.5);
}

test.describe('Tablet layout (v1.1)', () => {
  test.use({ viewport: TABLET, hasTouch: true });

  test('dock keeps only the seven core apps while Start launches v1.1 apps inside the work area', async ({ page }) => {
    await gotoDesktop(page);
    expect((await horizontalMetrics(page)).innerWidth).toBe(TABLET.width);

    for (const appId of COMPACT_APPS) {
      await expect(page.getByTestId(`dock-${appId}`)).toBeVisible();
    }
    for (const appId of EXTRA_APPS) {
      await expect(page.getByTestId(`dock-${appId}`)).toBeHidden();
    }

    // The Start menu opens above the dock and stays inside the viewport.
    await page.getByTestId('start-button').click();
    await expectStartMenuInsideViewport(page, TABLET);
    await page.getByTestId('start-search').fill('Notes');
    await page.getByTestId('start-app-notes').click();
    await expect(page.getByTestId('start-menu')).toHaveCount(0);

    const notes = page.getByTestId('window-notes');
    await expect(notes).toBeVisible();
    await expect(notes).toHaveAttribute('data-active', 'true');
    await expectInsideWorkArea(page, 'notes', TABLET);

    // The app is usable: write a note and confirm it lands in the list.
    await page.getByTestId('notes-new').click();
    await page.getByTestId('notes-title').fill('Tablet note');
    await page.getByTestId('notes-editor').fill('Drafted on a tablet viewport.');
    await page.getByTestId('notes-title').click();
    await expect(page.locator('[data-testid^="notes-item-"]').filter({ hasText: 'Tablet note' })).toHaveCount(1);

    expect((await horizontalMetrics(page)).scrollWidth).toBeLessThanOrEqual(TABLET.width);
  });

  test('workspace switcher is available on tablet and hides windows that live on another workspace', async ({ page }) => {
    await gotoDesktop(page);
    await expect(page.getByTestId('workspace-switcher')).toBeVisible();
    await expect(page.getByTestId('workspace-label')).toHaveText('Workspace 1');

    const files = page.getByTestId('window-files');
    await page.getByTestId('dock-files').click();
    await expect(files).toBeVisible();
    await expectInsideWorkArea(page, 'files', TABLET);

    await page.getByTestId('workspace-button-2').click();
    await expect(page.getByTestId('workspace-label')).toHaveText('Workspace 2');
    await expect(page.getByTestId('workspace-button-2')).toHaveAttribute('aria-pressed', 'true');
    // The Files window belongs to workspace 1, so it is hidden while workspace 2 is active ...
    await expect(page.getByTestId('window-host-files')).toHaveAttribute('data-workspace', 'workspace-1');
    await expect(files).toBeHidden();

    // ... and switching back shows it again.
    await page.getByTestId('workspace-button-1').click();
    await expect(page.getByTestId('workspace-label')).toHaveText('Workspace 1');
    await expect(files).toBeVisible();
    await expect(files).toHaveAttribute('data-active', 'true');
  });
});

test.describe('Phone layout (v1.1)', () => {
  test.use({ viewport: PHONE, hasTouch: true });

  test('phone keeps the compact dock, hides extra apps and the workspace switcher, and runs Foundy Notes from Start', async ({ page }) => {
    await gotoDesktop(page);

    for (const appId of COMPACT_APPS) {
      await expect(page.getByTestId(`dock-${appId}`)).toBeVisible();
    }
    for (const appId of EXTRA_APPS) {
      await expect(page.getByTestId(`dock-${appId}`)).toBeHidden();
    }
    await expect(page.getByTestId('workspace-switcher')).toBeHidden();

    // The dock fits, so the extra apps really are out of reach there and must come from Start.
    const dock = (await page.getByTestId('dock').boundingBox())!;
    expect(dock.x).toBeGreaterThanOrEqual(-0.5);
    expect(dock.x + dock.width).toBeLessThanOrEqual(PHONE.width + 0.5);

    const notes = await launchFromStart(page, 'notes', 'Notes');
    await expectInsideWorkArea(page, 'notes', PHONE);

    await page.getByTestId('notes-new').click();
    await page.getByTestId('notes-title').fill('Phone memo');
    await page.getByTestId('notes-editor').fill('Captured at phone width.');
    await page.getByTestId('notes-title').click();
    await expect(page.locator('[data-testid^="notes-item-"]').filter({ hasText: 'Phone memo' })).toHaveCount(1);

    // Nothing pushes the page wider than the screen while the app is open.
    const metrics = await horizontalMetrics(page);
    expect(metrics.innerWidth).toBe(PHONE.width);
    expect(metrics.scrollWidth).toBeLessThanOrEqual(PHONE.width);
    // The window itself stays inside the viewport too.
    const box = (await notes.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(-0.5);
    expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width + 0.5);
  });

  test('Foundy Tasks is usable from Start at phone width and fits the work area', async ({ page }) => {
    await gotoDesktop(page);

    // The Start menu fits above the dock; Escape closes it again.
    await page.getByTestId('start-button').click();
    await expectStartMenuInsideViewport(page, PHONE);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('start-menu')).toHaveCount(0);

    const tasks = await launchFromStart(page, 'tasks', 'Tasks');
    await expectInsideWorkArea(page, 'tasks', PHONE);

    // Foundy Tasks hydrates its starter tasks just after mount, so wait for them before counting.
    const items = tasks.locator('[data-testid^="tasks-item-"]');
    await expect.poll(async () => items.count()).toBeGreaterThan(0);
    const initialCount = await items.count();
    const input = page.getByTestId('tasks-input');
    await input.fill('Buy oat milk');
    await page.getByTestId('tasks-add').click();
    await input.fill('Water the plants');
    await page.getByTestId('tasks-add').click();
    await expect(items).toHaveCount(initialCount + 2);

    // Complete one and check the filters reflect both states.
    const bought = items.filter({ hasText: 'Buy oat milk' });
    await bought.getByRole('button', { name: 'Complete Buy oat milk' }).click();
    await expect(bought).toHaveClass(/is-done/);

    await page.getByTestId('tasks-filter-completed').click();
    await expect(items.filter({ hasText: 'Buy oat milk' })).toHaveCount(1);
    await expect(items.filter({ hasText: 'Water the plants' })).toHaveCount(0);
    await page.getByTestId('tasks-filter-active').click();
    await expect(items.filter({ hasText: 'Water the plants' })).toHaveCount(1);
    await expect(items.filter({ hasText: 'Buy oat milk' })).toHaveCount(0);

    const metrics = await horizontalMetrics(page);
    expect(metrics.innerWidth).toBe(PHONE.width);
    expect(metrics.scrollWidth).toBeLessThanOrEqual(PHONE.width);
  });
});
