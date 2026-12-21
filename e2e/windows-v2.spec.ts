import {
  expect,
  expectClose,
  gotoDesktop,
  launchFromDock,
  readPersisted,
  stableBox,
  test,
} from './helpers';

test.describe('Window manager v2 and Command Center actions', () => {
  test('snaps, maximizes and cycles windows from the keyboard', async ({ page }) => {
    await gotoDesktop(page);
    const files = await launchFromDock(page, 'files');
    const viewport = await page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight }));
    const half = Math.floor(viewport.width / 2);

    // Ctrl/Cmd + Alt + Left snaps to the left half of the work area.
    await page.keyboard.press('Control+Alt+ArrowLeft');
    await expect(files).toHaveAttribute('data-snapped', 'left');
    let box = await stableBox(files);
    expectClose(box.x, 0);
    expectClose(box.y, 44);
    expectClose(box.width, half);
    expectClose(box.height, viewport.height - 136);

    // Ctrl/Cmd + Alt + Right snaps to the right half.
    await page.keyboard.press('Control+Alt+ArrowRight');
    await expect(files).toHaveAttribute('data-snapped', 'right');
    box = await stableBox(files);
    expectClose(box.x, viewport.width - half);
    expectClose(box.width, half);

    // Ctrl/Cmd + Alt + Up maximizes, and Down restores.
    await page.keyboard.press('Control+Alt+ArrowUp');
    await expect(files).toHaveAttribute('data-maximized', 'true');
    await expect(files).toHaveAttribute('data-snapped', 'none');
    box = await stableBox(files);
    expectClose(box.width, viewport.width);
    expectClose(box.height, viewport.height - 136);
    await page.keyboard.press('Control+Alt+ArrowDown');
    await expect(files).toHaveAttribute('data-maximized', 'false');

    // App switching moves focus to the previously focused visible window.
    const terminal = await launchFromDock(page, 'terminal');
    await expect(terminal).toHaveAttribute('data-active', 'true');
    await page.keyboard.press('Control+Alt+Tab');
    await expect(files).toHaveAttribute('data-active', 'true');
    await page.keyboard.press('Control+Alt+Tab');
    await expect(terminal).toHaveAttribute('data-active', 'true');

    // Down on a normal window minimizes it.
    await page.keyboard.press('Control+Alt+ArrowDown');
    await expect(terminal).toHaveAttribute('data-minimized', 'true');
  });

  test('dragging a titlebar to an edge shows a snap preview and snaps on release', async ({ page }) => {
    await gotoDesktop(page);
    const files = await launchFromDock(page, 'files');
    const titlebar = page.getByTestId('titlebar-files');
    const bar = await stableBox(titlebar);

    await page.mouse.move(bar.x + bar.width / 2, bar.y + bar.height / 2);
    await page.mouse.down();
    await page.mouse.move(4, 220, { steps: 14 });
    await expect(page.getByTestId('snap-preview-left')).toBeVisible();
    await page.mouse.up();

    await expect(files).toHaveAttribute('data-snapped', 'left');
    const box = await stableBox(files);
    expectClose(box.x, 0);
    expectClose(box.width, Math.floor((await page.evaluate(() => window.innerWidth)) / 2));
  });

  test('restores windows after reload when session restore is enabled', async ({ page }) => {
    await gotoDesktop(page);

    // Off by default: a reload starts with an empty desktop.
    await launchFromDock(page, 'files');
    await page.reload();
    await expect(page.getByTestId('os-root')).toBeVisible();
    await expect(page.getByTestId('window-files')).toHaveCount(0);

    // Enable session restore in Settings.
    await launchFromDock(page, 'settings');
    await page.getByTestId('settings-nav-desktop').click();
    const toggle = page.getByTestId('settings-toggle-sessionRestore');
    await expect(toggle).toHaveAttribute('aria-checked', 'false');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', 'true');
    expect((await readPersisted(page)).settings.sessionRestore).toBe(true);

    await launchFromDock(page, 'files');
    await launchFromDock(page, 'terminal');
    await page.getByTestId('window-close-settings').click();
    await expect(page.getByTestId('window-settings')).toHaveCount(0);

    // Snap Files, then reload: both windows come back in their previous state.
    await launchFromDock(page, 'files');
    await page.keyboard.press('Control+Alt+ArrowLeft');
    await expect(page.getByTestId('window-files')).toHaveAttribute('data-snapped', 'left');

    const saved = await readPersisted(page);
    expect(saved.session?.map((entry) => entry.appId).sort()).toEqual(['files', 'terminal']);

    await page.reload();
    await expect(page.getByTestId('os-root')).toBeVisible();
    await expect(page.getByTestId('window-files')).toBeVisible();
    await expect(page.getByTestId('window-terminal')).toBeVisible();
    await expect(page.getByTestId('window-files')).toHaveAttribute('data-snapped', 'left');
    await expect(page.getByTestId('window-settings')).toHaveCount(0);
  });

  test('Command Center finds settings pages, runs actions and reports save errors honestly', async ({ page }) => {
    await gotoDesktop(page);

    // Settings results open the right section.
    await page.getByTestId('start-button').click();
    await page.getByTestId('start-search').fill('backup');
    await expect(page.getByTestId('start-settings-backup')).toBeVisible();
    await page.getByTestId('start-settings-backup').click();
    await expect(page.getByTestId('window-settings')).toBeVisible();
    await expect(page.getByTestId('settings-section-backup')).toBeVisible();

    // Action: toggle theme.
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.getByTestId('start-button').click();
    await page.getByTestId('start-search').fill('toggle light');
    await expect(page.getByTestId('start-action-toggle-theme')).toBeVisible();
    await page.getByTestId('start-action-toggle-theme').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(page.getByTestId('start-menu')).toHaveCount(0);

    // Action: Do Not Disturb shows the top bar indicator.
    await page.getByTestId('start-button').click();
    await page.getByTestId('start-search').fill('dnd');
    await page.getByTestId('start-action-toggle-dnd').click();
    await expect(page.locator('html')).toHaveAttribute('data-dnd', 'true');
    await expect(page.getByTestId('dnd-indicator')).toBeVisible();
    expect((await readPersisted(page)).settings.doNotDisturb).toBe(true);

    // Action: minimize all windows.
    await launchFromDock(page, 'calculator');
    await page.getByTestId('start-button').click();
    await page.getByTestId('start-search').fill('minimize');
    await page.getByTestId('start-action-minimize-all').click();
    await expect(page.getByTestId('window-calculator')).toHaveAttribute('data-minimized', 'true');

    // Action: keyboard shortcuts opens the reference in Settings.
    await page.getByTestId('start-button').click();
    await page.getByTestId('start-search').fill('keyboard shortcuts');
    await page.getByTestId('start-action-keyboard-shortcuts').click();
    await expect(page.getByTestId('settings-section-about')).toBeVisible();
    await expect(page.getByTestId('settings-shortcuts')).toBeVisible();

    // A failed save shows a banner, and the next successful save clears it.
    await page.evaluate(() => {
      const original = Storage.prototype.setItem;
      let failOnce = true;
      Storage.prototype.setItem = function (key: string, value: string) {
        if (key === 'foundyos.state.v1' && failOnce) {
          failOnce = false;
          const error = new Error('Quota exceeded');
          error.name = 'QuotaExceededError';
          throw error;
        }
        return original.call(this, key, value);
      };
    });
    await page.getByTestId('theme-toggle').click();
    const banner = page.getByTestId('persistence-banner');
    await expect(banner).toBeVisible();
    await expect(banner).toContainText('Browser storage is full');
    await page.getByTestId('theme-toggle').click();
    await expect(banner).toHaveCount(0);
  });
});
