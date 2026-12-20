import { expect, gotoDesktop, launchFromDock, test } from './helpers';

const HOME_FOLDERS = ['Desktop', 'Documents', 'Downloads', 'Music', 'Pictures', 'Projects'];

test.describe('File Manager', () => {
  test('opens at home and navigates with folders, places, history and breadcrumbs', async ({ page }) => {
    await gotoDesktop(page);
    await launchFromDock(page, 'files');

    const status = page.locator('.files__status-path');
    await expect(page.getByTestId('files-app')).toBeVisible();
    await expect(status).toHaveText('/home/foundy');
    for (const folder of HOME_FOLDERS) {
      await expect(page.getByTestId(`file-item-${folder}`)).toBeVisible();
    }
    // Files stored in sub-folders are not listed at home.
    await expect(page.getByTestId('file-item-Welcome.md')).toHaveCount(0);
    await expect(page.getByTestId('files-place-home')).toHaveClass(/is-active/);

    // Open a folder by double-clicking it.
    await page.getByTestId('file-item-Documents').dblclick();
    await expect(status).toHaveText('/home/foundy/Documents');
    await expect(page.getByTestId('file-item-Ideas.txt')).toBeVisible();
    await expect(page.getByTestId('file-item-Getting Started.txt')).toBeVisible();

    // Back, forward and up.
    await page.getByTestId('files-back').click();
    await expect(status).toHaveText('/home/foundy');
    await page.getByTestId('files-forward').click();
    await expect(status).toHaveText('/home/foundy/Documents');
    await page.getByTestId('files-up').click();
    await expect(status).toHaveText('/home/foundy');

    // Quick places jump straight to a folder.
    await page.getByTestId('files-place-desktop').click();
    await expect(status).toHaveText('/home/foundy/Desktop');
    await expect(page.getByTestId('file-item-Welcome.md')).toBeVisible();
    await expect(page.getByTestId('file-item-To do.txt')).toBeVisible();
    await expect(page.getByTestId('files-place-desktop')).toHaveClass(/is-active/);

    await page.getByTestId('files-place-music').click();
    await expect(status).toHaveText('/home/foundy/Music');
    await expect(page.locator('.files__empty')).toContainText('This folder is empty');

    await page.getByTestId('files-place-pictures').click();
    await expect(page.getByTestId('file-item-Palette.txt')).toBeVisible();

    // The drive crumb goes to the filesystem root, where "home" lives.
    await page.getByRole('button', { name: 'FoundyOS drive' }).click();
    await expect(status).toHaveText('/');
    await expect(page.getByTestId('file-item-home')).toBeVisible();
    await expect(page.getByTestId('files-up')).toBeDisabled();
  });

  test('creates folders with validation, renames and deletes items', async ({ page }) => {
    await gotoDesktop(page);
    await launchFromDock(page, 'files');

    // Create a folder.
    await page.getByTestId('files-new-folder').click();
    await expect(page.getByTestId('files-dialog-input')).toBeVisible();
    await page.getByTestId('files-dialog-input').fill('Notes');
    await page.getByTestId('files-dialog-submit').click();

    const notes = page.getByTestId('file-item-Notes');
    await expect(notes).toBeVisible();
    await expect(notes).toHaveClass(/is-selected/);
    await expect(page.getByTestId('files-selection-bar')).toContainText('Selected: Notes');

    // Validation errors keep the dialog open.
    await page.getByTestId('files-new-folder').click();
    const input = page.getByTestId('files-dialog-input');
    const submit = page.getByTestId('files-dialog-submit');
    const error = page.locator('.dialog__error[role="alert"]');

    await input.fill('Notes');
    await submit.click();
    await expect(error).toHaveText('"Notes" already exists in this folder.');

    await input.fill('Bad/Name');
    await submit.click();
    await expect(error).toHaveText('Names cannot contain slashes.');

    await input.fill('   ');
    await submit.click();
    await expect(error).toHaveText('Name cannot be empty.');

    // Cancel closes the dialog without creating anything.
    await page.locator('.dialog').getByRole('button', { name: 'Cancel' }).click();
    await expect(input).toHaveCount(0);

    // A valid name still works after the errors.
    await page.getByTestId('files-new-folder').click();
    await page.getByTestId('files-dialog-input').fill('Archive');
    await page.getByTestId('files-dialog-submit').click();
    await expect(page.getByTestId('file-item-Archive')).toBeVisible();

    // Rename the selected item.
    await notes.click();
    await expect(page.getByTestId('files-selection-bar')).toContainText('Selected: Notes');
    await page.getByTestId('files-action-rename').click();
    await expect(page.getByTestId('files-dialog-input')).toHaveValue('Notes');
    await page.getByTestId('files-dialog-input').fill('Journal');
    await page.getByTestId('files-dialog-submit').click();
    await expect(page.getByTestId('file-item-Journal')).toBeVisible();
    await expect(page.getByTestId('file-item-Notes')).toHaveCount(0);

    // Renaming onto an existing name is rejected.
    await page.getByTestId('file-item-Journal').click();
    await page.getByTestId('files-action-rename').click();
    await page.getByTestId('files-dialog-input').fill('Archive');
    await page.getByTestId('files-dialog-submit').click();
    await expect(page.locator('.dialog__error[role="alert"]')).toHaveText('"Archive" already exists in this folder.');
    await page.locator('.dialog').getByRole('button', { name: 'Cancel' }).click();

    // Delete asks for confirmation first.
    await page.getByTestId('file-item-Journal').click();
    await page.getByTestId('files-action-delete').click();
    await expect(page.locator('.dialog h3')).toHaveText('Delete “Journal”?');
    await page.locator('.dialog').getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByTestId('file-item-Journal')).toBeVisible();

    await page.getByTestId('files-action-delete').click();
    await page.getByTestId('files-delete-confirm').click();
    await expect(page.getByTestId('file-item-Journal')).toHaveCount(0);
    await expect(page.getByTestId('files-selection-bar')).toHaveCount(0);
    await expect(page.getByTestId('file-item-Archive')).toBeVisible();
  });

  test('new file opens in Text Editor and the item context menu works', async ({ page }) => {
    await gotoDesktop(page);
    await launchFromDock(page, 'files');

    await page.getByTestId('files-new-file').click();
    await page.getByTestId('files-dialog-input').fill('draft.txt');
    await page.getByTestId('files-dialog-submit').click();

    // The new file is created in Files and opened in Text Editor.
    await expect(page.getByTestId('file-item-draft.txt')).toBeVisible();
    const editor = page.getByTestId('window-editor');
    await expect(editor).toBeVisible();
    await expect(page.locator('.editor__doc-name')).toHaveText('draft.txt');
    await expect(page.getByTestId('editor-textarea')).toHaveValue('');

    // Write something and save it, then close the editor to get back to Files.
    await page.getByTestId('editor-textarea').fill('Draft body');
    await page.getByTestId('editor-save').click();
    await expect(page.locator('.editor__dirty-dot')).toHaveCount(0);
    await page.getByTestId('window-close-editor').click();
    await expect(editor).toHaveCount(0);

    // The file is already selected in Files; open it from there.
    await page.getByTestId('files-action-open').click();
    await expect(editor).toBeVisible();
    await expect(page.getByTestId('editor-textarea')).toHaveValue('Draft body');
    await page.getByTestId('window-close-editor').click();

    // Right-clicking an item opens its context menu.
    await page.getByTestId('file-item-draft.txt').click({ button: 'right' });
    const menu = page.locator('.files__context-menu');
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('menuitem', { name: 'Open' })).toBeVisible();
    await expect(menu.getByRole('menuitem', { name: 'Rename' })).toBeVisible();
    await expect(menu.getByRole('menuitem', { name: 'Delete' })).toBeVisible();

    await menu.getByRole('menuitem', { name: 'Rename' }).click();
    await expect(page.getByTestId('files-dialog-input')).toHaveValue('draft.txt');
    await page.locator('.dialog').getByRole('button', { name: 'Cancel' }).click();

    await page.getByTestId('file-item-draft.txt').click({ button: 'right' });
    await page.locator('.files__context-menu').getByRole('menuitem', { name: 'Delete' }).click();
    await page.getByTestId('files-delete-confirm').click();
    await expect(page.getByTestId('file-item-draft.txt')).toHaveCount(0);
  });

  test('search filters the current folder and list view shows rows', async ({ page }) => {
    await gotoDesktop(page);
    await launchFromDock(page, 'files');

    const search = page.getByTestId('files-search');
    await search.fill('doc');
    await expect(page.getByTestId('file-item-Documents')).toBeVisible();
    await expect(page.getByTestId('file-item-Downloads')).toHaveCount(0);
    await expect(page.getByTestId('file-item-Desktop')).toHaveCount(0);
    await expect(page.getByTestId('file-item-Music')).toHaveCount(0);

    // Search is case-insensitive and matches part of a name.
    await search.fill('DOWN');
    await expect(page.getByTestId('file-item-Downloads')).toBeVisible();
    await expect(page.getByTestId('file-item-Documents')).toHaveCount(0);

    await search.fill('zzz-nothing');
    const empty = page.locator('.files__empty');
    await expect(empty).toContainText('No matches for "zzz-nothing"');
    await empty.getByRole('button', { name: 'Clear search' }).click();
    await expect(search).toHaveValue('');
    await expect(page.getByTestId('file-item-Desktop')).toBeVisible();

    // Switch to list view.
    await page.getByRole('button', { name: 'List view' }).click();
    await expect(page.getByTestId('file-row-Documents')).toBeVisible();
    await expect(page.getByTestId('file-row-Projects')).toBeVisible();
    await expect(page.getByTestId('file-item-Documents')).toHaveCount(0);

    // Rows can be selected and opened too.
    await page.getByTestId('file-row-Projects').click();
    await expect(page.getByTestId('files-selection-bar')).toContainText('Selected: Projects');
    await page.getByTestId('files-action-open').click();
    await expect(page.getByTestId('file-row-hello.txt')).toBeVisible();
    await expect(page.locator('.files__status-path')).toHaveText('/home/foundy/Projects');

    // Back to grid view.
    await page.getByRole('button', { name: 'Grid view' }).click();
    await expect(page.getByTestId('file-item-hello.txt')).toBeVisible();
  });

  test('files and folders persist across a reload', async ({ page }) => {
    await gotoDesktop(page);
    await launchFromDock(page, 'files');

    await page.getByTestId('files-new-folder').click();
    await page.getByTestId('files-dialog-input').fill('Saved folder');
    await page.getByTestId('files-dialog-submit').click();
    await expect(page.getByTestId('file-item-Saved folder')).toBeVisible();

    await page.reload();
    await expect(page.getByTestId('os-root')).toBeVisible();
    await launchFromDock(page, 'files');
    await expect(page.getByTestId('file-item-Saved folder')).toBeVisible();

    // Deleting it again is persisted as well.
    await page.getByTestId('file-item-Saved folder').click();
    await page.getByTestId('files-action-delete').click();
    await page.getByTestId('files-delete-confirm').click();
    await expect(page.getByTestId('file-item-Saved folder')).toHaveCount(0);

    await page.reload();
    await expect(page.getByTestId('os-root')).toBeVisible();
    await launchFromDock(page, 'files');
    await expect(page.getByTestId('file-item-Saved folder')).toHaveCount(0);
    await expect(page.getByTestId('file-item-Documents')).toBeVisible();
  });
});
