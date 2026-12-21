import { closeWindow, expect, gotoDesktop, launchFromDock, readPersisted, test } from './helpers';

const PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=',
  'base64',
);

test.describe('Foundy Explorer: Trash, favorites and previews', () => {
  test('moves items to Trash, restores them, deletes forever and empties the Trash', async ({ page }) => {
    await gotoDesktop(page);
    await launchFromDock(page, 'files');

    // Deleting a file moves it to the Trash after confirmation.
    await page.getByTestId('files-place-desktop').click();
    await page.getByTestId('file-item-To do.txt').click();
    await page.getByTestId('files-action-delete').click();
    await expect(page.locator('.dialog h3')).toHaveText('Delete “To do.txt”?');
    await expect(page.locator('.dialog')).toContainText('will move to the Trash');
    await expect(page.getByTestId('files-delete-confirm')).toHaveText('Move to Trash');
    await page.getByTestId('files-delete-confirm').click();

    await expect(page.getByTestId('file-item-To do.txt')).toHaveCount(0);
    await expect(page.getByTestId('files-toast')).toContainText('Moved "To do.txt" to Trash');
    await expect(page.getByTestId('files-trash-count')).toHaveText('1');
    let saved = await readPersisted(page);
    expect(typeof saved.fs.nodes['file-todo'].trashedAt).toBe('number');

    // The item waits in the Trash and can be restored to its original folder.
    await page.getByTestId('files-place-trash').click();
    await expect(page.getByTestId('files-app')).toHaveAttribute('data-mode', 'trash');
    await expect(page.getByTestId('trash-item-To do.txt')).toBeVisible();
    await page.getByTestId('trash-restore-To do.txt').click();
    await expect(page.getByTestId('files-trash-empty')).toContainText('Trash is empty');
    await expect(page.getByTestId('files-trash-count')).toHaveCount(0);
    await expect(page.getByTestId('files-empty-trash')).toBeDisabled();
    saved = await readPersisted(page);
    expect(saved.fs.nodes['file-todo'].trashedAt).toBeUndefined();

    await page.getByTestId('files-place-desktop').click();
    await expect(page.getByTestId('file-item-To do.txt')).toBeVisible();

    // Deleting forever asks for a second confirmation and removes the node.
    await page.getByTestId('file-item-To do.txt').click();
    await page.getByTestId('files-action-delete').click();
    await page.getByTestId('files-delete-confirm').click();
    await page.getByTestId('files-place-trash').click();
    await page.getByTestId('trash-delete-To do.txt').click();
    await expect(page.locator('.dialog h3')).toHaveText('Permanently delete “To do.txt”?');
    await page.getByTestId('files-delete-forever-confirm').click();
    await expect(page.getByTestId('trash-item-To do.txt')).toHaveCount(0);
    saved = await readPersisted(page);
    expect(saved.fs.nodes['file-todo']).toBeUndefined();

    // A trashed folder is listed once, hides its children, and Empty Trash removes its subtree.
    await page.getByTestId('files-place-home').click();
    await page.getByTestId('file-item-Documents').click();
    await page.getByTestId('files-action-delete').click();
    await expect(page.locator('.dialog')).toContainText('everything inside it will move to the Trash');
    await page.getByTestId('files-delete-confirm').click();
    await page.getByTestId('files-place-trash').click();
    await expect(page.getByTestId('trash-item-Documents')).toBeVisible();
    await expect(page.getByTestId('trash-item-Ideas.txt')).toHaveCount(0);
    await page.getByTestId('files-empty-trash').click();
    await expect(page.locator('.dialog h3')).toHaveText('Empty the Trash?');
    await page.getByTestId('files-empty-trash-confirm').click();
    await expect(page.getByTestId('files-trash-empty')).toBeVisible();
    saved = await readPersisted(page);
    expect(saved.fs.nodes['documents']).toBeUndefined();
    expect(saved.fs.nodes['file-ideas']).toBeUndefined();
    expect(saved.fs.nodes['file-welcome']).toBeDefined();
  });

  test('favorites, properties, sorting, search and uploads work together', async ({ page }) => {
    await gotoDesktop(page);
    await launchFromDock(page, 'files');

    // Favorites appear in the sidebar and persist.
    await page.getByTestId('file-item-Documents').click();
    await page.getByTestId('files-action-favorite').click();
    await expect(page.getByTestId('files-action-favorite')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('files-favorites')).toBeVisible();
    await expect(page.getByTestId('files-favorite-Documents')).toBeVisible();
    expect((await readPersisted(page)).favorites).toEqual(['documents']);

    await page.getByTestId('files-action-favorite').click();
    await expect(page.getByTestId('files-favorites')).toHaveCount(0);
    expect((await readPersisted(page)).favorites).toBeUndefined();

    await page.getByTestId('files-action-favorite').click();
    await page.getByTestId('files-favorite-Documents').click();
    await expect(page.locator('.files__status-path')).toHaveText('/home/foundy/Documents');

    // Properties shows metadata and offers a download for files.
    await page.getByTestId('file-item-Ideas.txt').click();
    await page.getByTestId('files-action-properties').click();
    const properties = page.getByTestId('files-properties');
    await expect(properties).toBeVisible();
    await expect(properties).toContainText('Ideas.txt');
    await expect(properties).toContainText('/home/foundy/Documents/Ideas.txt');
    await expect(page.getByTestId('files-properties-download')).toBeVisible();
    await page.getByTestId('files-properties-close').click();
    await expect(properties).toHaveCount(0);

    // Uploading a text file adds it to the folder and opens it in Text Editor.
    await page.getByTestId('files-upload-input').setInputFiles({
      name: 'notes.md',
      mimeType: 'text/markdown',
      buffer: Buffer.from('# Uploaded notes\n'),
    });
    await expect(page.getByTestId('file-item-notes.md')).toBeVisible();
    const withText = await readPersisted(page);
    expect(withText.fs.nodes).toEqual(
      expect.objectContaining({
        [Object.keys(withText.fs.nodes).find((id) => withText.fs.nodes[id].name === 'notes.md')!]: expect.objectContaining({
          content: '# Uploaded notes\n',
          parentId: 'documents',
        }),
      }),
    );

    await page.getByTestId('file-item-notes.md').dblclick();
    await expect(page.getByTestId('window-editor')).toBeVisible();
    await expect(page.getByTestId('editor-textarea')).toHaveValue('# Uploaded notes\n');
    await expect(page.locator('.editor__doc-name')).toHaveText('notes.md');
    await closeWindow(page, 'editor');
    await launchFromDock(page, 'files');

    // Uploading an image shows a preview dialog instead of opening the editor.
    await page.getByTestId('files-upload-input').setInputFiles({
      name: 'pixel.png',
      mimeType: 'image/png',
      buffer: PIXEL_PNG,
    });
    await expect(page.getByTestId('file-item-pixel.png')).toBeVisible();
    await page.getByTestId('file-item-pixel.png').dblclick();
    const preview = page.getByTestId('files-preview');
    await expect(preview).toBeVisible();
    await expect(preview.locator('img')).toHaveAttribute('alt', 'Preview of pixel.png');
    await expect(preview.locator('img')).toHaveAttribute('src', /^data:image\/png;base64,/);
    await page.getByTestId('files-preview-close').click();
    await expect(preview).toHaveCount(0);

    // Sorting puts folders first, then orders names in the chosen direction.
    await page.getByTestId('files-place-home').click();
    const items = page.locator('[data-testid^="file-item-"]');
    await expect(items.first()).toContainText('Desktop');
    await page.getByTestId('files-sort').selectOption('name-desc');
    await expect(items.first()).toContainText('Projects');
    await page.getByTestId('files-sort').selectOption('size-desc');
    await expect(items.first()).toContainText('Desktop');

    // Search narrows the current folder.
    await page.getByTestId('files-search').fill('Doc');
    await expect(page.getByTestId('file-item-Documents')).toBeVisible();
    await expect(page.getByTestId('file-item-Desktop')).toHaveCount(0);
    await page.getByTestId('files-search').fill('zzz-nothing');
    await expect(page.locator('.files__empty')).toContainText('No matches for "zzz-nothing"');
    await page.getByTestId('files-search').fill('');
    await expect(page.getByTestId('file-item-Desktop')).toBeVisible();
  });
});
