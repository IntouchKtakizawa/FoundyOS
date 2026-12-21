import {
  STORAGE_KEY,
  boundingBoxOf,
  centerOf,
  drag,
  expect,
  expectClose,
  gotoDesktop,
  launchFromDock,
  stableBox,
  test,
  zIndex,
} from './helpers';

const DOCK_APPS = ['files', 'terminal', 'editor', 'calculator', 'monitor', 'settings', 'snake'];

test.describe('desktop shell', () => {
  test('loads the desktop with top bar, dock, shortcuts and default theme', async ({ page }) => {
    await gotoDesktop(page);

    await expect(page).toHaveTitle('FoundyOS 1.1 — Wavecrest');
    await expect(page.getByTestId('clock')).toBeVisible();
    await expect(page.getByTestId('desktop-icons')).toBeVisible();
    for (const icon of ['files', 'projects', 'welcome', 'todo']) {
      await expect(page.getByTestId(`desktop-icon-${icon}`)).toBeVisible();
    }
    for (const app of DOCK_APPS) {
      await expect(page.getByTestId(`dock-${app}`)).toBeVisible();
    }

    const html = page.locator('html');
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await expect(html).toHaveAttribute('data-wallpaper', 'aurora');
    await expect(html).toHaveAttribute('data-accent', 'violet');
    await expect(page.getByTestId('theme-toggle')).toHaveAttribute('aria-label', 'Switch to light theme');
    await expect(page.getByTestId('notifications-badge')).toHaveText('2');
  });

  test('quick theme toggle switches between dark and light', async ({ page }) => {
    await gotoDesktop(page);
    const toggle = page.getByTestId('theme-toggle');
    const html = page.locator('html');

    await toggle.click();
    await expect(html).toHaveAttribute('data-theme', 'light');
    await expect(toggle).toHaveAttribute('aria-label', 'Switch to dark theme');

    await toggle.click();
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await expect(toggle).toHaveAttribute('aria-label', 'Switch to light theme');
  });

  test('windows open from the dock, focus, drag, resize, minimize, maximize and close', async ({ page }) => {
    await gotoDesktop(page);
    const viewport = page.viewportSize();
    if (!viewport) throw new Error('The test viewport is not configured.');

    const files = await launchFromDock(page, 'files');
    const terminal = await launchFromDock(page, 'terminal');

    // The newest window is active and sits above the previous one.
    await expect(terminal).toHaveAttribute('data-active', 'true');
    await expect(files).toHaveAttribute('data-active', 'false');
    expect(await zIndex(terminal)).toBeGreaterThan(await zIndex(files));

    // Pressing inside a window focuses it and raises it above the rest.
    const filesTitle = page.getByTestId('titlebar-files');
    await filesTitle.click({ position: { x: 400, y: 20 } });
    await expect(files).toHaveAttribute('data-active', 'true');
    await expect(terminal).toHaveAttribute('data-active', 'false');
    expect(await zIndex(files)).toBeGreaterThan(await zIndex(terminal));

    // Drag the window by its title bar.
    const titleBox = await boundingBoxOf(filesTitle);
    const beforeDrag = await boundingBoxOf(files);
    const grabX = titleBox.x + titleBox.width * 0.6;
    const grabY = titleBox.y + titleBox.height / 2;
    await drag(page, { x: grabX, y: grabY }, { x: grabX - 120, y: grabY + 60 });
    const afterDrag = await boundingBoxOf(files);
    expectClose(afterDrag.x, beforeDrag.x - 120);
    expectClose(afterDrag.y, beforeDrag.y + 60);
    expectClose(afterDrag.width, beforeDrag.width);
    expectClose(afterDrag.height, beforeDrag.height);

    // Resize from the south-east corner.
    const seHandle = page.getByTestId('resize-files-se');
    const seBox = await boundingBoxOf(seHandle);
    await drag(
      page,
      { x: seBox.x + seBox.width / 2, y: seBox.y + seBox.height / 2 },
      { x: seBox.x + seBox.width / 2 + 40, y: seBox.y + seBox.height / 2 + 30 },
    );
    const afterResize = await boundingBoxOf(files);
    expectClose(afterResize.x, afterDrag.x);
    expectClose(afterResize.y, afterDrag.y);
    expectClose(afterResize.width, afterDrag.width + 40, 2);
    expectClose(afterResize.height, afterDrag.height + 30, 2);

    // Resize from the north-west corner, which also moves the origin.
    const nwHandle = page.getByTestId('resize-files-nw');
    const nwBox = await boundingBoxOf(nwHandle);
    await drag(
      page,
      { x: nwBox.x + nwBox.width / 2, y: nwBox.y + nwBox.height / 2 },
      { x: nwBox.x + nwBox.width / 2 + 30, y: nwBox.y + nwBox.height / 2 + 20 },
    );
    const afterNorthResize = await boundingBoxOf(files);
    expectClose(afterNorthResize.x, afterResize.x + 30, 2);
    expectClose(afterNorthResize.y, afterResize.y + 20, 2);
    expectClose(afterNorthResize.width, afterResize.width - 30, 2);
    expectClose(afterNorthResize.height, afterResize.height - 20, 2);

    // Minimizing hides the window and hands focus to the window underneath.
    await page.getByTestId('window-minimize-files').click();
    await expect(files).toHaveAttribute('data-minimized', 'true');
    await expect(files).toBeHidden();
    await expect(terminal).toHaveAttribute('data-active', 'true');

    // Clicking the dock icon restores and focuses the window.
    await page.getByTestId('dock-files').click();
    await expect(files).toBeVisible();
    await expect(files).toHaveAttribute('data-active', 'true');
    await expect(files).toHaveAttribute('data-minimized', 'false');

    // Maximizing fills the work area and hides the resize handles.
    await page.getByTestId('window-maximize-files').click();
    await expect(files).toHaveAttribute('data-maximized', 'true');
    await expect(page.getByTestId('resize-files-se')).toHaveCount(0);
    // Restoring from the dock replays the entrance animation, so wait for it to settle.
    const maximized = await stableBox(files);
    expectClose(maximized.x, 0, 0.6);
    expectClose(maximized.y, 44, 0.6);
    expectClose(maximized.width, viewport.width, 1);
    expectClose(maximized.height, viewport.height - 136, 1);

    // Restoring returns the window to the exact rectangle it had before.
    await page.getByTestId('window-maximize-files').click();
    await expect(files).toHaveAttribute('data-maximized', 'false');
    await expect(page.getByTestId('resize-files-se')).toHaveCount(1);
    const restored = await stableBox(files);
    expectClose(restored.x, afterNorthResize.x, 0.6);
    expectClose(restored.y, afterNorthResize.y, 0.6);
    expectClose(restored.width, afterNorthResize.width, 0.6);
    expectClose(restored.height, afterNorthResize.height, 0.6);

    // Double-clicking the title bar toggles maximize too.
    const restoredTitle = await centerOf(page.getByTestId('titlebar-files'));
    await page.mouse.dblclick(restoredTitle.x, restoredTitle.y);
    await expect(files).toHaveAttribute('data-maximized', 'true');
    // The maximized title bar has moved, so aim at its new centre to restore.
    const maximizedTitle = await centerOf(page.getByTestId('titlebar-files'));
    expect(maximizedTitle.y).toBeLessThan(restoredTitle.y);
    await page.mouse.dblclick(maximizedTitle.x, maximizedTitle.y);
    await expect(files).toHaveAttribute('data-maximized', 'false');

    // Bring Terminal to the front from the dock, then close it.
    await page.getByTestId('dock-terminal').click();
    await expect(terminal).toHaveAttribute('data-active', 'true');
    await page.getByTestId('window-close-terminal').click();
    await expect(terminal).toHaveCount(0);
    await expect(files).toHaveAttribute('data-active', 'true');
    await expect(page.getByTestId('dock-terminal')).not.toHaveClass(/is-open/);

    await page.getByTestId('window-close-files').click();
    await expect(files).toHaveCount(0);
    await expect(page.getByTestId('dock-files')).not.toHaveClass(/is-open/);
  });

  test('dragging a window to a screen edge snaps it, and dragging away keeps it inside the work area', async ({ page }) => {
    await gotoDesktop(page);
    const files = await launchFromDock(page, 'files');
    const title = page.getByTestId('titlebar-files');
    const viewport = page.viewportSize();
    if (!viewport) throw new Error('The test viewport is not configured.');
    // Top bar is 44px tall; the work area stops 92px above the bottom (dock reserve).
    const workTop = 44;
    const workBottom = viewport.height - 92;
    const workHeight = workBottom - workTop;

    // Throw the window at the left edge, mid-height → it snaps to the left half.
    let box = await boundingBoxOf(title);
    await drag(
      page,
      { x: box.x + box.width * 0.6, y: box.y + box.height / 2 },
      { x: -200, y: workTop + workHeight / 2 },
    );
    await expect(files).toHaveAttribute('data-snap', 'left');
    const snapped = await boundingBoxOf(files);
    expectClose(snapped.x, 0, 1);
    expectClose(snapped.y, workTop, 1);
    expectClose(snapped.width, viewport.width / 2, 1.5);
    expectClose(snapped.height, workHeight, 1.5);

    // Drag the snapped window away from the edge: it unsnaps and follows the pointer.
    box = await boundingBoxOf(title);
    await drag(page, { x: box.x + 120, y: box.y + box.height / 2 }, { x: 520, y: 260 });
    await expect(files).toHaveAttribute('data-snap', 'none');
    const moved = await boundingBoxOf(files);
    expectClose(moved.x, 400, 1.5);

    // Push the title bar past the bottom-right, but outside the 14px snap edge:
    // the window is clamped inside the work area instead of leaving it or snapping.
    box = await boundingBoxOf(title);
    await drag(
      page,
      { x: box.x + box.width * 0.5, y: box.y + box.height / 2 },
      { x: viewport.width - 30, y: workBottom - 30 },
    );
    await expect(files).toHaveAttribute('data-snap', 'none');
    const clamped = await boundingBoxOf(files);
    expectClose(clamped.x + clamped.width, viewport.width, 1);
    expectClose(clamped.y + clamped.height, workBottom, 1);
    expect(clamped.x).toBeGreaterThan(0);
  });

  test('window session changes alone never write to localStorage', async ({ page }) => {
    await gotoDesktop(page);
    expect(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY)).toBeNull();

    const files = await launchFromDock(page, 'files');
    const title = page.getByTestId('titlebar-files');
    const titleBox = await boundingBoxOf(title);
    await drag(
      page,
      { x: titleBox.x + titleBox.width * 0.6, y: titleBox.y + titleBox.height / 2 },
      { x: titleBox.x + titleBox.width * 0.6 - 60, y: titleBox.y + titleBox.height / 2 + 40 },
    );
    const seBox = await boundingBoxOf(page.getByTestId('resize-files-se'));
    await drag(
      page,
      { x: seBox.x + seBox.width / 2, y: seBox.y + seBox.height / 2 },
      { x: seBox.x + seBox.width / 2 - 30, y: seBox.y + seBox.height / 2 - 20 },
    );
    await page.getByTestId('window-minimize-files').click();
    await page.getByTestId('dock-files').click();
    await page.getByTestId('window-maximize-files').click();
    await page.getByTestId('window-maximize-files').click();
    await page.getByTestId('window-close-files').click();
    await expect(files).toHaveCount(0);

    expect(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY)).toBeNull();
  });
});

test.describe('desktop shortcuts', () => {
  test('single click selects and double click opens folders, files and editors', async ({ page }) => {
    await gotoDesktop(page);

    // Single click selects a shortcut.
    const filesIcon = page.getByTestId('desktop-icon-files');
    await filesIcon.click();
    await expect(filesIcon).toHaveClass(/is-selected/);

    // Double click opens Files at the home folder.
    await filesIcon.dblclick();
    const files = page.getByTestId('window-files');
    await expect(files).toBeVisible();
    await expect(page.getByTestId('file-item-Projects')).toBeVisible();
    await expect(page.getByTestId('file-item-Documents')).toBeVisible();
    await page.getByTestId('window-close-files').click();
    await expect(files).toHaveCount(0);

    // Projects shortcut opens Files directly inside Projects.
    await page.getByTestId('desktop-icon-projects').dblclick();
    await expect(files).toBeVisible();
    await expect(page.getByTestId('file-item-hello.txt')).toBeVisible();
    await expect(page.locator('.files__status-path')).toHaveText('/home/foundy/Projects');
    await page.getByTestId('window-close-files').click();

    // Welcome.md opens in Text Editor with its saved content.
    await page.getByTestId('desktop-icon-welcome').dblclick();
    const editor = page.getByTestId('window-editor');
    await expect(editor).toBeVisible();
    await expect(page.getByTestId('editor-textarea')).toHaveValue(/# Welcome to FoundyOS/);
    await expect(page.locator('.editor__doc-name')).toHaveText('Welcome.md');

    // To do.txt reuses the open editor window and swaps the document.
    await page.getByTestId('desktop-icon-todo').dblclick();
    await expect(page.getByTestId('editor-textarea')).toHaveValue(/Beat the Snake high score/);
    await expect(page.locator('.editor__doc-name')).toHaveText('To do.txt');
    await expect(page.getByTestId('window-editor')).toHaveCount(1);
  });
});

test.describe('desktop context menu', () => {
  test('opens with right click, closes with Escape and runs its actions', async ({ page }) => {
    await gotoDesktop(page);
    const menu = page.getByTestId('desktop-menu');
    const emptySpot = { x: 760, y: 460 };
    const sideSpot = { x: 1360, y: 360 };

    await page.mouse.click(emptySpot.x, emptySpot.y, { button: 'right' });
    await expect(menu).toBeVisible();
    for (const name of [
      'Open Files',
      'Open Terminal',
      'Open Settings',
      'Switch to light theme',
      'Change wallpaper',
      'Minimize all windows',
    ]) {
      await expect(menu.getByRole('menuitem', { name })).toBeVisible();
    }

    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);

    // Theme switching from the desktop menu.
    await page.mouse.click(emptySpot.x, emptySpot.y, { button: 'right' });
    await menu.getByRole('menuitem', { name: 'Switch to light theme' }).click();
    await expect(menu).toHaveCount(0);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

    await page.mouse.click(emptySpot.x, emptySpot.y, { button: 'right' });
    await expect(menu.getByRole('menuitem', { name: 'Switch to dark theme' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);

    // Open Terminal from the menu, then use an uncovered spot for later right clicks.
    await page.mouse.click(emptySpot.x, emptySpot.y, { button: 'right' });
    await menu.getByRole('menuitem', { name: 'Open Terminal' }).click();
    await expect(menu).toHaveCount(0);
    await expect(page.getByTestId('window-terminal')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

    // "Open Files" opens a second window.
    await page.mouse.click(sideSpot.x, sideSpot.y, { button: 'right' });
    await menu.getByRole('menuitem', { name: 'Open Files' }).click();
    await expect(page.getByTestId('window-files')).toBeVisible();

    // "Change wallpaper" opens Settings and "Open Settings" just focuses it.
    await page.mouse.click(sideSpot.x, sideSpot.y, { button: 'right' });
    await menu.getByRole('menuitem', { name: 'Change wallpaper' }).click();
    await expect(page.getByTestId('window-settings')).toBeVisible();
    await expect(page.getByTestId('settings-section-appearance')).toBeVisible();

    await page.getByTestId('dock-calculator').click();
    await expect(page.getByTestId('window-calculator')).toBeVisible();
    await expect(page.getByTestId('window-calculator')).toHaveAttribute('data-active', 'true');

    // Escape and clicking the backdrop close the menu without running an action.
    await page.mouse.click(sideSpot.x, sideSpot.y, { button: 'right' });
    await expect(menu).toBeVisible();
    await page.getByTestId('shell-backdrop').click({ position: { x: 20, y: 400 } });
    await expect(menu).toHaveCount(0);
    await expect(page.getByTestId('window-calculator')).toHaveAttribute('data-active', 'true');

    // "Minimize all windows" hides every open window.
    await page.mouse.click(sideSpot.x, sideSpot.y, { button: 'right' });
    await menu.getByRole('menuitem', { name: 'Minimize all windows' }).click();
    await expect(menu).toHaveCount(0);
    for (const app of ['terminal', 'files', 'settings', 'calculator']) {
      const win = page.getByTestId(`window-${app}`);
      await expect(win).toHaveAttribute('data-minimized', 'true');
      await expect(win).toBeHidden();
    }
  });
});
