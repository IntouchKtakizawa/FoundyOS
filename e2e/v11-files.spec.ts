import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { expect, gotoDesktop, launchFromDock, runCommand, test } from './helpers';

/**
 * v1.1 File Manager coverage: uploads, clipboard operations, duplicate, the move
 * dialog, the Recycle Bin, multi-select, the properties dialog, sort and filter,
 * downloads (including folder zips) and inline previews.
 */

/** A 1×1 transparent PNG. */
const PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

/** A valid, silent 8-bit mono WAV so the <audio> preview can decode it. */
function silentWav(seconds = 0.1, sampleRate = 8000): Buffer {
  const samples = Math.floor(seconds * sampleRate);
  const buffer = Buffer.alloc(44 + samples);
  buffer.write('RIFF', 0, 'latin1');
  buffer.writeUInt32LE(36 + samples, 4);
  buffer.write('WAVE', 8, 'latin1');
  buffer.write('fmt ', 12, 'latin1');
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20); // PCM
  buffer.writeUInt16LE(1, 22); // mono
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate, 28); // byte rate (8-bit mono)
  buffer.writeUInt16LE(1, 32); // block align
  buffer.writeUInt16LE(8, 34); // bits per sample
  buffer.write('data', 36, 'latin1');
  buffer.writeUInt32LE(samples, 40);
  buffer.fill(128, 44); // 8-bit PCM silence
  return buffer;
}

async function openFiles(page: Page) {
  return launchFromDock(page, 'files');
}

/** Create files in /home/foundy through the Terminal, then close it so Files has the screen to itself. */
async function seedViaTerminal(page: Page, commands: string[]): Promise<void> {
  await launchFromDock(page, 'terminal');
  for (const command of commands) await runCommand(page, command);
  await page.getByTestId('window-close-terminal').click();
  await expect(page.getByTestId('window-terminal')).toHaveCount(0);
}

test.describe('File Manager v1.1 – uploads and previews', () => {
  test('uploads files, previews text and images inline, and keeps them after a reload', async ({ page }) => {
    await gotoDesktop(page);
    await openFiles(page);
    const storageBytes = page.getByTestId('files-storage-bytes');
    const before = (await storageBytes.textContent()) ?? '';
    expect(before).toContain('in files');

    // The hidden file input backs the Upload files button; set files on it directly.
    await page.getByTestId('files-upload-input').setInputFiles([
      { name: 'note.txt', mimeType: 'text/plain', buffer: Buffer.from('Uploaded from the test device.') },
      { name: 'pixel.png', mimeType: 'image/png', buffer: PIXEL_PNG },
      { name: 'data.bin', mimeType: 'application/octet-stream', buffer: Buffer.from([0, 1, 2, 3, 4, 5, 6, 7]) },
    ]);

    await expect(page.getByTestId('file-item-note.txt')).toBeVisible();
    await expect(page.getByTestId('file-item-pixel.png')).toBeVisible();
    await expect(page.getByTestId('file-item-data.bin')).toBeVisible();
    await expect(page.locator('.files__toast')).toContainText('Uploaded 3 files');

    // The storage card total grew and now reports the uploaded bytes.
    await expect.poll(async () => storageBytes.textContent()).not.toBe(before);
    expect(await storageBytes.textContent()).toContain('in files');

    // Text preview.
    await page.getByTestId('file-item-note.txt').click();
    await expect(page.getByTestId('files-selection-bar')).toContainText('note.txt');
    await page.getByTestId('files-action-preview').click();
    const preview = page.getByTestId('files-preview');
    await expect(preview).toBeVisible();
    await expect(page.getByTestId('files-preview-text')).toHaveText('Uploaded from the test device.');
    await expect(preview).toContainText('/home/foundy/note.txt');
    await expect(preview).toContainText('FoundyOS state');
    // Escape closes the preview.
    await page.keyboard.press('Escape');
    await expect(preview).toHaveCount(0);

    // Image preview: a 1×1 PNG served from blob storage.
    await page.getByTestId('file-item-pixel.png').click();
    await page.getByTestId('files-action-preview').click();
    const image = page.getByTestId('files-preview-image');
    await expect(image).toBeVisible();
    await expect(image).toHaveAttribute('src', /^blob:/);
    await expect.poll(async () => image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBe(1);
    await expect(preview).toContainText('Browser blob storage');
    // The preview button toggles the preview closed again.
    await page.getByTestId('files-action-preview').click();
    await expect(preview).toHaveCount(0);

    // Non-previewable files explain themselves instead of rendering blank.
    await page.getByTestId('file-item-data.bin').click();
    await page.getByTestId('files-action-preview').click();
    await expect(preview).toContainText('No inline preview for this file type.');
    await expect(page.getByTestId('files-preview-text')).toHaveCount(0);
    await page.getByTestId('files-preview-close').click();
    await expect(preview).toHaveCount(0);

    // Uploaded files survive a reload (reopen Files since session restore is off by default).
    await page.reload();
    await expect(page.getByTestId('os-root')).toBeVisible();
    await openFiles(page);
    await expect(page.getByTestId('file-item-note.txt')).toBeVisible();
    await expect(page.getByTestId('file-item-pixel.png')).toBeVisible();
  });

  test('previews audio and video files inline with their media elements', async ({ page }) => {
    await gotoDesktop(page);
    await openFiles(page);
    await page.getByTestId('files-upload-input').setInputFiles([
      { name: 'tone.wav', mimeType: 'audio/wav', buffer: silentWav() },
      { name: 'clip.mp4', mimeType: 'video/mp4', buffer: Buffer.from('not-a-real-video-stream') },
    ]);
    await expect(page.getByTestId('file-item-tone.wav')).toBeVisible();
    await expect(page.getByTestId('file-item-clip.mp4')).toBeVisible();

    // Audio preview renders an <audio controls> element backed by a blob URL.
    await page.getByTestId('file-item-tone.wav').click();
    await page.getByTestId('files-action-preview').click();
    const audio = page.getByTestId('files-preview-audio');
    await expect(audio).toBeVisible();
    await expect(audio).toHaveAttribute('src', /^blob:/);
    await expect(audio).toHaveAttribute('controls', '');
    await page.getByTestId('files-preview-close').click();

    // Video preview renders a <video controls> element backed by a blob URL.
    await page.getByTestId('file-item-clip.mp4').click();
    await page.getByTestId('files-action-preview').click();
    const video = page.getByTestId('files-preview-video');
    await expect(video).toBeVisible();
    await expect(video).toHaveAttribute('src', /^blob:/);
    await expect(video).toHaveAttribute('controls', '');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('files-preview')).toHaveCount(0);
  });
});

test.describe('File Manager v1.1 – clipboard and moving', () => {
  test('copies, cuts, pastes, duplicates and moves items between folders', async ({ page }) => {
    await gotoDesktop(page);
    await seedViaTerminal(page, ['echo "alpha" > source.txt', 'echo "beta" > keep.txt']);
    await openFiles(page);

    // Copy source.txt.
    await page.getByTestId('file-item-source.txt').click();
    await expect(page.getByTestId('files-selection-bar')).toContainText('Selected: source.txt');
    await page.getByTestId('files-action-copy').click();
    await expect(page.locator('.files__toast')).toContainText('Copied 1 item');
    await expect(page.locator('.files__status')).toContainText('Copied 1 — press Paste to place');
    await expect(page.getByTestId('files-paste')).toBeEnabled();
    await expect(page.getByTestId('files-paste')).toContainText('Paste (1)');

    // Paste into Documents.
    await page.getByTestId('file-item-Documents').dblclick();
    await expect(page.locator('.files__status-path')).toHaveText('/home/foundy/Documents');
    await expect(page.getByTestId('file-item-source.txt')).toHaveCount(0);
    await page.getByTestId('files-paste').click();
    await expect(page.locator('.files__toast')).toContainText('Pasted 1 item');
    await expect(page.getByTestId('file-item-source.txt')).toBeVisible();
    await expect(page.getByTestId('files-selection-bar')).toContainText('Selected: source.txt');

    // Cut keep.txt at home, then paste it into Downloads: it moves instead of copying.
    await page.getByTestId('files-place-home').click();
    await expect(page.locator('.files__status-path')).toHaveText('/home/foundy');
    await page.getByTestId('file-item-keep.txt').click();
    await page.getByTestId('files-action-cut').click();
    await expect(page.locator('.files__toast')).toContainText('Cut 1 item');
    await expect(page.locator('.files__status')).toContainText('Cut 1 — press Paste to place');

    await page.getByTestId('files-place-downloads').click();
    await expect(page.locator('.files__status-path')).toHaveText('/home/foundy/Downloads');
    await page.getByTestId('files-paste').click();
    await expect(page.locator('.files__toast')).toContainText('Moved 1 item');
    await expect(page.getByTestId('file-item-keep.txt')).toBeVisible();
    await expect(page.getByTestId('files-paste')).toBeDisabled();

    await page.getByTestId('files-place-home').click();
    await expect(page.getByTestId('file-item-keep.txt')).toHaveCount(0);
    await expect(page.getByTestId('file-item-source.txt')).toBeVisible();

    // Duplicate creates a uniquely named copy in the same folder and selects it.
    await page.getByTestId('file-item-source.txt').click();
    await page.getByTestId('files-action-duplicate').click();
    await expect(page.locator('.files__toast')).toContainText('Duplicated as "source (2).txt"');
    await expect(page.getByTestId('file-item-source (2).txt')).toBeVisible();
    await expect(page.getByTestId('files-selection-bar')).toContainText('Selected: source (2).txt');
    await expect(page.getByTestId('file-item-source.txt')).toBeVisible();

    // Move source.txt through the destination dialog.
    await page.getByTestId('file-item-source.txt').click();
    await page.getByTestId('files-action-move').click();
    const moveDialog = page.getByTestId('files-move-dialog');
    await expect(moveDialog).toBeVisible();
    await expect(moveDialog).toContainText('Move “source.txt”');
    // The current folder is the default target and cannot be chosen again.
    await expect(page.getByTestId('files-move-target-user')).toBeDisabled();
    await page.getByTestId('files-move-target-downloads').click();
    await expect(page.getByTestId('files-move-target-downloads')).toHaveAttribute('aria-selected', 'true');
    await page.getByTestId('files-move-confirm').click();
    await expect(moveDialog).toHaveCount(0);
    await expect(page.locator('.files__toast')).toContainText('Moved 1 item to "Downloads"');
    await expect(page.getByTestId('file-item-source.txt')).toHaveCount(0);
    await expect(page.getByTestId('file-item-source (2).txt')).toBeVisible();

    // Downloads now holds keep.txt and source.txt.
    await page.getByTestId('files-place-downloads').click();
    await expect(page.getByTestId('file-item-keep.txt')).toBeVisible();
    await expect(page.getByTestId('file-item-source.txt')).toBeVisible();
  });
});

test.describe('File Manager v1.1 – Recycle Bin', () => {
  test('restores a deleted file, permanently deletes another and empties the bin', async ({ page }) => {
    await gotoDesktop(page);
    await seedViaTerminal(page, [
      'echo "one" > trash-one.txt',
      'echo "two" > trash-two.txt',
      'echo "three" > trash-three.txt',
    ]);
    await openFiles(page);

    // Delete one file: it leaves the folder and lands in the Recycle Bin.
    await expect(page.getByTestId('files-trash-view')).not.toContainText('1');
    await page.getByTestId('file-item-trash-one.txt').click();
    await page.getByTestId('files-action-delete').click();
    await expect(page.getByRole('alertdialog')).toContainText('Delete “trash-one.txt”?');
    await page.getByTestId('files-delete-confirm').click();
    await expect(page.getByTestId('file-item-trash-one.txt')).toHaveCount(0);
    await expect(page.locator('.files__toast')).toContainText('Moved "trash-one.txt" to the Recycle Bin');
    await expect(page.getByTestId('files-trash-view')).toContainText('1');

    // The Recycle Bin view lists it with its original location and offers restore.
    await page.getByTestId('files-trash-view').click();
    await expect(page.getByTestId('files-trash-view')).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('.files__status-path')).toHaveText('Recycle Bin');
    await expect(page.getByTestId('files-trash-crumbs')).toBeVisible();
    await expect(page.getByTestId('files-upload')).toHaveCount(0);
    await expect(page.getByTestId('files-paste')).toHaveCount(0);
    await expect(page.getByTestId('trash-empty-state')).toHaveCount(0);
    const trashed = page.getByTestId('trash-item-trash-one.txt');
    await expect(trashed).toBeVisible();
    await expect(trashed).toContainText('From /home/foundy');

    await trashed.click();
    const bar = page.getByTestId('trash-selection-bar');
    await expect(bar).toContainText('Selected: trash-one.txt');
    await bar.getByTestId('trash-restore').click();
    await expect(page.locator('.files__toast')).toContainText('Restored "trash-one.txt"');
    await expect(trashed).toHaveCount(0);
    await expect(page.getByTestId('trash-empty-state')).toContainText('Recycle Bin is empty');
    await expect(page.getByTestId('trash-empty')).toBeDisabled();

    // Back home, the restored file is listed again.
    await page.getByTestId('files-place-home').click();
    await expect(page.getByTestId('file-item-trash-one.txt')).toBeVisible();

    // Delete two files at once with a modifier click.
    await page.getByTestId('file-item-trash-two.txt').click();
    // On macOS Playwright's Control+click is a secondary click; the app accepts Ctrl or Meta as the toggle modifier.
    await page.getByTestId('file-item-trash-three.txt').click({ modifiers: [process.platform === 'darwin' ? 'Meta' : 'Control'] });
    await expect(page.getByTestId('files-selection-bar')).toContainText('Selected: 2 items');
    await page.getByTestId('files-action-delete').click();
    await expect(page.getByRole('alertdialog')).toContainText('Delete 2 items?');
    await page.getByTestId('files-delete-confirm').click();
    await expect(page.getByTestId('file-item-trash-two.txt')).toHaveCount(0);
    await expect(page.getByTestId('file-item-trash-three.txt')).toHaveCount(0);
    await expect(page.locator('.files__toast')).toContainText('Moved 2 items to the Recycle Bin');

    // Permanently delete one of them, then empty the rest.
    await page.getByTestId('files-trash-view').click();
    await page.getByTestId('trash-item-trash-two.txt').click();
    await page.getByTestId('trash-delete-forever').click();
    await expect(page.getByRole('alertdialog')).toContainText('Delete “trash-two.txt” forever?');
    await page.getByTestId('trash-delete-confirm').click();
    await expect(page.locator('.files__toast')).toContainText('Deleted "trash-two.txt" forever');
    await expect(page.getByTestId('trash-item-trash-two.txt')).toHaveCount(0);
    await expect(page.getByTestId('trash-item-trash-three.txt')).toBeVisible();
    await expect(page.getByTestId('trash-selection-bar')).toHaveCount(0);

    await page.getByTestId('trash-empty').click();
    await expect(page.getByRole('alertdialog')).toContainText('Empty Recycle Bin?');
    await page.getByTestId('trash-empty-confirm').click();
    await expect(page.locator('.files__toast')).toContainText('Recycle Bin emptied (1 item)');
    await expect(page.getByTestId('trash-empty-state')).toContainText('Recycle Bin is empty');
    await expect(page.getByTestId('trash-item-trash-three.txt')).toHaveCount(0);

    // The bin stays empty after a reload, and the surviving file is still in the folder.
    await page.reload();
    await expect(page.getByTestId('os-root')).toBeVisible();
    await openFiles(page);
    await expect(page.getByTestId('file-item-trash-one.txt')).toBeVisible();
    await page.getByTestId('files-trash-view').click();
    await expect(page.getByTestId('trash-empty-state')).toContainText('Recycle Bin is empty');
  });
});

test.describe('File Manager v1.1 – selection, properties, sort and filter', () => {
  test('multi-select drives the selection bar and the properties dialog describes an item', async ({ page }) => {
    await gotoDesktop(page);
    await openFiles(page);

    // Plain click selects one folder, modifier click adds a second.
    await page.getByTestId('file-item-Documents').click();
    const bar = page.getByTestId('files-selection-bar');
    await expect(bar).toContainText('Selected: Documents');
    await expect(page.getByTestId('files-action-properties')).toBeEnabled();

    await page.getByTestId('file-item-Downloads').click({ modifiers: [process.platform === 'darwin' ? 'Meta' : 'Control'] });
    await expect(bar).toContainText('Selected: 2 items');
    // Single-item actions are disabled while two items are selected.
    await expect(page.getByTestId('files-action-properties')).toBeDisabled();
    await expect(page.getByTestId('files-action-open')).toBeDisabled();
    await expect(page.getByTestId('files-action-rename')).toBeDisabled();
    await expect(page.getByTestId('files-action-duplicate')).toBeDisabled();

    // Copying the pair is offered as a two-item paste.
    await page.getByTestId('files-action-copy').click();
    await expect(page.locator('.files__toast')).toContainText('Copied 2 items');
    await expect(page.getByTestId('files-paste')).toContainText('Paste (2)');

    // Clicking an empty corner of the content pane clears the selection.
    const contentBox = (await page.getByTestId('files-content').boundingBox())!;
    await page.mouse.click(contentBox.x + contentBox.width - 6, contentBox.y + contentBox.height - 6);
    await expect(bar).toHaveCount(0);

    // Properties for a single folder.
    await page.getByTestId('file-item-Documents').click();
    await page.getByTestId('files-action-properties').click();
    const props = page.getByTestId('files-properties-dialog');
    await expect(props).toBeVisible();
    await expect(props).toContainText('Properties: Documents');
    await expect(props).toContainText('/home/foundy/Documents');
    await expect(props).toContainText('Folder');
    await expect(props).toContainText('2 items directly inside');
    await page.getByTestId('files-properties-close').click();
    await expect(props).toHaveCount(0);

    // Properties for a file report its size, format and storage location.
    await page.getByTestId('files-place-projects').click();
    await page.getByTestId('file-item-hello.txt').click();
    await page.getByTestId('files-action-properties').click();
    await expect(props).toContainText('Properties: hello.txt');
    // "Hello from FoundyOS!\n" is 20 characters plus the newline.
    await expect(props).toContainText('21 bytes');
    await expect(props).toContainText('text/plain');
    await expect(props).toContainText('FoundyOS state');
    await page.getByTestId('files-properties-close').click();
    await expect(props).toHaveCount(0);
  });

  test('filters by kind and sorts by name in either direction, in grid and list view', async ({ page }) => {
    await gotoDesktop(page);
    await openFiles(page);

    // Add a small set of typed files in the home folder.
    await page.getByTestId('files-upload-input').setInputFiles([
      { name: 'alpha.txt', mimeType: 'text/plain', buffer: Buffer.from('aa') },
      { name: 'zulu.txt', mimeType: 'text/plain', buffer: Buffer.from('zzzz') },
      { name: 'pixel.png', mimeType: 'image/png', buffer: PIXEL_PNG },
    ]);
    await expect(page.getByTestId('file-item-alpha.txt')).toBeVisible();
    await expect(page.getByTestId('file-item-zulu.txt')).toBeVisible();
    await expect(page.getByTestId('file-item-pixel.png')).toBeVisible();

    // Filter → Images shows only the picture; Text shows only text files; folders drop out.
    const filter = page.getByTestId('files-filter');
    await filter.selectOption('image');
    await expect(page.getByTestId('file-item-pixel.png')).toBeVisible();
    await expect(page.getByTestId('file-item-alpha.txt')).toHaveCount(0);
    await expect(page.getByTestId('file-item-Documents')).toHaveCount(0);

    await filter.selectOption('text');
    await expect(page.getByTestId('file-item-alpha.txt')).toBeVisible();
    await expect(page.getByTestId('file-item-zulu.txt')).toBeVisible();
    await expect(page.getByTestId('file-item-pixel.png')).toHaveCount(0);
    await expect(page.getByTestId('file-item-Documents')).toHaveCount(0);

    await filter.selectOption('folders');
    await expect(page.getByTestId('file-item-Documents')).toBeVisible();
    await expect(page.getByTestId('file-item-alpha.txt')).toHaveCount(0);

    // List view shows one row per item.
    await page.getByRole('button', { name: 'List view' }).click();
    await expect(page.getByRole('button', { name: 'List view' })).toHaveAttribute('aria-pressed', 'true');
    await filter.selectOption('text');
    const rowNames = page.locator('.file-row:not(.file-row--header) .file-row__name');
    await expect(rowNames).toHaveCount(2);

    // Sort by name ascending → alpha.txt before zulu.txt; toggling the direction reverses it.
    await page.getByTestId('files-sort').selectOption('name');
    await expect(page.getByTestId('files-sort-dir')).toHaveAttribute('data-direction', 'asc');
    expect(await rowNames.allTextContents()).toEqual(['alpha.txt', 'zulu.txt']);

    await page.getByTestId('files-sort-dir').click();
    await expect(page.getByTestId('files-sort-dir')).toHaveAttribute('data-direction', 'desc');
    expect(await rowNames.allTextContents()).toEqual(['zulu.txt', 'alpha.txt']);

    // Sorting by size uses the same direction toggle.
    await page.getByTestId('files-sort').selectOption('size');
    await expect(page.getByTestId('files-sort')).toHaveValue('size');
    expect(await rowNames.allTextContents()).toEqual(['zulu.txt', 'alpha.txt']);

    // Back to the grid with everything visible again.
    await page.getByTestId('files-sort-dir').click();
    await expect(page.getByTestId('files-sort-dir')).toHaveAttribute('data-direction', 'asc');
    await filter.selectOption('all');
    await page.getByRole('button', { name: 'Grid view' }).click();
    await expect(page.getByTestId('file-item-Documents')).toBeVisible();
    await expect(page.getByTestId('file-item-alpha.txt')).toBeVisible();
    await expect(page.getByTestId('file-item-pixel.png')).toBeVisible();
  });
});

test.describe('File Manager v1.1 – downloads', () => {
  test('downloads a single file with its content and a folder as a zip archive', async ({ page }) => {
    await gotoDesktop(page);
    await seedViaTerminal(page, ['echo "download me" > report.txt', 'mkdir Bundle', 'echo "in bundle" > Bundle/inside.txt']);
    await openFiles(page);

    // Single text file.
    await page.getByTestId('file-item-report.txt').click();
    const [fileDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('files-action-download').click(),
    ]);
    expect(fileDownload.suggestedFilename()).toBe('report.txt');
    const filePath = await fileDownload.path();
    expect(await readFile(filePath, 'utf8')).toBe('download me\n');
    await expect(page.locator('.files__toast')).toContainText('Downloaded "report.txt"');

    // A folder is packed into a zip archive named after the folder.
    await page.getByTestId('file-item-Bundle').click();
    const [zipDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('files-action-download').click(),
    ]);
    expect(zipDownload.suggestedFilename()).toBe('Bundle.zip');
    const zipPath = await zipDownload.path();
    const zipBytes = await readFile(zipPath);
    // ZIP local file headers start with "PK" and store entry names in clear text.
    expect(zipBytes.subarray(0, 2).toString('latin1')).toBe('PK');
    expect(zipBytes.includes(Buffer.from('Bundle/inside.txt'))).toBe(true);
    expect(zipBytes.includes(Buffer.from('in bundle'))).toBe(true);
    await expect(page.locator('.files__toast')).toContainText('Downloaded "Bundle"');
  });
});
