import type { Locator, Page } from '@playwright/test';
import { boundingBoxOf, expect, gotoDesktop, launchFromDock, test } from './helpers';

const PHONE = { width: 390, height: 844 };

async function documentWidth(page: Page): Promise<{ scrollWidth: number; innerWidth: number }> {
  return page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
}

/** Bounding box measured once the element's own entrance animations have finished. */
async function settledBox(locator: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
  await locator.evaluate(async (element) => {
    await Promise.all(
      element.getAnimations().map((animation) => animation.finished.catch(() => undefined)),
    );
  });
  return boundingBoxOf(locator);
}

test.describe('Phone layout', () => {
  test.use({ viewport: PHONE });

  test('desktop, dock and start menu fit the phone viewport without horizontal scrolling', async ({ page }) => {
    await gotoDesktop(page);

    // Nothing pushes the page wider than the screen.
    const initial = await documentWidth(page);
    expect(initial.innerWidth).toBe(PHONE.width);
    expect(initial.scrollWidth).toBeLessThanOrEqual(PHONE.width);

    // The dock stays on screen and every app can still be launched from it.
    const dock = await page.getByTestId('dock').boundingBox();
    expect(dock).not.toBeNull();
    expect(dock!.x).toBeGreaterThanOrEqual(0);
    expect(dock!.x + dock!.width).toBeLessThanOrEqual(PHONE.width + 0.5);
    expect(dock!.y + dock!.height).toBeLessThanOrEqual(PHONE.height + 0.5);
    for (const appId of ['files', 'terminal', 'editor', 'calculator', 'monitor', 'settings', 'snake']) {
      await expect(page.getByTestId(`dock-${appId}`)).toBeVisible();
    }

    // The start menu opens fully inside the viewport, above the dock.
    await page.getByTestId('start-button').click();
    const menu = page.getByTestId('start-menu');
    await expect(menu).toBeVisible();
    const menuBox = await settledBox(menu);
    expect(menuBox.x).toBeGreaterThanOrEqual(0);
    expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(PHONE.width + 0.5);
    expect(menuBox.y).toBeGreaterThanOrEqual(44);
    expect(menuBox.y + menuBox.height).toBeLessThanOrEqual(PHONE.height + 0.5);
    expect(menuBox.y + menuBox.height).toBeLessThanOrEqual(dock!.y + 0.5);

    // Search still works at this width: find a file and open it in the Text Editor.
    await page.getByTestId('start-search').fill('hello');
    const result = page.getByTestId('start-file-file-hello');
    await expect(result).toBeVisible();
    await result.click();
    await expect(menu).toHaveCount(0);
    const editor = page.getByTestId('window-editor');
    await expect(editor).toBeVisible();
    await expect(editor).toHaveAttribute('data-active', 'true');
    await expect(page.getByTestId('editor-textarea')).toHaveValue('Hello from FoundyOS!\n');
    const editorBox = (await editor.boundingBox())!;
    expect(editorBox.x).toBeGreaterThanOrEqual(0);
    expect(editorBox.x + editorBox.width).toBeLessThanOrEqual(PHONE.width + 0.5);
    expect(editorBox.y).toBeGreaterThanOrEqual(44);
    expect((await documentWidth(page)).scrollWidth).toBeLessThanOrEqual(PHONE.width);
  });

  test('apps stay usable in phone-width windows: Files, Calculator and Settings', async ({ page }) => {
    await gotoDesktop(page);

    // Files: the window fits, the sidebar collapses and CRUD still works.
    const filesWin = await launchFromDock(page, 'files');
    await expect
      .poll(async () => {
        const box = await filesWin.boundingBox();
        return box ? Math.round(box.y + box.height) : -1;
      })
      .toBeGreaterThan(0);
    const dockBox = (await page.getByTestId('dock').boundingBox())!;
    const filesBox = (await filesWin.boundingBox())!;
    expect(filesBox.x).toBeGreaterThanOrEqual(0);
    expect(filesBox.x + filesBox.width).toBeLessThanOrEqual(PHONE.width + 0.5);
    expect(filesBox.y).toBeGreaterThanOrEqual(44);
    expect(filesBox.y + filesBox.height).toBeLessThanOrEqual(dockBox.y + 0.5);
    await expect(page.locator('.files__sidebar')).toBeHidden();
    await expect(page.getByTestId('file-item-Documents')).toBeVisible();

    await page.getByTestId('files-new-folder').click();
    await page.getByTestId('files-dialog-input').fill('Phone notes');
    await page.getByTestId('files-dialog-submit').click();
    await expect(page.getByTestId('file-item-Phone notes')).toBeVisible();
    await page.getByTestId('files-action-delete').click();
    await page.getByTestId('files-delete-confirm').click();
    await expect(page.getByTestId('file-item-Phone notes')).toHaveCount(0);

    // Calculator: the keypad is reachable and computes.
    const calcWin = await launchFromDock(page, 'calculator');
    const calcBox = (await calcWin.boundingBox())!;
    expect(calcBox.x).toBeGreaterThanOrEqual(0);
    expect(calcBox.x + calcBox.width).toBeLessThanOrEqual(PHONE.width + 0.5);
    for (const key of ['7', 'multiply', '8', 'equals']) {
      await page.getByTestId(`calc-key-${key}`).click();
    }
    await expect(page.getByTestId('calc-display')).toHaveText('56');
    await page.getByTestId('calc-key-clear').click();
    await expect(page.getByTestId('calc-display')).toHaveText('0');

    // Settings: the section nav turns into a horizontally scrolling row inside the window.
    const settingsWin = await launchFromDock(page, 'settings');
    await expect
      .poll(async () => {
        const box = await settingsWin.boundingBox();
        return box ? Math.round(box.y + box.height) : -1;
      })
      .toBeGreaterThan(0);
    const settingsBox = (await settingsWin.boundingBox())!;
    expect(settingsBox.x).toBeGreaterThanOrEqual(0);
    expect(settingsBox.x + settingsBox.width).toBeLessThanOrEqual(PHONE.width + 0.5);

    const nav = page.locator('.settings__nav');
    await expect(page.locator('.settings__nav-list')).toHaveCSS('flex-direction', 'row');
    const navMetrics = await nav.evaluate((element) => ({
      overflowX: getComputedStyle(element).overflowX,
      scrollWidth: element.scrollWidth,
      clientWidth: element.clientWidth,
    }));
    expect(['auto', 'scroll']).toContain(navMetrics.overflowX);
    expect(navMetrics.scrollWidth).toBeGreaterThan(navMetrics.clientWidth);
    await expect(page.locator('.settings__profile')).toBeHidden();
    await expect(page.locator('.settings__nav-foot')).toBeHidden();

    // Every section is still reachable by tapping its tab.
    await page.getByTestId('settings-nav-about').click();
    await expect(page.getByTestId('settings-section-about')).toBeVisible();
    await page.getByTestId('settings-nav-accessibility').click();
    await expect(page.getByTestId('settings-section-accessibility')).toBeVisible();
    await page.getByTestId('settings-nav-appearance').click();
    await expect(page.getByTestId('settings-section-appearance')).toBeVisible();

    // The theme cards stack in one column at this width, and the page itself never widens.
    const themeColumns = await page
      .locator('.settings__theme-grid')
      .evaluate((element) => getComputedStyle(element).gridTemplateColumns.split(' ').length);
    expect(themeColumns).toBe(1);
    expect((await documentWidth(page)).scrollWidth).toBeLessThanOrEqual(PHONE.width);
  });
});
