import { readFile } from 'node:fs/promises';
import { expect, gotoDesktop, launchFromDock, readPersisted, test } from './helpers';

const PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=',
  'base64',
);

test.describe('Settings v2: appearance, display, notifications and storage', () => {
  test('custom accent, wallpapers, dock size, interface scale and Do Not Disturb change the system', async ({ page }) => {
    await gotoDesktop(page);
    await launchFromDock(page, 'settings');
    await expect(page.getByTestId('settings-section-appearance')).toBeVisible();

    // Preset and custom accent colours.
    await page.getByTestId('settings-accent-teal').click();
    await expect(page.locator('html')).toHaveAttribute('data-accent', 'teal');
    expect((await readPersisted(page)).settings.accent).toBe('teal');

    await page.getByTestId('settings-accent-custom').fill('#00aa88');
    await expect(page.locator('html')).toHaveAttribute('data-custom-accent', 'true');
    await expect(page.getByTestId('settings-accent-custom-value')).toHaveText('#00aa88');
    expect((await readPersisted(page)).settings.customAccent).toBe('#00aa88');

    await page.getByTestId('settings-accent-custom-reset').click();
    await expect(page.locator('html')).toHaveAttribute('data-custom-accent', 'false');
    expect((await readPersisted(page)).settings.customAccent).toBeUndefined();

    // Built-in wallpapers.
    await page.getByTestId('settings-wallpaper-ocean').click();
    await expect(page.locator('html')).toHaveAttribute('data-wallpaper', 'ocean');
    expect((await readPersisted(page)).settings.wallpaper).toBe('ocean');

    // Custom wallpaper upload, validation and removal.
    await page.getByTestId('settings-wallpaper-input').setInputFiles({
      name: 'pixel.png',
      mimeType: 'image/png',
      buffer: PIXEL_PNG,
    });
    await expect(page.locator('html')).toHaveAttribute('data-wallpaper', 'custom');
    await expect(page.getByTestId('settings-wallpaper-custom')).toBeVisible();
    await expect(page.locator('.settings__toast')).toContainText('Custom wallpaper applied');
    const withWallpaper = await readPersisted(page);
    expect(String(withWallpaper.settings.customWallpaper)).toMatch(/^data:image\/png;base64,/);

    await page.getByTestId('settings-wallpaper-input').setInputFiles({
      name: 'notes.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('not an image'),
    });
    await expect(page.locator('.settings__toast')).toContainText('Choose an image file');
    await expect(page.locator('html')).toHaveAttribute('data-wallpaper', 'custom');

    await page.getByTestId('settings-wallpaper-remove').click();
    await expect(page.locator('html')).toHaveAttribute('data-wallpaper', 'aurora');
    await expect(page.getByTestId('settings-wallpaper-custom')).toHaveCount(0);
    const withoutWallpaper = await readPersisted(page);
    expect(withoutWallpaper.settings.customWallpaper).toBeUndefined();
    expect(withoutWallpaper.settings.wallpaper).toBe('aurora');

    // Dock size.
    await page.getByTestId('settings-nav-desktop').click();
    await page.getByTestId('settings-dock-large').click();
    await expect(page.locator('html')).toHaveAttribute('data-dock-size', 'large');
    expect((await readPersisted(page)).settings.dockSize).toBe('large');
    await page.getByTestId('settings-dock-medium').click();
    await expect(page.locator('html')).toHaveAttribute('data-dock-size', 'medium');
    expect((await readPersisted(page)).settings.dockSize).toBeUndefined();

    // Interface scale updates the root font size and can return to the default.
    await page.getByTestId('settings-nav-display').click();
    await page.getByTestId('settings-scale-110').click();
    await expect(page.locator('html')).toHaveAttribute('data-interface-scale', '110');
    expect(await page.locator('html').evaluate((element) => getComputedStyle(element).fontSize)).toBe('17.6px');
    expect((await readPersisted(page)).settings.interfaceScale).toBe(110);
    await page.getByTestId('settings-scale-100').click();
    await expect(page.locator('html')).toHaveAttribute('data-interface-scale', '100');
    expect(await page.locator('html').evaluate((element) => getComputedStyle(element).fontSize)).toBe('16px');
    expect((await readPersisted(page)).settings.interfaceScale).toBeUndefined();

    // Do Not Disturb and clearing notification history.
    await page.getByTestId('settings-nav-notifications').click();
    const dnd = page.getByTestId('settings-toggle-doNotDisturb');
    await dnd.click();
    await expect(page.locator('html')).toHaveAttribute('data-dnd', 'true');
    await expect(page.getByTestId('dnd-indicator')).toBeVisible();
    expect((await readPersisted(page)).settings.doNotDisturb).toBe(true);
    await dnd.click();
    await expect(page.locator('html')).toHaveAttribute('data-dnd', 'false');
    await expect(page.getByTestId('dnd-indicator')).toHaveCount(0);
    expect((await readPersisted(page)).settings.doNotDisturb).toBeUndefined();

    await page.getByTestId('settings-clear-notifications').click();
    expect((await readPersisted(page)).notifications).toEqual([]);

    // Storage breakdown shows real counts from FoundyOS.
    await page.getByTestId('settings-nav-storage').click();
    const breakdown = page.getByTestId('settings-storage-breakdown');
    await expect(breakdown).toBeVisible();
    await expect(breakdown).toContainText(/file/i);
    await expect(breakdown).toContainText(/Trash/i);
  });

  test('exports a backup, previews and imports it, and rejects invalid files', async ({ page }) => {
    await gotoDesktop(page);
    await launchFromDock(page, 'settings');
    await page.getByTestId('settings-nav-backup').click();
    await expect(page.getByTestId('settings-section-backup')).toBeVisible();

    // Export downloads a versioned JSON backup.
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('settings-export-backup').click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^foundyos-backup-\d{8}-\d{4}\.json$/);
    await expect(page.locator('.settings__toast')).toContainText('Backup downloaded');
    const exportPath = await download.path();
    const exportBuffer = await readFile(exportPath!);
    const exported = JSON.parse(exportBuffer.toString('utf8')) as {
      format: string;
      version: number;
      exportedAt: number;
      data: { version: number; fs: { nodes: Record<string, { id: string; trashedAt?: number }> }; tasks?: unknown[]; favorites?: string[] };
    };
    expect(exported.format).toBe('foundyos-backup');
    expect(exported.version).toBe(1);
    expect(exported.data.version).toBe(1);
    expect(exported.data.fs.nodes['file-todo']).toBeDefined();

    // Change data after the export: add a task.
    await launchFromDock(page, 'tasks');
    await page.getByTestId('tasks-input').fill('After export');
    await page.getByTestId('tasks-add').click();
    await expect(page.getByTestId('task-After export')).toBeVisible();
    expect((await readPersisted(page)).tasks).toHaveLength(1);

    // Importing the export shows a preview, which can be cancelled without changing data.
    await launchFromDock(page, 'settings');
    const importFile = { name: download.suggestedFilename(), mimeType: 'application/json', buffer: exportBuffer };
    await page.getByTestId('settings-import-input').setInputFiles(importFile);
    const preview = page.getByTestId('settings-import-preview');
    await expect(preview).toBeVisible();
    await expect(preview).toContainText(download.suggestedFilename());
    await expect(preview).toContainText('Tasks');
    await page.getByTestId('settings-import-cancel').click();
    await expect(preview).toHaveCount(0);
    expect((await readPersisted(page)).tasks).toHaveLength(1);

    // Confirming replaces the data with the backup.
    await page.getByTestId('settings-import-input').setInputFiles(importFile);
    await expect(preview).toBeVisible();
    await page.getByTestId('settings-import-confirm').click();
    await expect(preview).toHaveCount(0);
    await expect(page.locator('.settings__toast')).toContainText('Backup restored');
    expect((await readPersisted(page)).tasks).toBeUndefined();
    await expect(page.getByTestId('task-After export')).toHaveCount(0);
    await expect(page.getByTestId('tasks-empty')).toContainText('No tasks yet');

    // Invalid files are rejected with a readable error and no preview.
    await page.getByTestId('settings-import-input').setInputFiles({
      name: 'not-a-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{"format":"something-else"}'),
    });
    await expect(page.getByTestId('settings-import-error')).toContainText('not a FoundyOS backup');
    await expect(preview).toHaveCount(0);

    // A backup with tasks, a trashed file and a favorite restores them, and Storage can empty the Trash.
    exported.data.tasks = [
      {
        id: 'task-from-backup',
        title: 'From backup',
        done: false,
        priority: 'high',
        category: 'Restore',
        dueDate: null,
        createdAt: 1,
      },
    ];
    exported.data.favorites = ['file-ideas'];
    exported.data.fs.nodes['file-todo'].trashedAt = Date.now();
    await page.getByTestId('settings-import-input').setInputFiles({
      name: 'foundyos-crafted.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(exported)),
    });
    await expect(preview).toContainText('foundyos-crafted.json');
    await page.getByTestId('settings-import-confirm').click();
    await expect(page.getByTestId('task-From backup')).toBeVisible();
    const imported = await readPersisted(page);
    expect(imported.tasks).toHaveLength(1);
    expect(imported.tasks![0].title).toBe('From backup');
    expect(imported.favorites).toEqual(['file-ideas']);
    expect(typeof imported.fs.nodes['file-todo'].trashedAt).toBe('number');

    await page.getByTestId('settings-nav-storage').click();
    await page.getByTestId('settings-empty-trash').click();
    await expect(page.locator('.dialog h3')).toHaveText('Empty the Trash?');
    await page.getByTestId('settings-empty-trash-confirm').click();
    await expect(page.locator('.settings__toast')).toContainText('Trash emptied — 1 item removed');
    const afterEmpty = await readPersisted(page);
    expect(afterEmpty.fs.nodes['file-todo']).toBeUndefined();
    expect(afterEmpty.favorites).toEqual(['file-ideas']);
  });
});
