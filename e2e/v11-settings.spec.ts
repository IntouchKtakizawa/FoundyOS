import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { closeWindow, expect, gotoDesktop, launchFromDock, runCommand, test } from './helpers';

/**
 * v1.1 Settings coverage: every section, custom wallpapers, storage accounting,
 * backup export and import, notification controls, shortcut reference,
 * performance/about data, installing/removing apps and personalization.
 */

/** A 1×1 transparent PNG. */
const PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

const toast = (page: Page) => page.locator('.settings__toast');
const html = (page: Page) => page.locator('html');

async function openSettings(page: Page): Promise<void> {
  await launchFromDock(page, 'settings');
  await expect(page.getByTestId('settings-section-appearance')).toBeVisible();
}

async function openSection(page: Page, section: string): Promise<void> {
  await page.getByTestId(`settings-nav-${section}`).click();
  await expect(page.getByTestId(`settings-section-${section}`)).toBeVisible();
}

/** Create files in /home/foundy through the Terminal, then close it. */
async function seedViaTerminal(page: Page, commands: string[]): Promise<void> {
  await launchFromDock(page, 'terminal');
  for (const command of commands) await runCommand(page, command);
  await closeWindow(page, 'terminal');
}

test.describe('Settings v1.1 – navigation', () => {
  test('every section in the sidebar opens its own panel and marks itself current', async ({ page }) => {
    await gotoDesktop(page);
    await openSettings(page);

    const sections: Array<[string, string]> = [
      ['appearance', 'Appearance'],
      ['personalization', 'Personalization'],
      ['accessibility', 'Accessibility'],
      ['storage', 'Storage'],
      ['applications', 'Applications'],
      ['notifications', 'Notifications'],
      ['shortcuts', 'Keyboard shortcuts'],
      ['privacy', 'Privacy'],
      ['backup', 'Backup and recovery'],
      ['performance', 'Performance'],
      ['about', 'About FoundyOS'],
    ];
    expect(await page.locator('[data-testid^="settings-section-"]').count()).toBe(1);

    for (const [id, heading] of sections) {
      await page.getByTestId(`settings-nav-${id}`).click();
      const panel = page.getByTestId(`settings-section-${id}`);
      await expect(panel).toBeVisible();
      await expect(page.getByTestId(`settings-nav-${id}`)).toHaveAttribute('aria-current', 'page');
      await expect(panel.getByRole('heading', { name: heading, level: 2 })).toBeVisible();
      // Only one panel is mounted at a time.
      expect(await page.locator('[data-testid^="settings-section-"]').count()).toBe(1);
      // The selected nav item is visually active.
      await expect(page.getByTestId(`settings-nav-${id}`)).toHaveClass(/is-active/);
    }
  });
});

test.describe('Settings v1.1 – custom wallpaper', () => {
  test('rejects non-images, applies an uploaded image, survives a reload and can be removed', async ({ page }) => {
    await gotoDesktop(page);
    await openSettings(page);
    const preview = page.getByTestId('settings-custom-wallpaper-preview');
    const upload = page.getByTestId('settings-wallpaper-upload');
    await expect(preview).toContainText('No custom image');
    await expect(page.getByTestId('custom-wallpaper')).toHaveCount(0);

    // A non-image file is refused with an inline error and a toast; nothing is applied.
    await upload.setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('not a picture') });
    await expect(page.getByTestId('settings-wallpaper-error')).toContainText('Choose an image file');
    await expect(toast(page)).toContainText('Choose an image file');
    await expect(preview).toContainText('No custom image');
    await expect(page.getByTestId('settings-wallpaper-remove')).toHaveCount(0);
    await expect(html(page)).toHaveAttribute('data-custom-wallpaper', 'false');

    // A real image is stored in IndexedDB and shown both in Settings and on the desktop.
    await upload.setInputFiles({ name: 'ocean-photo.png', mimeType: 'image/png', buffer: PIXEL_PNG });
    await expect(toast(page)).toHaveText('Custom wallpaper applied');
    await expect(page.getByTestId('settings-wallpaper-error')).toHaveCount(0);
    await expect(page.getByTestId('settings-custom-wallpaper-name')).toHaveText('Current: ocean-photo.png');
    const previewImage = preview.locator('img[alt="Custom wallpaper preview"]');
    await expect(previewImage).toHaveAttribute('src', /^blob:/);
    await expect(page.getByTestId('settings-wallpaper-remove')).toBeVisible();

    const desktopWallpaper = page.getByTestId('custom-wallpaper');
    await expect(desktopWallpaper).toBeVisible();
    await expect(desktopWallpaper.locator('img')).toHaveAttribute('src', /^blob:/);
    await expect(html(page)).toHaveAttribute('data-custom-wallpaper', 'true');

    // Reloading keeps the custom wallpaper: the blob is still in IndexedDB and the preference persisted.
    await page.reload();
    await expect(page.getByTestId('os-root')).toBeVisible();
    await expect(page.getByTestId('custom-wallpaper').locator('img')).toHaveAttribute('src', /^blob:/);
    await openSettings(page);
    await expect(page.getByTestId('settings-custom-wallpaper-name')).toHaveText('Current: ocean-photo.png');
    await expect(page.getByTestId('settings-custom-wallpaper-preview').locator('img')).toHaveAttribute('src', /^blob:/);
    await expect(html(page)).toHaveAttribute('data-custom-wallpaper', 'true');

    // Picking a built-in wallpaper turns the custom one off without deleting the stored image.
    await page.getByTestId('settings-wallpaper-ocean').click();
    await expect(page.getByTestId('settings-wallpaper-ocean')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('custom-wallpaper')).toHaveCount(0);
    await expect(page.getByTestId('settings-custom-wallpaper-preview')).toContainText('No custom image');
    await expect(html(page)).toHaveAttribute('data-custom-wallpaper', 'false');

    // Apply another custom image, then remove it for good.
    await upload.setInputFiles({ name: 'second.png', mimeType: 'image/png', buffer: PIXEL_PNG });
    await expect(toast(page)).toHaveText('Custom wallpaper applied');
    await expect(page.getByTestId('settings-custom-wallpaper-name')).toHaveText('Current: second.png');
    await page.getByTestId('settings-wallpaper-remove').click();
    await expect(toast(page)).toHaveText('Custom wallpaper removed');
    await expect(page.getByTestId('settings-custom-wallpaper-preview')).toContainText('No custom image');
    await expect(page.getByTestId('settings-wallpaper-remove')).toHaveCount(0);
    await expect(page.getByTestId('custom-wallpaper')).toHaveCount(0);
    await expect(html(page)).toHaveAttribute('data-custom-wallpaper', 'false');
  });
});

test.describe('Settings v1.1 – storage', () => {
  test('reports live file, blob and Recycle Bin figures and can empty the bin', async ({ page }) => {
    await gotoDesktop(page);
    // Two text files via the Terminal, one binary upload via Files, then delete one text file.
    await seedViaTerminal(page, ['echo "keep" > notes-a.txt', 'echo "discard" > notes-b.txt']);
    await launchFromDock(page, 'files');
    await page.getByTestId('files-upload-input').setInputFiles([
      { name: 'data.bin', mimeType: 'application/octet-stream', buffer: Buffer.from([1, 2, 3, 4, 5, 6, 7, 8]) },
    ]);
    await expect(page.getByTestId('file-item-data.bin')).toBeVisible();
    await page.getByTestId('file-item-notes-b.txt').click();
    await page.getByTestId('files-action-delete').click();
    await page.getByTestId('files-delete-confirm').click();
    await expect(page.locator('.files__toast')).toContainText('Moved "notes-b.txt" to the Recycle Bin');
    await closeWindow(page, 'files');

    await openSettings(page);
    await openSection(page, 'storage');

    // 6 seeded files + notes-a.txt + data.bin = 8; the deleted notes-b.txt is no longer counted.
    await expect(page.getByTestId('settings-storage-files')).toHaveText('8');
    await expect(page.getByTestId('settings-storage-blobs')).toHaveText('1');
    await expect(page.getByTestId('settings-storage-bytes')).toHaveText(/\d+(\.\d+)?\s?(B|KB|MB)/);
    await expect(page.getByTestId('settings-storage-trash')).toHaveText('1 items');

    // Emptying the bin from Settings asks for confirmation and clears the badge.
    const emptyButton = page.getByTestId('settings-empty-trash');
    await expect(emptyButton).toBeEnabled();
    await emptyButton.click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toContainText('Empty the Recycle Bin?');
    await expect(dialog).toContainText('1 deleted item will be permanently removed');
    await page.getByTestId('settings-empty-trash-confirm').click();
    await expect(toast(page)).toHaveText('Recycle Bin emptied');
    await expect(page.getByTestId('settings-storage-trash')).toHaveText('0 items');
    await expect(emptyButton).toBeDisabled();
    // The surviving text file and the binary upload are untouched.
    await expect(page.getByTestId('settings-storage-files')).toHaveText('8');
    await expect(page.getByTestId('settings-storage-blobs')).toHaveText('1');
  });
});

test.describe('Settings v1.1 – backup and recovery', () => {
  test('rejects invalid backups and restores files, blobs and settings from an exported backup', async ({ page }) => {
    await gotoDesktop(page);
    await seedViaTerminal(page, ['echo "original content" > backup-me.txt']);
    await launchFromDock(page, 'files');
    await page.getByTestId('files-upload-input').setInputFiles([
      { name: 'photo.bin', mimeType: 'application/octet-stream', buffer: Buffer.from([9, 8, 7, 6, 5, 4, 3, 2, 1, 0]) },
    ]);
    await expect(page.getByTestId('file-item-photo.bin')).toBeVisible();
    await closeWindow(page, 'files');

    await openSettings(page);
    await openSection(page, 'backup');
    const importInput = page.getByTestId('settings-backup-import-input');
    const importError = page.getByTestId('settings-backup-error');
    const confirmDialog = page.getByTestId('settings-import-confirm');

    // 1. Not JSON at all.
    await importInput.setInputFiles({ name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from('{not json') });
    await expect(importError).toHaveText('That file could not be read as a JSON backup.');
    await expect(confirmDialog).toHaveCount(0);
    // 2. Valid JSON but not a FoundyOS backup.
    await importInput.setInputFiles({
      name: 'other.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ hello: 'world' })),
    });
    await expect(importError).toHaveText('That file is not a valid FoundyOS backup.');
    await expect(confirmDialog).toHaveCount(0);

    // Export: a single JSON file with the filesystem, preferences and the stored binary.
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('settings-backup-export').click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^foundyos-backup-.*\.json$/);
    const backupBuffer = await readFile(await download.path());
    const backup = JSON.parse(backupBuffer.toString('utf8'));
    expect(backup.format).toBe('foundyos-backup');
    expect(backup.version).toBe(2);
    expect(backup.appVersion).toBe('1.1.0');
    expect(Array.isArray(backup.blobs)).toBe(true);
    expect(backup.blobs).toHaveLength(1);
    expect(backup.blobs[0].type).toBe('application/octet-stream');
    const nodeCount = Object.keys(backup.legacy.fs.nodes).length;
    expect(nodeCount).toBeGreaterThanOrEqual(8);
    expect(Object.values(backup.legacy.fs.nodes as Record<string, { name: string }>).map((node) => node.name)).toContain(
      'backup-me.txt',
    );
    await expect(toast(page)).toContainText(`Backup downloaded — ${nodeCount} filesystem items, 1 stored files`);

    // Change the desktop after the backup was taken: edit the file, delete it and remove the binary.
    await closeWindow(page, 'settings');
    await seedViaTerminal(page, ['echo "changed" > backup-me.txt', 'rm photo.bin', 'echo "after backup" > later.txt']);
    await launchFromDock(page, 'files');
    await expect(page.getByTestId('file-item-later.txt')).toBeVisible();
    await expect(page.getByTestId('file-item-photo.bin')).toHaveCount(0);
    await closeWindow(page, 'files');

    // Import the backup: a confirmation dialog summarises it before anything changes.
    await openSettings(page);
    await openSection(page, 'backup');
    await importInput.setInputFiles({
      name: 'foundyos-backup-test.json',
      mimeType: 'application/json',
      buffer: backupBuffer,
    });
    await expect(confirmDialog).toBeVisible();
    await expect(confirmDialog).toContainText('Restore this backup?');
    await expect(confirmDialog).toContainText(`${nodeCount} filesystem items and 1 stored binary files`);
    // Cancelling leaves the current state alone.
    await confirmDialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(confirmDialog).toHaveCount(0);
    await expect(importError).toHaveCount(0);

    await importInput.setInputFiles({
      name: 'foundyos-backup-test.json',
      mimeType: 'application/json',
      buffer: backupBuffer,
    });
    await expect(confirmDialog).toBeVisible();
    await page.getByTestId('settings-import-confirm-button').click();
    await expect(confirmDialog).toHaveCount(0);
    await expect(toast(page)).toContainText('Backup restored');

    // The state is back to the moment of the backup: original text, binary restored, later changes gone.
    await closeWindow(page, 'settings');
    await launchFromDock(page, 'terminal');
    await runCommand(page, 'cat backup-me.txt');
    await expect(page.locator('.terminal__line--output').last()).toHaveText('original content');
    await runCommand(page, 'ls');
    await expect(page.locator('.terminal__line--output').last()).not.toContainText('later.txt');
    await closeWindow(page, 'terminal');

    await launchFromDock(page, 'files');
    await expect(page.getByTestId('file-item-backup-me.txt')).toBeVisible();
    await expect(page.getByTestId('file-item-photo.bin')).toBeVisible();
    await expect(page.getByTestId('file-item-later.txt')).toHaveCount(0);
    // The binary was restored with its original bytes, so its preview/properties still work.
    await page.getByTestId('file-item-photo.bin').click();
    await page.getByTestId('files-action-properties').click();
    await expect(page.getByTestId('files-properties-dialog')).toContainText('10 bytes');
    await expect(page.getByTestId('files-properties-dialog')).toContainText('Browser blob storage');
  });
});

test.describe('Settings v1.1 – notifications', () => {
  test('marks notifications read, clears them, and reports browser permission honestly', async ({ page }) => {
    await gotoDesktop(page);
    await openSettings(page);
    await openSection(page, 'notifications');

    // Two unread notifications ship with a fresh desktop, so both controls start enabled.
    const markRead = page.getByTestId('settings-notifications-read');
    const clear = page.getByTestId('settings-notifications-clear');
    await expect(markRead).toBeEnabled();
    await expect(clear).toBeEnabled();
    await markRead.click();
    await expect(markRead).toBeDisabled();
    await expect(clear).toBeEnabled();

    await clear.click();
    await expect(clear).toBeDisabled();
    await expect(markRead).toBeDisabled();

    // Browser permission is read from the Notification API, never faked.
    const permission = page.getByTestId('settings-notification-permission');
    await expect(permission).toHaveText(/Current permission: (default|denied|granted|unsupported)\./);
    const ask = page.getByTestId('settings-notification-ask');
    if ((await ask.count()) > 0) {
      await ask.click();
      await expect(permission).toHaveText(/Current permission: (denied|granted)\./);
      await expect(ask).toHaveCount(0);
    }

    // The reminder preference is a real persisted switch.
    const reminders = page.getByTestId('settings-pref-notifyReminders');
    await expect(reminders).toHaveAttribute('aria-checked', 'true');
    await reminders.click();
    await expect(reminders).toHaveAttribute('aria-checked', 'false');

    // Privacy shows the cleared notification history.
    await openSection(page, 'privacy');
    const privacyClear = page.getByTestId('settings-privacy-clear-notifications');
    await expect(privacyClear).toContainText('Delete notification history (0)');
    await expect(privacyClear).toBeDisabled();

    await page.reload();
    await expect(page.getByTestId('os-root')).toBeVisible();
    await openSettings(page);
    await openSection(page, 'notifications');
    await expect(page.getByTestId('settings-pref-notifyReminders')).toHaveAttribute('aria-checked', 'false');
    await expect(page.getByTestId('settings-notifications-clear')).toBeDisabled();
  });
});

test.describe('Settings v1.1 – reference and diagnostics', () => {
  test('lists shortcuts, reports real browser performance values and states the v1.1 version', async ({ page }) => {
    await gotoDesktop(page);
    await openSettings(page);

    // Keyboard shortcuts: three groups generated from the single shortcut registry.
    await openSection(page, 'shortcuts');
    const shortcuts = page.getByTestId('settings-section-shortcuts');
    await expect(shortcuts.locator('.settings__group')).toHaveCount(3);
    for (const group of ['Desktop', 'Windows', 'Apps']) {
      await expect(shortcuts.getByRole('heading', { name: group })).toBeVisible();
    }
    await expect(shortcuts).toContainText('Alt + Tab');
    await expect(shortcuts).toContainText('Ctrl/Cmd + Shift + L');
    await expect(shortcuts).toContainText('Ctrl/Cmd + K');
    await expect(shortcuts).toContainText('Ctrl/Cmd + Alt + ← / →');
    expect(await shortcuts.locator('kbd').count()).toBeGreaterThanOrEqual(12);

    // Performance: live values, or an explicit "Unavailable"/"Not exposed" instead of estimates.
    await openSection(page, 'performance');
    await expect(page.getByTestId('settings-perf-cores')).toHaveText(/^(\d+|Unavailable)$/);
    await expect(page.getByTestId('settings-perf-memory')).toHaveText(/^(\d+ GB|Not exposed by this browser)$/);
    await expect(page.getByTestId('settings-perf-heap')).not.toBeEmpty();
    await expect(page.getByTestId('settings-perf-network')).toContainText(/Online|Offline/);
    await expect(page.getByTestId('settings-perf-network')).toContainText('Browser tab');

    // About: version, codename, schema and the real user agent.
    await openSection(page, 'about');
    const about = page.getByTestId('settings-section-about');
    await expect(about).toContainText('FoundyOS 1.1');
    await expect(about).toContainText('Wavecrest');
    await expect(about).toContainText('Storage schema version 2 · 17 built-in apps');
    await expect(about.locator('.badge', { hasText: /^1\.1\.0$/ })).toBeVisible();
    const ua = page.getByTestId('settings-about-ua');
    await expect(ua).toHaveText(/Mozilla|AppleWebKit/);
    expect((await ua.textContent())?.length ?? 0).toBeGreaterThan(20);
  });
});

test.describe('Settings v1.1 – applications', () => {
  test('removes a non-core app and installs it again without touching its data', async ({ page }) => {
    await gotoDesktop(page);
    await openSettings(page);
    await openSection(page, 'applications');

    // Core apps (flagged `core: true` in the app registry) cannot be removed, so they have no
    // remove button at all. Snake is not one of them: it can be removed and installed again.
    for (const core of ['files', 'terminal', 'editor', 'calculator', 'monitor', 'settings', 'store', 'help']) {
      await expect(page.getByTestId(`settings-app-toggle-${core}`)).toHaveCount(0);
    }
    // Non-core apps show a Remove button; the panel states how many apps are available.
    await expect(page.getByTestId('settings-section-applications')).toContainText('17 of 17 built-in apps are available');
    const toggle = page.getByTestId('settings-app-toggle-notes');
    await expect(toggle).toHaveText('Remove');
    await expect(page.getByTestId('dock-notes')).toBeVisible();

    await toggle.click();
    await expect(toast(page)).toHaveText('Foundy Notes removed — your data is untouched');
    await expect(toggle).toHaveText('Install');
    await expect(page.getByTestId('dock-notes')).toHaveCount(0);
    await expect(page.getByTestId('settings-app-open-notes')).toBeDisabled();
    await expect(page.getByTestId('settings-section-applications')).toContainText('16 of 17 built-in apps are available');

    // The removal persists across a reload: no dock icon and no Start menu entry.
    await page.reload();
    await expect(page.getByTestId('os-root')).toBeVisible();
    await expect(page.getByTestId('dock-notes')).toHaveCount(0);
    await page.getByTestId('start-button').click();
    await expect(page.getByTestId('start-menu')).toBeVisible();
    await expect(page.getByTestId('start-app-files')).toBeVisible();
    await expect(page.getByTestId('start-app-notes')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('start-menu')).toHaveCount(0);

    // Installing brings the app back to the dock and the Start menu.
    await openSettings(page);
    await openSection(page, 'applications');
    await page.getByTestId('settings-app-toggle-notes').click();
    await expect(toast(page)).toHaveText('Foundy Notes installed');
    await expect(page.getByTestId('settings-app-toggle-notes')).toHaveText('Remove');
    await expect(page.getByTestId('dock-notes')).toBeVisible();
    await expect(page.getByTestId('settings-app-open-notes')).toBeEnabled();
    await expect(page.getByTestId('settings-section-applications')).toContainText('17 of 17 built-in apps are available');
  });
});

test.describe('Settings v1.1 – personalization', () => {
  test('reorders desktop shortcuts, toggles dock apps, persists startup prefs and resets to defaults', async ({ page }) => {
    await gotoDesktop(page);
    await openSettings(page);
    await openSection(page, 'personalization');

    // Desktop shortcuts start in the documented order and can be moved with the arrows.
    const rows = page.locator('[data-testid^="settings-desktop-row-"]');
    const rowIds = async () =>
      (await rows.evaluateAll((elements) => elements.map((element) => element.getAttribute('data-testid')))).map((id) =>
        (id ?? '').replace('settings-desktop-row-', ''),
      );
    expect(await rowIds()).toEqual(['files', 'projects', 'welcome', 'todo']);
    // The first row cannot move further up, the last cannot move further down.
    await expect(page.getByTestId('settings-desktop-up-files')).toBeDisabled();
    await expect(page.getByTestId('settings-desktop-down-todo')).toBeDisabled();

    await page.getByTestId('settings-desktop-up-projects').click();
    expect(await rowIds()).toEqual(['projects', 'files', 'welcome', 'todo']);
    await page.getByTestId('settings-desktop-down-welcome').click();
    expect(await rowIds()).toEqual(['projects', 'files', 'todo', 'welcome']);

    // Dock apps: the original seven are locked on, others can be shown or hidden.
    for (const core of ['files', 'terminal', 'editor', 'calculator', 'monitor', 'settings', 'snake']) {
      await expect(page.getByTestId(`settings-dockapp-${core}`)).toBeChecked();
      await expect(page.getByTestId(`settings-dockapp-${core}`)).toBeDisabled();
    }
    // Every installed app sits on the dock by default; unchecking hides it, checking shows it again.
    const notesDock = page.getByTestId('settings-dockapp-notes');
    await expect(notesDock).toBeChecked();
    await expect(page.getByTestId('dock-notes')).toBeVisible();
    await notesDock.uncheck();
    await expect(page.getByTestId('dock-notes')).toHaveCount(0);
    // A hidden app can be brought back with the same checkbox.
    await notesDock.check();
    await expect(page.getByTestId('dock-notes')).toBeVisible();

    // Startup switches reflect their stored values and change immediately.
    const lockOnStart = page.getByTestId('settings-pref-lockOnStart');
    const restoreSession = page.getByTestId('settings-pref-restoreSession');
    const dockMagnify = page.getByTestId('settings-pref-dockMagnify');
    await expect(lockOnStart).toHaveAttribute('aria-checked', 'false');
    await expect(restoreSession).toHaveAttribute('aria-checked', 'false');
    await expect(dockMagnify).toHaveAttribute('aria-checked', 'true');
    await lockOnStart.click();
    await expect(lockOnStart).toHaveAttribute('aria-checked', 'true');
    // Switch it back off before reloading so the lock screen does not get in the way.
    await lockOnStart.click();
    await expect(lockOnStart).toHaveAttribute('aria-checked', 'false');
    await restoreSession.click();
    await expect(restoreSession).toHaveAttribute('aria-checked', 'true');
    await dockMagnify.click();
    await expect(dockMagnify).toHaveAttribute('aria-checked', 'false');

    // Session restore snapshots the open windows whenever the window list or focus changes, so
    // open Files and then bring Settings back to the front before reloading.
    await page.getByTestId('dock-files').click();
    await expect(page.getByTestId('window-files')).toBeVisible();
    await page.getByTestId('dock-settings').click();
    await expect(page.getByTestId('window-settings')).toHaveAttribute('data-active', 'true');

    // With session restore on, a reload brings both windows back with the changed order intact.
    await page.reload();
    await expect(page.getByTestId('window-settings')).toBeVisible();
    await expect(page.getByTestId('window-settings')).toHaveAttribute('data-active', 'true');
    await expect(page.getByTestId('window-files')).toBeVisible();
    await expect(page.getByTestId('window-files')).toHaveAttribute('data-active', 'false');
    expect(await page.locator('.desktop-icon').evaluateAll((els) => els.map((el) => el.getAttribute('data-testid')))).toEqual(
      ['desktop-icon-projects', 'desktop-icon-files', 'desktop-icon-todo', 'desktop-icon-welcome'],
    );
    await openSection(page, 'personalization');
    await expect(page.getByTestId('settings-pref-restoreSession')).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('settings-pref-dockMagnify')).toHaveAttribute('aria-checked', 'false');
    expect(await rowIds()).toEqual(['projects', 'files', 'todo', 'welcome']);

    // Reset puts every personalization setting back to its default.
    await page.getByTestId('settings-reset-personalization').click();
    await expect(toast(page)).toHaveText('Personalization reset to defaults');
    expect(await rowIds()).toEqual(['files', 'projects', 'welcome', 'todo']);
    await expect(page.getByTestId('settings-pref-restoreSession')).toHaveAttribute('aria-checked', 'false');
    await expect(page.getByTestId('settings-pref-dockMagnify')).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('settings-pref-lockOnStart')).toHaveAttribute('aria-checked', 'false');
    await expect(page.getByTestId('settings-dockapp-notes')).toBeChecked();
    await expect(page.getByTestId('dock-notes')).toBeVisible();
  });
});
