import type { Page } from '@playwright/test';
import { expect, gotoDesktop, launchFromDock, test } from './helpers';

/** 1x1 transparent PNG used for Photos uploads. */
const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const PNG = Buffer.from(PNG_BASE64, 'base64');

/** A short silent 8-bit mono WAV so Media has a real playable file to work with. */
function silentWav(seconds = 3): Buffer {
  const sampleRate = 8000;
  const samples = sampleRate * seconds;
  const buffer = Buffer.alloc(44 + samples);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + samples, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20); // PCM
  buffer.writeUInt16LE(1, 22); // mono
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate, 28);
  buffer.writeUInt16LE(1, 32);
  buffer.writeUInt16LE(8, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(samples, 40);
  buffer.fill(128, 44);
  return buffer;
}

function localIso(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

async function openApp(page: Page, appId: string): Promise<void> {
  await launchFromDock(page, appId);
}

test.describe('Foundy Notes', () => {
  test('creates, autosaves, searches, exports and deletes notes', async ({ page }) => {
    await gotoDesktop(page);
    await openApp(page, 'notes');
    const app = page.getByTestId('notes-app');
    await expect(app.getByTestId('notes-item-note-welcome')).toBeVisible();
    await expect(page.getByTestId('notes-status')).toHaveText('Autosave on');

    // New note → rename → write → autosave.
    await page.getByTestId('notes-new').click();
    await page.getByTestId('notes-title').fill('Grocery list');
    await page.getByTestId('notes-editor').fill('Milk, eggs and a loaf of bread');
    await page.getByTestId('notes-title').click();
    await expect(page.getByTestId('notes-status')).toContainText('Saved');
    const grocery = app.locator('[data-testid^="notes-item-"]').filter({ hasText: 'Grocery list' });
    await expect(grocery).toHaveCount(1);
    await expect(grocery).toContainText('Milk, eggs');

    // Folder filter and search narrow the list.
    await page.getByTestId('notes-folder-ideas').click();
    await expect(app.locator('[data-testid^="notes-item-"]')).toHaveCount(0);
    await expect(app.locator('.notes__list')).toContainText('No notes here yet');
    await page.getByTestId('notes-folder-all').click();
    await page.getByTestId('notes-search').fill('grocery');
    await expect(app.locator('[data-testid^="notes-item-"]')).toHaveCount(1);
    await page.getByTestId('notes-search').fill('zzz-nothing');
    await expect(app.locator('[data-testid^="notes-item-"]')).toHaveCount(0);
    await page.getByTestId('notes-search').fill('');

    // Export writes an HTML copy into Documents and raises a notification.
    await page.getByTestId('notes-export').click();
    await expect(page.getByTestId('notifications-badge')).toHaveText('3');

    // Delete asks for confirmation first.
    await page.getByTestId('notes-delete').click();
    await expect(page.getByTestId('notes-delete')).toContainText('Confirm delete');
    await page.getByTestId('notes-delete').click();
    await expect(grocery).toHaveCount(0);
    await expect(page.getByTestId('notes-title')).toHaveValue('Welcome to Foundy Notes');

    // Everything survives a full reload.
    await page.reload();
    await expect(page.getByTestId('os-root')).toBeVisible();
    await openApp(page, 'notes');
    await expect(app.locator('[data-testid^="notes-item-"]').filter({ hasText: 'Grocery list' })).toHaveCount(0);
    await expect(app.getByTestId('notes-item-note-welcome')).toBeVisible();

    // The exported file is visible in Files → Documents.
    await openApp(page, 'files');
    await page.getByTestId('file-item-Documents').dblclick();
    await expect(page.getByTestId('file-item-Grocery list.html')).toBeVisible();
  });

  test('edits are saved across closing and reopening the app window', async ({ page }) => {
    await gotoDesktop(page);
    await openApp(page, 'notes');
    await page.getByTestId('notes-new').click();
    await page.getByTestId('notes-title').fill('Persistent thought');
    await page.getByTestId('notes-title').blur();
    await page.getByTestId('notes-editor').fill('Remember the milk');
    await page.getByTestId('notes-editor').blur();
    await expect(page.getByTestId('notes-status')).toContainText('Saved');
    await page.getByTestId('window-close-notes').click();
    await expect(page.getByTestId('window-notes')).toHaveCount(0);
    await openApp(page, 'notes');
    await expect(page.getByTestId('notes-title')).toHaveValue('Persistent thought');
    await expect(page.getByTestId('notes-editor')).toContainText('Remember the milk');
  });
});

test.describe('Foundy Tasks', () => {
  test('adds, completes, filters, searches and clears tasks', async ({ page }) => {
    await gotoDesktop(page);
    await openApp(page, 'tasks');
    const app = page.getByTestId('tasks-app');
    const items = app.locator('[data-testid^="tasks-item-"]');
    await expect(items).toHaveCount(2);
    await expect(app.locator('.app-header p')).toHaveText('2 open · 0 completed');

    // Add a high-priority task with a due date.
    await page.getByTestId('tasks-input').fill('Write release notes');
    await page.getByTestId('tasks-priority').selectOption('high');
    await page.getByTestId('tasks-due').fill('2031-04-05');
    await page.getByTestId('tasks-add').click();
    await expect(app.locator('.app-header p')).toHaveText('3 open · 0 completed');
    const added = items.filter({ hasText: 'Write release notes' });
    await expect(added).toContainText('high');
    await expect(added).toContainText('Due 2031-04-05');
    // High priority sorts above the seeded medium/high tasks created earlier.
    await expect(items.first()).toContainText('Write release notes');

    // Complete it.
    await added.getByRole('button', { name: 'Complete Write release notes' }).click();
    await expect(app.locator('.app-header p')).toHaveText('2 open · 1 completed');
    await expect(added).toHaveClass(/is-done/);

    // Filters and search.
    await page.getByTestId('tasks-filter-completed').click();
    await expect(items).toHaveCount(1);
    await expect(items.first()).toContainText('Write release notes');
    await page.getByTestId('tasks-filter-active').click();
    await expect(items).toHaveCount(2);
    await page.getByTestId('tasks-filter-all').click();
    await page.getByTestId('tasks-search').fill('backup');
    await expect(items).toHaveCount(1);
    await expect(items.first()).toContainText('Create a backup');
    await page.getByTestId('tasks-search').fill('');

    // Clear completed removes finished work only.
    await page.getByTestId('tasks-clear-completed').click();
    await expect(items).toHaveCount(2);
    await expect(app.locator('.app-header p')).toHaveText('2 open · 0 completed');

    // Delete a task directly.
    await page.getByTestId('tasks-delete-task-backup').click();
    await expect(items).toHaveCount(1);
    await expect(app.locator('.app-header p')).toHaveText('1 open · 0 completed');

    // Tasks persist across a reload.
    await page.reload();
    await expect(page.getByTestId('os-root')).toBeVisible();
    await openApp(page, 'tasks');
    await expect(items).toHaveCount(1);
    await expect(items.first()).toContainText('Explore FoundyOS');
  });
});

test.describe('Foundy Calendar', () => {
  test('navigates months, adds events with reminders and deletes them', async ({ page }) => {
    await gotoDesktop(page);
    const now = new Date();
    const today = localIso(now);
    await openApp(page, 'calendar');
    const app = page.getByTestId('calendar-app');
    await expect(app.locator('[data-testid^="calendar-event-"]')).toHaveCount(1);
    await expect(page.getByTestId('calendar-event-event-welcome')).toBeVisible();
    await expect(app.getByTestId(`calendar-day-${today}`)).toHaveClass(/is-today/);
    await expect(app.getByTestId(`calendar-day-${today}`)).toHaveClass(/is-selected/);

    // Month navigation.
    const title = page.getByTestId('calendar-title');
    const monthHeading = app.locator('.app-header h2');
    const thisMonth = await monthHeading.textContent();
    await app.getByRole('button', { name: 'Next month' }).click();
    await expect(monthHeading).not.toHaveText(thisMonth ?? '');
    await page.getByTestId('calendar-today').click();
    await expect(monthHeading).toHaveText(thisMonth ?? '');

    // Add an event for today with a reminder; it appears and notifies.
    await title.fill('Dentist');
    await page.getByTestId('calendar-time').fill('14:30');
    await page.getByTestId('calendar-notes').fill('Bring the insurance card');
    await expect(page.getByTestId('calendar-reminder')).toBeChecked();
    await page.getByTestId('calendar-add').click();
    const events = app.locator('[data-testid^="calendar-event-"]');
    await expect(events).toHaveCount(2);
    const dentist = events.filter({ hasText: 'Dentist' });
    await expect(dentist).toContainText('14:30');
    await expect(dentist).toContainText('reminder on');
    await expect(dentist).toContainText('Bring the insurance card');
    await expect(page.getByTestId('notifications-badge')).toHaveText('3');
    await expect(title).toHaveValue('');

    // Delete it again.
    await dentist.getByRole('button', { name: 'Delete Dentist' }).click();
    await expect(events).toHaveCount(1);
    await expect(app.locator('.app-header p')).toHaveText('1 event saved locally');

    // Persistence.
    await page.reload();
    await expect(page.getByTestId('os-root')).toBeVisible();
    await openApp(page, 'calendar');
    await expect(page.getByTestId('calendar-event-event-welcome')).toBeVisible();
  });

  test('picking another day shows that day’s events', async ({ page }) => {
    await gotoDesktop(page);
    const now = new Date();
    const other = localIso(new Date(now.getFullYear(), now.getMonth(), now.getDate() === 1 ? 2 : 1));
    await openApp(page, 'calendar');
    const app = page.getByTestId('calendar-app');
    await page.getByTestId(`calendar-day-${other}`).click();
    await expect(page.getByTestId(`calendar-day-${other}`)).toHaveClass(/is-selected/);
    await expect(app.locator('[data-testid^="calendar-event-"]')).toHaveCount(0);
    await expect(app.locator('.calendar__events')).toContainText('Nothing scheduled');
  });
});

test.describe('Foundy Clock', () => {
  test('drives the stopwatch and a short timer that notifies on completion', async ({ page }) => {
    await gotoDesktop(page);
    await openApp(page, 'clock');
    const app = page.getByTestId('clock-app');
    await expect(page.getByTestId('clock-time')).not.toBeEmpty();

    // Stopwatch: start, tick, pause, reset.
    const toggle = page.getByTestId('clock-stopwatch-toggle');
    const readout = page.getByTestId('clock-stopwatch');
    await expect(readout).toHaveText('00:00');
    await expect(toggle).toContainText('Start');
    await toggle.click();
    await expect(toggle).toContainText('Pause');
    await expect.poll(async () => readout.textContent(), { timeout: 4000 }).not.toBe('00:00');
    await toggle.click();
    await expect(toggle).toContainText('Resume');
    const paused = await readout.textContent();
    await page.waitForTimeout(600);
    await expect(readout).toHaveText(paused ?? '');
    await app.getByRole('button', { name: 'Lap' }).click();
    await expect(app.locator('.clock__laps li')).toHaveCount(1);
    await app.getByRole('button', { name: 'Reset' }).click();
    await expect(readout).toHaveText('00:00');
    await expect(toggle).toContainText('Start');

    // One-second timer finishes and notifies.
    await page.getByTestId('clock-timer-minutes').fill('0');
    await page.getByTestId('clock-timer-seconds').fill('1');
    await page.getByTestId('clock-timer-label').fill('Egg');
    await page.getByTestId('clock-timer-add').click();
    const timer = app.locator('[data-testid^="clock-timer-"]').filter({ hasText: 'Egg' });
    await expect(timer).toHaveCount(1);
    await expect(page.getByTestId('notifications-badge')).toHaveText('3', { timeout: 6000 });
    await expect(timer.getByRole('button', { name: 'Resume Egg' })).toBeVisible();
    await timer.getByRole('button', { name: 'Remove Egg' }).click();
    await expect(timer).toHaveCount(0);
    await expect(app.locator('.clock__timers')).toContainText('No timers running.');
  });
});

test.describe('Foundy Store', () => {
  test('lists every app, filters the catalogue and removes/reinstalls a non-core app', async ({ page }) => {
    await gotoDesktop(page);
    await openApp(page, 'store');
    const app = page.getByTestId('store-app');
    const cards = app.locator('[data-testid^="store-card-"]');
    await expect(cards).toHaveCount(17);

    // Core apps cannot be removed.
    await expect(page.getByTestId('store-card-files').getByTestId('store-remove-files')).toHaveCount(0);
    await expect(page.getByTestId('store-open-files')).toBeVisible();

    // Category filter and search.
    await page.getByTestId('store-category-creative').click();
    await expect(cards).toHaveCount(1);
    await expect(page.getByTestId('store-card-paint')).toBeVisible();
    await page.getByTestId('store-category-media').click();
    await expect(cards).toHaveCount(2);
    await expect(page.getByTestId('store-card-photos')).toBeVisible();
    await page.getByTestId('store-category-all').click();
    await expect(cards).toHaveCount(17);
    await page.getByTestId('store-search').fill('snake');
    await expect(cards).toHaveCount(1);
    await expect(page.getByTestId('store-card-snake')).toBeVisible();
    await page.getByTestId('store-search').fill('nothing-matches-this');
    await expect(cards).toHaveCount(0);
    await expect(app).toContainText('No apps match');
    await page.getByTestId('store-search').fill('');

    // Remove Notes → leaves dock and Start menu, Store offers Install.
    await page.getByTestId('store-remove-notes').click();
    await expect(page.getByTestId('dock-notes')).toHaveCount(0);
    await expect(page.getByTestId('store-install-notes')).toBeVisible();
    await page.getByTestId('dock-start').click();
    await expect(page.getByTestId('start-app-notes')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('start-menu')).toHaveCount(0);

    // Reinstall → back on the dock.
    await page.getByTestId('store-install-notes').click();
    await expect(page.getByTestId('dock-notes')).toBeVisible();
    await expect(page.getByTestId('store-remove-notes')).toBeVisible();

    // Removal persists across a reload.
    await page.getByTestId('store-remove-notes').click();
    await expect(page.getByTestId('dock-notes')).toHaveCount(0);
    await page.reload();
    await expect(page.getByTestId('os-root')).toBeVisible();
    await expect(page.getByTestId('dock-notes')).toHaveCount(0);
    await openApp(page, 'store');
    await expect(page.getByTestId('store-install-notes')).toBeVisible();
    await page.getByTestId('store-install-notes').click();
    await expect(page.getByTestId('dock-notes')).toBeVisible();
  });
});

test.describe('Foundy Help', () => {
  test('browses topics, searches, shows shortcuts and opens apps from help actions', async ({ page }) => {
    await gotoDesktop(page);
    await openApp(page, 'help');
    const content = page.getByTestId('help-content');
    await expect(content).toContainText('Getting started');
    await expect(page.getByTestId('help-topic-files')).toBeVisible();
    await expect(page.getByTestId('help-shortcuts')).toHaveCount(0);

    // Keyboard topic shows the shortcut table.
    await page.getByTestId('help-topic-keyboard').click();
    await expect(page.getByTestId('help-shortcuts')).toBeVisible();
    await expect(page.getByTestId('help-shortcuts')).toContainText('Ctrl/Cmd + K');

    // Search narrows topics; a missing term shows the empty state.
    await page.getByTestId('help-search').fill('recycle');
    await expect(page.locator('[data-testid^="help-topic-"]')).toHaveCount(1);
    await expect(page.getByTestId('help-topic-files')).toBeVisible();
    await page.getByTestId('help-search').fill('zzzz-no-such-topic');
    await expect(content).toContainText('Nothing found');
    await page.getByTestId('help-search').fill('keyboard');
    await page.getByTestId('help-topic-keyboard').click();
    await expect(page.getByTestId('help-shortcuts')).toBeVisible();

    // A topic action opens the matching app (and Settings section).
    await page.getByTestId('help-search').fill('privacy');
    await page.getByTestId('help-topic-privacy').click();
    await expect(page.getByTestId('help-action')).toHaveText(/Open Settings/);
    await page.getByTestId('help-action').click();
    await expect(page.getByTestId('window-settings')).toBeVisible();
    await expect(page.getByTestId('settings-section-accessibility')).toBeVisible();
  });
});

test.describe('Foundy Photos', () => {
  test('uploads images, opens the viewer, sets a wallpaper and moves photos to the Recycle Bin', async ({ page }) => {
    await gotoDesktop(page);
    await openApp(page, 'photos');
    await expect(page.getByTestId('photos-empty')).toBeVisible();
    await page.getByTestId('photos-upload').isVisible();

    // Upload two images.
    await page.getByTestId('photos-upload-input').setInputFiles([
      { name: 'dot.png', mimeType: 'image/png', buffer: PNG },
      { name: 'second.png', mimeType: 'image/png', buffer: PNG },
    ]);
    await expect(page.getByTestId('photos-message')).toHaveText('2 images added to Pictures.');
    const thumbs = page.locator('[data-testid^="photos-item-"]');
    await expect(thumbs).toHaveCount(2);
    await expect(page.getByTestId('notifications-badge')).toHaveText('3');

    // Viewer navigation.
    await page.locator('[data-testid^="photos-item-"][title="Open dot.png"]').click();
    const viewer = page.getByTestId('photos-viewer');
    await expect(viewer).toBeVisible();
    await expect(viewer).toContainText('dot.png');
    await expect(page.getByTestId('photos-large')).toBeVisible();
    await page.getByTestId('photos-next').click();
    await expect(viewer).toContainText('second.png');
    await page.getByTestId('photos-prev').click();
    await expect(viewer).toContainText('dot.png');

    // Set as wallpaper → custom wallpaper becomes active.
    await page.getByTestId('photos-set-wallpaper').click();
    await expect(page.getByTestId('photos-message')).toContainText('Wallpaper updated');
    // The custom wallpaper layer mounts once the image is read back from IndexedDB.
    await expect(page.locator('html')).toHaveAttribute('data-custom-wallpaper', 'true');
    await expect(page.getByTestId('custom-wallpaper')).toBeVisible();

    // Delete → moves to the Recycle Bin (not gone for good).
    await page.getByTestId('photos-delete').click();
    await expect(page.getByTestId('photos-message')).toContainText('moved to the Recycle Bin');
    await expect(thumbs).toHaveCount(1);
    await page.getByTestId('photos-close').click();
    await expect(viewer).toHaveCount(0);

    // Files shows the survivor in Pictures and the deleted photo (dot.png was active) in the Recycle Bin.
    await openApp(page, 'files');
    await page.getByTestId('files-place-pictures').click();
    await expect(page.getByTestId('file-item-second.png')).toBeVisible();
    await expect(page.getByTestId('file-item-dot.png')).toHaveCount(0);
    await expect(page.getByTestId('files-trash-view')).toContainText('1');
  });

  test('rejects non-image files politely', async ({ page }) => {
    await gotoDesktop(page);
    await openApp(page, 'photos');
    await page.getByTestId('photos-upload-input').setInputFiles([
      { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('not an image') },
    ]);
    await expect(page.getByTestId('photos-message')).toHaveText('notes.txt is not an image and was skipped.');
    await expect(page.getByTestId('photos-empty')).toBeVisible();
  });
});

test.describe('Foundy Media', () => {
  test('adds an audio file to Music and exposes playback controls', async ({ page }) => {
    await gotoDesktop(page);
    await openApp(page, 'media');
    const app = page.getByTestId('media-app');
    await expect(page.getByTestId('media-empty')).toBeVisible();

    await page.getByTestId('media-upload-input').setInputFiles([
      { name: 'tone.wav', mimeType: 'audio/wav', buffer: silentWav() },
      { name: 'readme.txt', mimeType: 'text/plain', buffer: Buffer.from('nope') },
    ]);
    // The text file is skipped and only the audio is counted; the status line reports both facts.
    await expect(page.getByTestId('media-message')).toContainText('1 media file added to Music.');
    await expect(page.getByTestId('media-message')).toContainText('readme.txt is not a supported audio or video file and was skipped.');
    const library = app.locator('[data-testid^="media-item-"]');
    await expect(library).toHaveCount(1);
    await expect(library.first()).toContainText('tone.wav');
    // Playback uses Foundy's own controls, so the underlying <audio> element is attached but not painted.
    await expect(page.getByTestId('media-audio')).toBeAttached();
    await expect(page.getByTestId('media-audio')).toHaveAttribute('src', /^blob:/);
    await expect(page.getByTestId('media-position')).toHaveText('00:00');

    // Play (or, if the headless browser blocks playback, show the explanatory message).
    // The status line still shows the upload summary, so branch on the toggle's own state.
    await page.getByTestId('media-toggle').click();
    const toggle = page.getByTestId('media-toggle');
    const message = page.getByTestId('media-message');
    await expect
      .poll(async () => {
        const label = await toggle.getAttribute('aria-label');
        const text = (await message.count()) > 0 ? await message.textContent() : '';
        return label === 'Pause' || (text ?? '').includes('blocked playback');
      })
      .toBe(true);
    if ((await toggle.getAttribute('aria-label')) === 'Pause') {
      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-label', 'Play');
    } else {
      await expect(message).toContainText('blocked playback');
    }

    // The audio file is in Music as far as Files is concerned too.
    await openApp(page, 'files');
    await page.getByTestId('files-place-music').click();
    await expect(page.getByTestId('file-item-tone.wav')).toBeVisible();
  });
});

test.describe('Foundy Code', () => {
  test('opens files with highlighting, saves edits, creates files and keeps tabs', async ({ page }) => {
    await gotoDesktop(page);
    await openApp(page, 'code');
    const app = page.getByTestId('code-app');
    await expect(app).toContainText('Pick a file to start coding');
    await expect(page.getByTestId('code-project-filter')).toBeVisible();

    // Open the seeded hello.txt.
    await app.locator('[role="listitem"]').filter({ hasText: 'hello.txt' }).click();
    const editor = page.getByTestId('code-editor');
    await expect(editor).toHaveValue('Hello from FoundyOS!\n');
    await expect(page.getByTestId('code-language')).toHaveText('Plain text');
    await expect(page.getByTestId('code-save')).toBeDisabled();
    await expect(page.getByTestId('code-highlight')).toContainText('Hello from FoundyOS!');

    // Edit → dirty → save with the Save button.
    await editor.fill('const greeting: string = "Hello";\nconsole.log(greeting);');
    await expect(page.getByTestId('code-save')).toBeEnabled();
    await page.getByTestId('code-save').click();
    await expect(page.getByTestId('code-save')).toBeDisabled();
    await expect(app).toContainText('Saved hello.txt');

    // Create a new JavaScript file in Projects and check tab + highlighting.
    await page.getByTestId('code-new').click();
    await page.getByTestId('code-new-name').fill('app.js');
    await page.getByTestId('code-new-name').press('Enter');
    await expect(app.locator('[role="tab"]')).toHaveCount(2);
    await expect(page.getByTestId('code-language')).toHaveText('JavaScript');
    await editor.fill('const total = 42; // answer');
    await expect(page.getByTestId('code-highlight').locator('.tok-keyword')).toHaveCount(1);
    await expect(page.getByTestId('code-highlight').locator('.tok-number')).toContainText('42');
    await expect(page.getByTestId('code-highlight').locator('.tok-comment')).toContainText('// answer');
    // Ctrl/Cmd+S saves.
    await editor.press('ControlOrMeta+s');
    await expect(page.getByTestId('code-save')).toBeDisabled();
    await expect(app).toContainText('Saved app.js');

    // Switch back to the first tab; both buffers are kept.
    await app.locator('[role="tab"]').filter({ hasText: 'hello.txt' }).locator('.code__tab-label').click();
    await expect(editor).toHaveValue('const greeting: string = "Hello";\nconsole.log(greeting);');

    // Creating a file in Projects turns the Projects-only filter on; it hides files from other folders.
    await expect(page.getByTestId('code-project-filter')).toHaveAttribute('aria-pressed', 'true');
    const files = app.locator('.code__tree [role="listitem"]');
    await expect(files.filter({ hasText: 'app.js' })).toHaveCount(1);
    for (const item of await files.all()) {
      await expect(item).toContainText('/Projects/');
    }
    // Turning the filter off brings the rest of the files back.
    await page.getByTestId('code-project-filter').click();
    await expect(page.getByTestId('code-project-filter')).toHaveAttribute('aria-pressed', 'false');
    await expect(files.filter({ hasText: 'To do.txt' })).toHaveCount(1);

    // Saved content survives a reload.
    await page.reload();
    await expect(page.getByTestId('os-root')).toBeVisible();
    await openApp(page, 'code');
    await page.getByTestId('code-project-filter').click();
    await expect(page.getByTestId('code-project-filter')).toHaveAttribute('aria-pressed', 'true');
    await app.locator('[role="listitem"]').filter({ hasText: 'app.js' }).click();
    await expect(page.getByTestId('code-editor')).toHaveValue('const total = 42; // answer');
  });
});

test.describe('Foundy Paint', () => {
  test('draws on the canvas, manages layers and history, and saves a PNG to Pictures', async ({ page }) => {
    await gotoDesktop(page);
    await openApp(page, 'paint');
    const app = page.getByTestId('paint-app');
    const canvas = page.getByTestId('paint-canvas');
    await expect(canvas).toBeVisible();
    await expect(page.getByTestId('paint-undo')).toBeDisabled();
    await expect(page.getByTestId('paint-redo')).toBeDisabled();
    await expect(app.locator('.paint__layer')).toHaveCount(1);
    await expect(page.getByTestId('paint-layer-layer-base')).toContainText('Background');

    // Draw a stroke with the brush (real pointer events on the canvas).
    const box = await canvas.boundingBox();
    if (!box) throw new Error('Paint canvas has no bounding box.');
    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.3);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.6, { steps: 6 });
    await page.mouse.up();
    await expect(page.getByTestId('paint-undo')).toBeEnabled();
    await expect(page.getByTestId('paint-redo')).toBeDisabled();

    // Undo → redo.
    await page.getByTestId('paint-undo').click();
    await expect(page.getByTestId('paint-redo')).toBeEnabled();
    await page.getByTestId('paint-redo').click();
    await expect(page.getByTestId('paint-redo')).toBeDisabled();

    // Shape tool and fill bucket are selectable.
    await page.getByTestId('paint-tool-rect').click();
    await expect(page.getByTestId('paint-tool-rect')).toHaveAttribute('aria-pressed', 'true');
    await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.45, box.y + box.height * 0.4, { steps: 4 });
    await page.mouse.up();
    await page.getByTestId('paint-tool-fill').click();
    await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.5);

    // Layers: add up to the four-layer cap, then delete one.
    await page.getByTestId('paint-layer-add').click();
    await page.getByTestId('paint-layer-add').click();
    await page.getByTestId('paint-layer-add').click();
    await expect(app.locator('.paint__layer')).toHaveCount(4);
    await expect(page.getByTestId('paint-message')).toContainText('Layer 4 added.');
    await page.getByTestId('paint-layer-add').click();
    await expect(page.getByTestId('paint-message')).toHaveText('Paint supports up to four layers.');
    await expect(app.locator('.paint__layer')).toHaveCount(4);
    await app.getByRole('button', { name: 'Delete Layer 4' }).click();
    await expect(app.locator('.paint__layer')).toHaveCount(3);
    await expect(page.getByTestId('paint-message')).toHaveText('Layer removed.');

    // Clear layer is undoable.
    await page.getByTestId('paint-clear').click();
    await expect(page.getByTestId('paint-message')).toContainText('Cleared the active layer');
    await expect(page.getByTestId('paint-undo')).toBeEnabled();

    // Save to Pictures creates a PNG that Photos can see.
    await page.getByTestId('paint-save').click();
    await expect(page.getByTestId('paint-message')).toContainText(/Saved painting-.+\.png to Pictures\./);
    await expect(page.getByTestId('notifications-badge')).toHaveText('3');
    await openApp(page, 'photos');
    await expect(page.locator('[data-testid^="photos-item-"]')).toHaveCount(1);
  });
});
