import type { Page } from '@playwright/test';
import { expectClose, expect, gotoDesktop, launchFromDock, stableBox, test } from './helpers';

/**
 * v1.1 shell coverage: boot splash, lock screen, window snap shortcuts, the
 * layout menu, workspaces, the Alt+Tab switcher, dock and desktop context
 * menus, session restore and the `?app=` manifest shortcut.
 *
 * Runs at the default 1440×900 desktop viewport (work area 1440×764, starting
 * 44px below the top bar).
 */

const WORK_TOP = 44;
const WORK_WIDTH = 1440;
const WORK_HEIGHT = 764;
/** An empty piece of desktop that no default-sized window or the icon column covers. */
const EMPTY_SPOT = { x: 760, y: 460 };
/** A spot to the right of an 890px-wide Settings window. */
const SIDE_SPOT = { x: 1360, y: 360 };

async function readKey(page: Page, key: string): Promise<string | null> {
  return page.evaluate((storageKey) => localStorage.getItem(storageKey), key);
}

/** The visible dock apps in DOM order, without the `dock-` testid prefix. */
async function dockOrder(page: Page): Promise<string[]> {
  const ids = await page
    .locator('[data-testid="dock-apps"] > button')
    .evaluateAll((buttons) => buttons.map((button) => button.getAttribute('data-testid') ?? ''));
  return ids.map((id) => id.replace(/^dock-/, ''));
}

test.describe('Boot and lock (v1.1)', () => {
  test('shows the boot splash once, then Ctrl+Shift+L locks the desktop behind an unlock button', async ({ page }) => {
    await page.goto('/');
    // The splash is purely visual and removes itself shortly after the shell mounts.
    await expect(page.getByTestId('boot-screen')).toBeVisible();
    await expect(page.getByTestId('boot-screen')).toHaveCount(0, { timeout: 5_000 });
    await expect(page.getByTestId('dock')).toBeVisible();

    // Lock with the global shortcut: the lock screen covers the desktop and focuses Unlock.
    await page.keyboard.press('Control+Shift+L');
    const lock = page.getByTestId('lock-screen');
    await expect(lock).toBeVisible();
    await expect(page.getByTestId('lock-clock')).not.toBeEmpty();
    await expect(page.getByTestId('lock-unlock')).toBeFocused();

    // Search stays closed while locked so it does not pop open after unlocking.
    await page.keyboard.press('Control+K');
    await expect(page.getByTestId('start-menu')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(lock).toBeVisible();
    await page.keyboard.press('Control+K');
    await expect(page.getByTestId('start-menu')).toHaveCount(0);

    // Enter activates the focused Unlock button.
    await page.keyboard.press('Enter');
    await expect(lock).toHaveCount(0);
    await expect(page.getByTestId('start-menu')).toHaveCount(0);

    // Once unlocked, the search shortcut works again.
    await page.keyboard.press('Control+K');
    await expect(page.getByTestId('start-menu')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('start-menu')).toHaveCount(0);
  });

  test('the lockOnStart preference shows the lock screen as soon as FoundyOS starts', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('foundyos.prefs.v2', JSON.stringify({ lockOnStart: true }));
    });
    await page.goto('/');
    await expect(page.getByTestId('lock-screen')).toBeVisible();
    await expect(page.getByTestId('boot-screen')).toHaveCount(0, { timeout: 5_000 });

    // The Start menu and desktop menus only exist when the desktop is unlocked.
    await page.keyboard.press('Control+K');
    await expect(page.getByTestId('start-menu')).toHaveCount(0);
    await page.getByTestId('start-button').click({ force: true });
    await expect(page.getByTestId('start-menu')).toHaveCount(0);

    await page.getByTestId('lock-unlock').click();
    await expect(page.getByTestId('lock-screen')).toHaveCount(0);
    await page.getByTestId('start-button').click();
    await expect(page.getByTestId('start-menu')).toBeVisible();
  });
});

test.describe('Window snapping and layouts (v1.1)', () => {
  test('Ctrl+Alt+arrow shortcuts snap the active window and the layout menu restores its previous size', async ({ page }) => {
    await gotoDesktop(page);
    const win = await launchFromDock(page, 'files');
    await expect(win).toHaveAttribute('data-snap', 'none');
    const initial = await stableBox(win);
    expect(initial.width).toBe(980);
    expect(initial.height).toBe(620);

    // Ctrl+Alt+Left → left half of the work area.
    await page.keyboard.press('Control+Alt+ArrowLeft');
    await expect(win).toHaveAttribute('data-snap', 'left');
    let box = await stableBox(win);
    expectClose(box.x, 0);
    expectClose(box.y, WORK_TOP);
    expectClose(box.width, WORK_WIDTH / 2);
    expectClose(box.height, WORK_HEIGHT);
    await expect(win).toHaveAttribute('data-maximized', 'false');

    // Ctrl+Alt+Right → right half.
    await page.keyboard.press('Control+Alt+ArrowRight');
    await expect(win).toHaveAttribute('data-snap', 'right');
    box = await stableBox(win);
    expectClose(box.x, WORK_WIDTH / 2);
    expectClose(box.y, WORK_TOP);
    expectClose(box.width, WORK_WIDTH / 2);
    expectClose(box.height, WORK_HEIGHT);

    // Ctrl+Alt+Up → the whole work area (the window reports itself as maximized).
    await page.keyboard.press('Control+Alt+ArrowUp');
    await expect(win).toHaveAttribute('data-snap', 'top');
    await expect(win).toHaveAttribute('data-maximized', 'true');
    box = await stableBox(win);
    expectClose(box.x, 0);
    expectClose(box.y, WORK_TOP);
    expectClose(box.width, WORK_WIDTH);
    expectClose(box.height, WORK_HEIGHT);

    // Ctrl+Alt+Down → bottom half.
    await page.keyboard.press('Control+Alt+ArrowDown');
    await expect(win).toHaveAttribute('data-snap', 'bottom');
    await expect(win).toHaveAttribute('data-maximized', 'false');
    box = await stableBox(win);
    expectClose(box.x, 0);
    expectClose(box.y, WORK_TOP + WORK_HEIGHT / 2);
    expectClose(box.width, WORK_WIDTH);
    expectClose(box.height, WORK_HEIGHT / 2);

    // The layout menu offers quarter snaps and a "Restore previous size" action once snapped.
    await page.getByTestId('window-layout-files').click();
    await expect(page.getByTestId('window-unsnap')).toBeVisible();
    await page.getByTestId('window-snap-top-left').click();
    await expect(win).toHaveAttribute('data-snap', 'top-left');
    box = await stableBox(win);
    expectClose(box.x, 0);
    expectClose(box.y, WORK_TOP);
    expectClose(box.width, WORK_WIDTH / 2);
    expectClose(box.height, WORK_HEIGHT / 2);

    await page.getByTestId('window-layout-files').click();
    await page.getByTestId('window-unsnap').click();
    await expect(win).toHaveAttribute('data-snap', 'none');
    await expect(win).toHaveAttribute('data-maximized', 'false');
    const restored = await stableBox(win);
    expectClose(restored.x, initial.x);
    expectClose(restored.y, initial.y);
    expectClose(restored.width, initial.width);
    expectClose(restored.height, initial.height);
  });
});

test.describe('Workspaces (v1.1)', () => {
  test('Ctrl+Alt+number switches workspaces and the layout menu moves a window to another workspace', async ({ page }) => {
    await gotoDesktop(page);
    const files = await launchFromDock(page, 'files');
    await expect(page.getByTestId('workspace-label')).toHaveText('Workspace 1');

    // Ctrl+Alt+2 switches to the empty workspace 2: the Files window stays on workspace 1.
    await page.keyboard.press('Control+Alt+2');
    await expect(page.getByTestId('workspace-label')).toHaveText('Workspace 2');
    await expect(page.getByTestId('workspace-button-2')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('workspace-button-1')).toHaveAttribute('aria-pressed', 'false');
    await expect(files).toBeHidden();

    await page.keyboard.press('Control+Alt+1');
    await expect(page.getByTestId('workspace-label')).toHaveText('Workspace 1');
    await expect(page.getByTestId('workspace-button-1')).toHaveAttribute('aria-pressed', 'true');
    await expect(files).toBeVisible();
    await expect(files).toHaveAttribute('data-workspace', 'workspace-1');
    await expect(files).toHaveAttribute('data-active', 'true');

    // Move Files to workspace 2 from its layout menu; the desktop follows it there.
    await page.getByTestId('window-layout-files').click();
    const menu = page.getByRole('menu', { name: 'Arrange Files' });
    await expect(menu.getByRole('menuitemradio', { name: /On Workspace 1/ })).toHaveAttribute('aria-checked', 'true');
    await page.getByTestId('window-move-workspace-2').click();

    await expect(page.getByTestId('workspace-label')).toHaveText('Workspace 2');
    await expect(page.getByTestId('workspace-button-2')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('window-host-files')).toHaveAttribute('data-workspace', 'workspace-2');
    await expect(page.getByTestId('window-host-files')).not.toHaveClass(/is-elsewhere/);
    await expect(files).toBeVisible();
    await expect(files).toHaveAttribute('data-workspace', 'workspace-2');
    await expect(files).toHaveAttribute('data-active', 'true');

    // Workspace 1 is empty again and workspace 2 keeps the window when switching back.
    await page.keyboard.press('Control+Alt+1');
    await expect(page.getByTestId('workspace-label')).toHaveText('Workspace 1');
    await expect(files).toBeHidden();
    await page.keyboard.press('Control+Alt+2');
    await expect(files).toBeVisible();
    await expect(files).toHaveAttribute('data-active', 'true');
  });
});

test.describe('Alt+Tab switcher (v1.1)', () => {
  test('holding Alt and tapping Tab cycles open windows and releasing Alt focuses the selection', async ({ page }) => {
    await gotoDesktop(page);
    await launchFromDock(page, 'files');
    await launchFromDock(page, 'terminal');
    const filesWindow = page.getByTestId('window-files');
    const terminalWindow = page.getByTestId('window-terminal');
    const switcher = page.getByTestId('app-switcher');

    // The active window (Terminal) is offered first; the next Tab moves to Files.
    await page.keyboard.down('Alt');
    await page.keyboard.press('Tab');
    await expect(switcher).toBeVisible();
    await expect(page.getByTestId('switcher-terminal')).toHaveClass(/is-selected/);
    await expect(page.getByTestId('switcher-files')).not.toHaveClass(/is-selected/);

    await page.keyboard.press('Tab');
    await expect(page.getByTestId('switcher-files')).toHaveClass(/is-selected/);
    await expect(page.getByTestId('switcher-terminal')).not.toHaveClass(/is-selected/);

    // Releasing Alt commits the switch.
    await page.keyboard.up('Alt');
    await expect(switcher).toHaveCount(0);
    await expect(filesWindow).toHaveAttribute('data-active', 'true');
    await expect(terminalWindow).toHaveAttribute('data-active', 'false');

    // The order reflects the new z-order: Files is now the first candidate.
    await page.keyboard.down('Alt');
    await page.keyboard.press('Tab');
    await expect(switcher).toBeVisible();
    await expect(page.getByTestId('switcher-files')).toHaveClass(/is-selected/);
    await page.keyboard.press('Tab');
    await expect(page.getByTestId('switcher-terminal')).toHaveClass(/is-selected/);
    await page.keyboard.up('Alt');
    await expect(switcher).toHaveCount(0);
    await expect(terminalWindow).toHaveAttribute('data-active', 'true');
    await expect(filesWindow).toHaveAttribute('data-active', 'false');
  });
});

test.describe('Dock customization (v1.1)', () => {
  test('the dock context menu reorders and removes apps, core apps cannot be removed, and Settings restores them', async ({ page }) => {
    await gotoDesktop(page);
    const menu = page.getByTestId('dock-menu');
    const before = await dockOrder(page);
    expect(before.slice(0, 7)).toEqual(['files', 'terminal', 'editor', 'calculator', 'monitor', 'settings', 'snake']);
    expect(before).toContain('notes');
    const notesIndex = before.indexOf('notes');

    // Right-clicking a dock icon opens its options.
    await page.getByTestId('dock-notes').click({ button: 'right' });
    await expect(menu).toBeVisible();
    for (const name of ['Move left in dock', 'Move right in dock', 'Remove from dock']) {
      await expect(menu.getByRole('menuitem', { name })).toBeVisible();
    }
    await expect(menu.getByRole('menuitem', { name: /Dock settings/ })).toBeVisible();

    // "Move left in dock" swaps the app with its left neighbour.
    await menu.getByRole('menuitem', { name: 'Move left in dock' }).click();
    await expect(menu).toHaveCount(0);
    const reordered = await dockOrder(page);
    expect(reordered.indexOf('notes')).toBe(notesIndex - 1);
    expect(reordered[notesIndex]).toBe(before[notesIndex - 1]);

    // Core apps do not offer "Remove from dock".
    await page.getByTestId('dock-files').click({ button: 'right' });
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('menuitem', { name: 'Move left in dock' })).toBeDisabled();
    await expect(menu.getByRole('menuitem', { name: 'Remove from dock' })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);

    // Removing a non-core app hides it from the dock and records the preference.
    await page.getByTestId('dock-notes').click({ button: 'right' });
    await menu.getByRole('menuitem', { name: 'Remove from dock' }).click();
    await expect(page.getByTestId('dock-notes')).toHaveCount(0);
    await expect
      .poll(async () => {
        const raw = await readKey(page, 'foundyos.prefs.v2');
        return raw ? (JSON.parse(raw) as { dockHidden?: string[] }).dockHidden ?? [] : [];
      })
      .toContain('notes');

    // The move is persistent in the stored order, too.
    // Core apps stay in the stored list; hiding is tracked separately (and Files was never hidden).
    const stored = JSON.parse((await readKey(page, 'foundyos.prefs.v2'))!) as { dockApps: string[]; dockHidden: string[] };
    expect(stored.dockApps.indexOf('notes')).toBe(notesIndex - 1);
    expect(stored.dockHidden).toContain('notes');
    expect(stored.dockHidden).not.toContain('files');

    // Settings → Personalization lists dock apps: core ones are locked on, the removed app can come back.
    await page.getByTestId('dock-settings').click();
    await expect(page.getByTestId('window-settings')).toBeVisible();
    await page.getByTestId('settings-nav-personalization').click();
    await expect(page.getByTestId('settings-section-personalization')).toBeVisible();

    const notesToggle = page.getByTestId('settings-dockapp-notes');
    await expect(notesToggle).toBeEnabled();
    await expect(notesToggle).not.toBeChecked();
    await expect(page.getByTestId('settings-dockapp-files')).toBeDisabled();
    await expect(page.getByTestId('settings-dockapp-files')).toBeChecked();
    await expect(page.getByTestId('settings-dockapp-terminal')).toBeDisabled();

    await notesToggle.click();
    await expect(notesToggle).toBeChecked();
    await expect(page.getByTestId('dock-notes')).toBeVisible();
    await expect
      .poll(async () => {
        const raw = await readKey(page, 'foundyos.prefs.v2');
        return raw ? (JSON.parse(raw) as { dockHidden?: string[] }).dockHidden ?? [] : [];
      })
      .not.toContain('notes');
  });
});

test.describe('Desktop context menu (v1.1)', () => {
  test('cycles the wallpaper, opens Settings sections and locks the desktop', async ({ page }) => {
    await gotoDesktop(page);
    const menu = page.getByTestId('desktop-menu');
    const openMenu = async (spot = EMPTY_SPOT) => {
      await page.mouse.click(spot.x, spot.y, { button: 'right' });
      await expect(menu).toBeVisible();
      return menu;
    };

    // Fresh installs start on the Aurora wallpaper; "Next built-in wallpaper" moves to Sunset.
    await expect(page.locator('html')).toHaveAttribute('data-wallpaper', 'aurora');
    await openMenu();
    await expect(menu.getByRole('menuitem', { name: 'Next built-in wallpaper' })).toBeVisible();
    await menu.getByTestId('desktop-menu-next-wallpaper').click();
    await expect(menu).toHaveCount(0);
    await expect(page.locator('html')).toHaveAttribute('data-wallpaper', 'sunset');

    // Escape closes the menu without changing anything.
    await openMenu();
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await expect(page.locator('html')).toHaveAttribute('data-wallpaper', 'sunset');

    // "Personalize desktop…" opens Settings directly on Personalization.
    await openMenu();
    await menu.getByRole('menuitem', { name: /Personalize desktop/ }).click();
    await expect(menu).toHaveCount(0);
    const settings = page.getByTestId('window-settings');
    await expect(settings).toBeVisible();
    await expect(settings).toHaveAttribute('data-active', 'true');
    await expect(page.getByTestId('settings-section-personalization')).toBeVisible();

    // "Display & appearance…" is an alias for the Appearance section, even when Settings is on another tab.
    await page.getByTestId('settings-nav-storage').click();
    await expect(page.getByTestId('settings-section-storage')).toBeVisible();
    await expect(page.getByTestId('settings-section-appearance')).toHaveCount(0);
    await openMenu(SIDE_SPOT);
    await menu.getByTestId('desktop-menu-display').click();
    await expect(menu).toHaveCount(0);
    await expect(page.getByTestId('settings-section-appearance')).toBeVisible();
    await expect(settings).toHaveAttribute('data-active', 'true');

    // "Lock desktop" covers the open window; unlocking brings the same window back.
    await openMenu(SIDE_SPOT);
    await menu.getByTestId('desktop-menu-lock').click();
    await expect(page.getByTestId('lock-screen')).toBeVisible();
    await expect(page.getByTestId('lock-unlock')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('lock-screen')).toHaveCount(0);
    await expect(settings).toBeVisible();
    await expect(page.getByTestId('settings-section-appearance')).toBeVisible();

    // Closing the window leaves the desktop free for the remaining menu actions.
    await page.getByTestId('window-close-settings').click();
    await expect(settings).toHaveCount(0);
    await openMenu();
    await menu.getByRole('menuitem', { name: 'Open Files' }).click();
    await expect(page.getByTestId('window-files')).toBeVisible();
    await expect(page.getByTestId('window-files')).toHaveAttribute('data-active', 'true');
    await page.getByTestId('window-close-files').click();
    await expect(page.getByTestId('window-files')).toHaveCount(0);
  });
});

test.describe('Session restore (v1.1)', () => {
  test('windows are forgotten by default and the restore preference reopens them after a reload', async ({ page }) => {
    await gotoDesktop(page);

    // Default: opening windows never writes a session snapshot.
    await launchFromDock(page, 'files');
    await launchFromDock(page, 'terminal');
    expect(await readKey(page, 'foundyos.session.v2')).toBeNull();

    await page.reload();
    await expect(page.getByTestId('os-root')).toBeVisible();
    await expect(page.getByTestId('window-files')).toHaveCount(0);
    await expect(page.getByTestId('window-terminal')).toHaveCount(0);

    // Turn session restore on under Settings → Personalization.
    await launchFromDock(page, 'settings');
    await page.getByTestId('settings-nav-personalization').click();
    const restore = page.getByTestId('settings-pref-restoreSession');
    await expect(restore).toHaveAttribute('aria-checked', 'false');
    await restore.click();
    await expect(restore).toHaveAttribute('aria-checked', 'true');
    await page.getByTestId('window-close-settings').click();
    await expect(page.getByTestId('window-settings')).toHaveCount(0);

    // Open two windows now that snapshots are being recorded.
    await page.getByTestId('dock-files').click();
    const files = page.getByTestId('window-files');
    await expect(files).toBeVisible();
    await page.getByTestId('dock-terminal').click();
    const terminal = page.getByTestId('window-terminal');
    await expect(terminal).toHaveAttribute('data-active', 'true');
    await expect.poll(async () => readKey(page, 'foundyos.session.v2')).not.toBeNull();
    const terminalBefore = await stableBox(terminal);
    const filesBefore = await stableBox(files);

    // Reloading restores both windows in place with the same active window; Settings stays closed.
    await page.reload();
    await expect(page.getByTestId('os-root')).toBeVisible();
    await expect(files).toBeVisible();
    await expect(terminal).toBeVisible();
    await expect(files).toHaveAttribute('data-active', 'false');
    await expect(terminal).toHaveAttribute('data-active', 'true');
    await expect(page.getByTestId('window-settings')).toHaveCount(0);

    const terminalAfter = await stableBox(terminal);
    const filesAfter = await stableBox(files);
    for (const [key, before, after] of [
      ['x', terminalBefore.x, terminalAfter.x],
      ['y', terminalBefore.y, terminalAfter.y],
      ['width', terminalBefore.width, terminalAfter.width],
      ['height', terminalBefore.height, terminalAfter.height],
      ['x', filesBefore.x, filesAfter.x],
      ['y', filesBefore.y, filesAfter.y],
    ] as const) {
      expect(Math.abs(before - after), `restored ${key} (${before} → ${after})`).toBeLessThanOrEqual(2);
    }

    // Switching the preference off writes no more snapshots and clears the stored one.
    await page.getByTestId('dock-settings').click();
    const settings = page.getByTestId('window-settings');
    await expect(settings).toBeVisible();
    await page.getByTestId('settings-nav-personalization').click();
    const restoreAgain = page.getByTestId('settings-pref-restoreSession');
    await expect(restoreAgain).toHaveAttribute('aria-checked', 'true');
    await restoreAgain.click();
    await expect(restoreAgain).toHaveAttribute('aria-checked', 'false');
    await expect.poll(async () => readKey(page, 'foundyos.session.v2')).toBeNull();

    // A final reload confirms nothing is restored now.
    await page.reload();
    await expect(page.getByTestId('os-root')).toBeVisible();
    await expect(page.getByTestId('window-files')).toHaveCount(0);
    await expect(page.getByTestId('window-terminal')).toHaveCount(0);
    await expect(page.getByTestId('window-settings')).toHaveCount(0);
  });
});

test.describe('App shortcuts (v1.1)', () => {
  test('?app=terminal opens Terminal once and removes the parameter from the URL', async ({ page }) => {
    await page.goto('/?app=terminal');
    const terminal = page.getByTestId('window-terminal');
    await expect(terminal).toBeVisible();
    await expect(terminal).toHaveAttribute('data-active', 'true');
    await expect(terminal).toHaveAttribute('data-app', 'terminal');
    await expect.poll(() => new URL(page.url()).search).toBe('');
    expect(new URL(page.url()).searchParams.get('app')).toBeNull();

    // A later reload does not force the app open again.
    await page.reload();
    await expect(page.getByTestId('os-root')).toBeVisible();
    await expect(page.getByTestId('window-terminal')).toHaveCount(0);
    await expect(page.locator('.window')).toHaveCount(0);
  });

  test('extra query parameters survive while an unknown ?app= value is ignored', async ({ page }) => {
    await page.goto('/?app=files&source=manifest');
    await expect(page.getByTestId('window-files')).toBeVisible();
    await expect(page.getByTestId('window-files')).toHaveAttribute('data-active', 'true');
    await expect.poll(() => new URL(page.url()).search).toBe('?source=manifest');

    await page.goto('/?app=not-an-app');
    await expect(page.getByTestId('os-root')).toBeVisible();
    await expect(page.locator('.window')).toHaveCount(0);
    expect(new URL(page.url()).searchParams.get('app')).toBe('not-an-app');
  });
});
