import type { Page } from '@playwright/test';
import { expect, gotoDesktop, launchFromDock, readPersisted, test } from './helpers';

/**
 * Window changes alone never touch localStorage, so write the default snapshot once
 * (by toggling the theme there and back) before inspecting stored state.
 */
async function enablePersistence(page: Page): Promise<void> {
  const toggle = page.getByTestId('theme-toggle');
  await toggle.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await toggle.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
}

test.describe('Text Editor', () => {
  test('edits and saves Welcome.md with Ctrl+S, persists the change and records a notification', async ({
    page,
  }) => {
    await gotoDesktop(page);
    await enablePersistence(page);
    await expect(page.getByTestId('notifications-badge')).toHaveText('2');

    await page.getByTestId('desktop-icon-welcome').dblclick();
    const textarea = page.getByTestId('editor-textarea');
    await expect(textarea).toHaveValue(/# Welcome to FoundyOS/);
    await expect(page.locator('.editor__doc-name')).toHaveText('Welcome.md');
    await expect(page.locator('.editor__status')).toContainText('All changes saved');
    await expect(page.locator('.editor__dirty-dot')).toHaveCount(0);

    const edited = '# Welcome to FoundyOS\n\nEdited in the end-to-end test.';
    await textarea.fill(edited);

    // Typing marks the document as dirty.
    await expect(page.locator('.editor__dirty-dot')).toHaveAttribute('aria-label', 'Unsaved changes');
    await expect(page.locator('.editor__status')).toContainText('Unsaved changes');
    expect((await readPersisted(page)).fs.nodes['file-welcome'].content).not.toContain('end-to-end test');

    // Ctrl+S saves the file, clears the dirty state and shows a toast.
    await textarea.press('Control+s');
    await expect(page.locator('.editor__dirty-dot')).toHaveCount(0);
    await expect(page.locator('.editor__status')).toContainText('All changes saved');
    await expect(page.locator('.editor__toast')).toHaveText('Saved Welcome.md');

    // The saved content and a new notification are written to localStorage.
    await expect(page.getByTestId('notifications-badge')).toHaveText('3');
    const persisted = await readPersisted(page);
    expect(persisted.fs.nodes['file-welcome'].content).toBe(edited);
    expect(persisted.notifications[0].title).toBe('File saved');
    expect(persisted.notifications[0].body).toContain('Welcome.md');
    expect(persisted.notifications[0].read).toBe(false);

    // The edit survives a reload.
    await page.reload();
    await expect(page.getByTestId('os-root')).toBeVisible();
    await page.getByTestId('desktop-icon-welcome').dblclick();
    await expect(page.getByTestId('editor-textarea')).toHaveValue(edited);
    await expect(page.locator('.editor__dirty-dot')).toHaveCount(0);
  });

  test('asks before discarding changes and saves new documents with Save as', async ({ page }) => {
    await gotoDesktop(page);
    await launchFromDock(page, 'editor');

    const textarea = page.getByTestId('editor-textarea');
    await expect(page.locator('.editor__doc-name')).toHaveText('Untitled document');
    await expect(page.locator('.editor__status')).toContainText('Draft');

    // A clean document is replaced without asking.
    await page.getByTestId('editor-new').click();
    await expect(page.locator('.editor__doc-name')).toHaveText('Untitled document');

    // A dirty document triggers the discard dialog.
    await textarea.fill('My draft notes');
    await page.getByTestId('editor-new').click();
    await expect(page.locator('.dialog h3')).toHaveText('Discard unsaved changes?');

    await page.locator('.dialog').getByRole('button', { name: 'Keep editing' }).click();
    await expect(page.locator('.dialog')).toHaveCount(0);
    await expect(textarea).toHaveValue('My draft notes');

    await page.getByTestId('editor-new').click();
    await page.getByTestId('editor-discard-confirm').click();
    await expect(page.locator('.dialog')).toHaveCount(0);
    await expect(textarea).toHaveValue('');
    await expect(page.locator('.editor__status')).toContainText('Draft');

    // Saving an untitled document opens the Save as dialog.
    await textarea.fill('Scratch notes');
    await page.getByTestId('editor-save').click();
    const nameInput = page.getByTestId('editor-saveas-name');
    const folderSelect = page.getByTestId('editor-saveas-folder');
    await expect(nameInput).toHaveValue('untitled.txt');
    await expect(folderSelect.locator('option:checked')).toHaveText('/home/foundy/Documents');

    // A duplicate name is rejected and the dialog stays open.
    await nameInput.fill('Ideas.txt');
    await page.getByTestId('editor-saveas-submit').click();
    await expect(page.locator('.dialog__error[role="alert"]')).toHaveText('"Ideas.txt" already exists in this folder.');

    // Choose another folder from the list and a fresh name.
    const projectsValue = await folderSelect
      .locator('option', { hasText: '/home/foundy/Projects' })
      .getAttribute('value');
    if (!projectsValue) throw new Error('Projects folder option was not found.');
    await folderSelect.selectOption(projectsValue);
    await nameInput.fill('scratch.txt');
    await page.getByTestId('editor-saveas-submit').click();

    await expect(page.locator('.dialog')).toHaveCount(0);
    await expect(page.locator('.editor__doc-name')).toHaveText('scratch.txt');
    await expect(page.locator('.editor__status-path')).toHaveText('/home/foundy/Projects/scratch.txt');
    await expect(page.locator('.editor__status')).toContainText('All changes saved');
    await expect(page.locator('.editor__toast')).toHaveText('Saved as "scratch.txt"');
    await expect(page.locator('.editor__dirty-dot')).toHaveCount(0);

    const saved = Object.values((await readPersisted(page)).fs.nodes).find((node) => node.name === 'scratch.txt');
    expect(saved?.content).toBe('Scratch notes');
    expect(saved?.parentId).toBe('projects');

    // Existing files can be opened from the Open menu.
    await page.getByTestId('editor-open').click();
    await expect(page.getByTestId('editor-open-Ideas.txt')).toBeVisible();
    await expect(page.getByTestId('editor-open-Welcome.md')).toBeVisible();
    await page.getByTestId('editor-open-Ideas.txt').click();
    await expect(page.locator('.editor__doc-name')).toHaveText('Ideas.txt');
    await expect(textarea).toHaveValue(/Weekend project ideas/);
    await expect(page.locator('.editor__status-path')).toHaveText('/home/foundy/Documents/Ideas.txt');
  });

  test('opening another file with unsaved changes asks before discarding them', async ({ page }) => {
    await gotoDesktop(page);
    await enablePersistence(page);
    await page.getByTestId('desktop-icon-welcome').dblclick();

    const textarea = page.getByTestId('editor-textarea');
    await textarea.fill('Unsaved edit');
    await page.getByTestId('editor-open').click();
    await page.getByTestId('editor-open-Ideas.txt').click();

    await expect(page.locator('.dialog h3')).toHaveText('Discard unsaved changes?');
    await page.getByTestId('editor-discard-confirm').click();
    await expect(page.locator('.editor__doc-name')).toHaveText('Ideas.txt');
    await expect(textarea).toHaveValue(/Weekend project ideas/);

    // The original file was not modified.
    const persisted = await readPersisted(page);
    expect(persisted.fs.nodes['file-welcome'].content).toContain('# Welcome to FoundyOS');
    expect(persisted.fs.nodes['file-welcome'].content).not.toContain('Unsaved edit');
  });
});
