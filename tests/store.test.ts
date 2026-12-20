import { beforeEach, describe, expect, it, vi } from 'vitest';
import { APPS } from '../src/config/apps';
import { DEFAULT_SETTINGS } from '../src/lib/defaultData';
import { STORAGE_KEY, createDefaultPersistedState } from '../src/lib/storage';
import { FileSystemError, getChildren, getNodeByPath } from '../src/lib/vfs';
import { useOS } from '../src/store/useOS';

const AREA = { width: 1440, height: 764 };

const store = () => useOS.getState();
const windowOf = (appId: string) => store().windows.find((entry) => entry.id === appId);

function resetStore() {
  const fresh = createDefaultPersistedState();
  useOS.setState({
    settings: fresh.settings,
    fs: fresh.fs,
    notifications: fresh.notifications,
    snakeScores: fresh.snakeScores,
    windows: [],
    activeWindowId: null,
    nextZ: 10,
  });
  localStorage.clear();
}

beforeEach(() => {
  resetStore();
});

describe('openApp', () => {
  it('opens a window sized and placed inside the work area', () => {
    store().openApp('files', { area: AREA });
    const win = windowOf('files')!;
    expect(win).toMatchObject({ id: 'files', appId: 'files', minimized: false, maximized: false, z: 10 });
    expect(win.width).toBe(APPS.files.defaultSize.width);
    expect(win.height).toBe(APPS.files.defaultSize.height);
    expect(win.x).toBeGreaterThanOrEqual(0);
    expect(win.y).toBeGreaterThanOrEqual(0);
    expect(win.x + win.width).toBeLessThanOrEqual(AREA.width);
    expect(win.y + win.height).toBeLessThanOrEqual(AREA.height);
    expect(store().activeWindowId).toBe('files');
    expect(store().nextZ).toBe(11);
  });

  it('stacks additional windows on top as they open', () => {
    store().openApp('files', { area: AREA });
    store().openApp('calculator', { area: AREA });
    store().openApp('terminal', { area: AREA });
    expect(store().windows.map((win) => win.id)).toEqual(['files', 'calculator', 'terminal']);
    expect(store().windows.map((win) => win.z)).toEqual([10, 11, 12]);
    expect(store().activeWindowId).toBe('terminal');
    expect(store().nextZ).toBe(13);
  });

  it('focuses and raises an existing window instead of opening a duplicate', () => {
    store().openApp('files', { area: AREA });
    store().openApp('terminal', { area: AREA });
    store().openApp('files', { area: AREA });
    expect(store().windows).toHaveLength(2);
    expect(store().activeWindowId).toBe('files');
    expect(windowOf('files')!.z).toBe(12);
    expect(windowOf('terminal')!.z).toBe(11);
    expect(store().nextZ).toBe(13);
  });

  it('restores and focuses an existing minimized window', () => {
    store().openApp('files', { area: AREA });
    store().openApp('terminal', { area: AREA });
    store().minimizeWindow('files');
    expect(windowOf('files')!.minimized).toBe(true);
    store().openApp('files', { area: AREA });
    expect(windowOf('files')!.minimized).toBe(false);
    expect(store().activeWindowId).toBe('files');
  });

  it('passes launch data through to an existing window', () => {
    store().openApp('editor', { area: AREA });
    store().openFileInEditor('file-hello');
    const launch = windowOf('editor')!.launchData;
    expect(launch).toMatchObject({ kind: 'editor', fileId: 'file-hello' });
    expect(typeof launch!.requestId).toBe('number');
  });

  it('keeps windows tiled inside narrow work areas', () => {
    for (const appId of Object.keys(APPS) as Array<keyof typeof APPS>) {
      resetStore();
      store().openApp(appId, { area: { width: 320, height: 300 } });
      const win = windowOf(appId)!;
      expect(win.x).toBeGreaterThanOrEqual(0);
      expect(win.y).toBeGreaterThanOrEqual(0);
      expect(win.x + win.width).toBeLessThanOrEqual(320);
      expect(win.y + win.height).toBeLessThanOrEqual(300);
      expect(win.width).toBeLessThanOrEqual(APPS[appId].defaultSize.width);
    }
  });

  it('cascades each new window by a small offset from the centre', () => {
    const order = ['files', 'monitor', 'terminal', 'calculator', 'settings', 'snake'] as const;
    order.forEach((appId) => store().openApp(appId, { area: AREA }));
    order.forEach((appId, index) => {
      const definition = APPS[appId];
      const cascade = (index % 5) * 26;
      const clampTo = (value: number, max: number) => Math.min(Math.max(value, 0), max);
      const expectedX = clampTo(
        Math.round((AREA.width - definition.defaultSize.width) / 2 + cascade - 52),
        AREA.width - definition.defaultSize.width,
      );
      const expectedY = clampTo(
        Math.round((AREA.height - definition.defaultSize.height) / 2 + cascade - 44),
        AREA.height - definition.defaultSize.height,
      );
      expect(windowOf(appId)).toMatchObject({ x: expectedX, y: expectedY });
    });
    // The fifth and sixth windows reuse the first two cascade offsets.
    const snakeOffset = windowOf('snake')!.x - Math.round((AREA.width - APPS.snake.defaultSize.width) / 2 - 52);
    const filesOffset = windowOf('files')!.x - Math.round((AREA.width - APPS.files.defaultSize.width) / 2 - 52);
    expect(snakeOffset).toBe(0);
    expect(filesOffset).toBe(0);
    // The sixth window's preferred y would be negative, so it is pinned to the top edge.
    expect(windowOf('snake')!.y).toBe(0);
  });
});

describe('focus, minimize and close', () => {
  beforeEach(() => {
    store().openApp('files', { area: AREA });
    store().openApp('terminal', { area: AREA });
    store().openApp('calculator', { area: AREA });
  });

  it('raises a focused window to the top of the z-order', () => {
    store().focusWindow('files');
    expect(store().activeWindowId).toBe('files');
    expect(windowOf('files')!.z).toBe(13);
    expect(store().nextZ).toBe(14);
  });

  it('does not re-stack the window that is already active', () => {
    const before = store().nextZ;
    store().focusWindow('calculator');
    expect(store().nextZ).toBe(before);
    expect(windowOf('calculator')!.z).toBe(12);
  });

  it('ignores focus requests for unknown windows', () => {
    const before = store();
    store().focusWindow('settings');
    expect(store().windows).toBe(before.windows);
    expect(store().activeWindowId).toBe('calculator');
  });

  it('minimizes the active window and activates the next visible one', () => {
    store().minimizeWindow('calculator');
    expect(windowOf('calculator')!.minimized).toBe(true);
    expect(windowOf('calculator')!.z).toBe(12);
    expect(store().activeWindowId).toBe('terminal');
    expect(store().windows).toHaveLength(3);
  });

  it('keeps the active window when another window is minimized', () => {
    store().minimizeWindow('files');
    expect(store().activeWindowId).toBe('calculator');
  });

  it('clears the active window when everything is minimized', () => {
    store().minimizeWindow('calculator');
    store().minimizeWindow('terminal');
    store().minimizeWindow('files');
    expect(store().activeWindowId).toBeNull();
    expect(store().windows.every((win) => win.minimized)).toBe(true);
  });

  it('restores and focuses a minimized window', () => {
    store().minimizeWindow('files');
    store().focusWindow('files');
    expect(windowOf('files')!.minimized).toBe(false);
    expect(store().activeWindowId).toBe('files');
    expect(windowOf('files')!.z).toBe(13);
  });

  it('closes the active window and activates the top remaining window', () => {
    store().closeWindow('calculator');
    expect(windowOf('calculator')).toBeUndefined();
    expect(store().activeWindowId).toBe('terminal');
    expect(store().windows).toHaveLength(2);
  });

  it('keeps the active window when closing an inactive one', () => {
    store().closeWindow('files');
    expect(store().activeWindowId).toBe('calculator');
  });

  it('picks the highest visible window when the top one is minimized and active is closed', () => {
    store().minimizeWindow('terminal');
    store().closeWindow('calculator');
    expect(store().activeWindowId).toBe('files');
  });

  it('resets the active window after closing the last window', () => {
    store().closeWindow('calculator');
    store().closeWindow('terminal');
    store().closeWindow('files');
    expect(store().windows).toEqual([]);
    expect(store().activeWindowId).toBeNull();
  });

  it('ignores closing an unknown window', () => {
    const before = store().windows;
    store().closeWindow('snake');
    expect(store().windows).toBe(before);
  });

  it('minimizeAll hides every window', () => {
    store().minimizeAll();
    expect(store().windows.every((win) => win.minimized)).toBe(true);
    expect(store().activeWindowId).toBeNull();
  });
});

describe('move and resize', () => {
  beforeEach(() => {
    store().openApp('files', { area: AREA });
  });

  it('moves a window and rounds fractional coordinates', () => {
    store().moveWindow('files', 100.4, 60.6, AREA);
    expect(windowOf('files')).toMatchObject({ x: 100, y: 61 });
  });

  it('clamps moves so the window always stays inside the work area', () => {
    store().moveWindow('files', -500, -500, AREA);
    expect(windowOf('files')).toMatchObject({ x: 0, y: 0 });
    store().moveWindow('files', 5000, 5000, AREA);
    expect(windowOf('files')).toMatchObject({ x: AREA.width - 980, y: AREA.height - 620 });
  });

  it('does not move a minimized window', () => {
    store().moveWindow('files', 40, 40, AREA);
    store().minimizeWindow('files');
    store().moveWindow('files', 200, 200, AREA);
    expect(windowOf('files')).toMatchObject({ x: 40, y: 40 });
  });

  it('resizes a window within the app min size and the work area', () => {
    store().resizeWindow('files', { x: 120, y: 40, width: 700, height: 500 }, AREA);
    expect(windowOf('files')).toMatchObject({ x: 120, y: 40, width: 700, height: 500 });

    store().resizeWindow('files', { x: 120, y: 40, width: 100, height: 100 }, AREA);
    expect(windowOf('files')).toMatchObject({
      x: 120,
      y: 40,
      width: APPS.files.minSize.width,
      height: APPS.files.minSize.height,
    });
  });

  it('clamps resize results that overflow the work area', () => {
    store().resizeWindow('files', { x: 1100, y: 600, width: 2000, height: 2000 }, AREA);
    const win = windowOf('files')!;
    expect(win).toMatchObject({ x: 0, y: 0, width: AREA.width, height: AREA.height });
  });

  it('keeps resized windows inside a smaller work area', () => {
    store().resizeWindow('files', { x: -30, y: -10, width: 2000, height: 2000 }, { width: 700, height: 500 });
    expect(windowOf('files')).toMatchObject({ x: 0, y: 0, width: 700, height: 500 });
  });

  it('does not resize maximized or minimized windows', () => {
    store().toggleMaximize('files', AREA);
    store().resizeWindow('files', { x: 10, y: 10, width: 600, height: 450 }, AREA);
    expect(windowOf('files')).toMatchObject({ x: 0, y: 0, width: AREA.width, height: AREA.height });

    store().toggleMaximize('files', AREA);
    store().minimizeWindow('files');
    store().resizeWindow('files', { x: 10, y: 10, width: 600, height: 450 }, AREA);
    expect(windowOf('files')!.width).toBe(980);
  });
});

describe('maximize and work-area sync', () => {
  it('maximizes to the work area and restores the previous rectangle', () => {
    store().openApp('files', { area: AREA });
    const before = { ...windowOf('files')! };
    store().toggleMaximize('files', AREA);
    const max = windowOf('files')!;
    expect(max).toMatchObject({ x: 0, y: 0, width: AREA.width, height: AREA.height, maximized: true });
    expect(max.restoreRect).toEqual({ x: before.x, y: before.y, width: before.width, height: before.height });
    expect(max.minimized).toBe(false);
    expect(store().activeWindowId).toBe('files');

    store().toggleMaximize('files', AREA);
    const restored = windowOf('files')!;
    expect(restored).toMatchObject({ x: before.x, y: before.y, width: before.width, height: before.height });
    expect(restored.maximized).toBe(false);
    expect(restored.restoreRect).toBeUndefined();
  });

  it('focuses and raises the window when toggling maximize', () => {
    store().openApp('files', { area: AREA });
    store().openApp('terminal', { area: AREA });
    store().toggleMaximize('files', AREA);
    expect(store().activeWindowId).toBe('files');
    expect(windowOf('files')!.z).toBe(12);
  });

  it('maximizing from minimized restores visibility', () => {
    store().openApp('files', { area: AREA });
    store().minimizeWindow('files');
    store().toggleMaximize('files', AREA);
    expect(windowOf('files')).toMatchObject({ minimized: false, maximized: true });
    expect(store().activeWindowId).toBe('files');
  });

  it('fits a saved restore rectangle into a smaller area', () => {
    store().openApp('files', { area: AREA });
    store().moveWindow('files', 400, 100, AREA);
    store().toggleMaximize('files', AREA);
    store().toggleMaximize('files', { width: 800, height: 500 });
    const win = windowOf('files')!;
    expect(win.maximized).toBe(false);
    expect(win.x).toBeGreaterThanOrEqual(0);
    expect(win.y).toBeGreaterThanOrEqual(0);
    expect(win.x + win.width).toBeLessThanOrEqual(800);
    expect(win.y + win.height).toBeLessThanOrEqual(500);
  });

  it('syncWorkArea snaps maximized windows and clamps the rest', () => {
    store().openApp('files', { area: AREA });
    store().openApp('terminal', { area: AREA });
    store().moveWindow('terminal', 600, 200, AREA);
    store().toggleMaximize('files', AREA);

    const smaller = { width: 700, height: 500 };
    store().syncWorkArea(smaller);
    expect(windowOf('files')).toMatchObject({ x: 0, y: 0, width: 700, height: 500, maximized: true });
    const terminal = windowOf('terminal')!;
    expect(terminal.width).toBeLessThanOrEqual(700);
    expect(terminal.height).toBeLessThanOrEqual(500);
    expect(terminal.x + terminal.width).toBeLessThanOrEqual(700);
    expect(terminal.y + terminal.height).toBeLessThanOrEqual(500);
    expect(terminal.width).toBeGreaterThanOrEqual(APPS.terminal.minSize.width);
  });

  it('does nothing when there are no windows', () => {
    const before = store().windows;
    store().syncWorkArea({ width: 500, height: 400 });
    expect(store().windows).toBe(before);
  });
});

describe('launch helpers', () => {
  it('opens files, editor and terminal with incrementing request ids', () => {
    store().openFileInEditor('file-hello');
    store().openFolderInFiles('pictures');
    store().openTerminalAt('/home/foundy/Projects');

    const editor = windowOf('editor')!.launchData!;
    const files = windowOf('files')!.launchData!;
    const terminal = windowOf('terminal')!.launchData!;
    expect(editor).toMatchObject({ kind: 'editor', fileId: 'file-hello' });
    expect(files).toMatchObject({ kind: 'files', folderId: 'pictures' });
    expect(terminal).toMatchObject({ kind: 'terminal', cwd: '/home/foundy/Projects' });
    expect(files.requestId).toBeGreaterThan(editor.requestId);
    expect(terminal.requestId).toBeGreaterThan(files.requestId);
    expect(store().activeWindowId).toBe('terminal');
  });

  it('keeps the previous launch data when an app is opened from the dock', () => {
    store().openFileInEditor('file-hello');
    store().openApp('editor', { area: AREA });
    expect(windowOf('editor')!.launchData).toMatchObject({ kind: 'editor', fileId: 'file-hello' });
  });
});

describe('settings actions', () => {
  it('merges patches and resets to defaults', () => {
    store().updateSettings({ theme: 'light', accent: 'rose' });
    expect(store().settings).toEqual({ ...DEFAULT_SETTINGS, theme: 'light', accent: 'rose' });
    store().resetSettings();
    expect(store().settings).toEqual(DEFAULT_SETTINGS);
    expect(store().settings).not.toBe(DEFAULT_SETTINGS);
  });

  it('persists settings changes immediately', () => {
    store().updateSettings({ wallpaper: 'ocean' });
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY)!);
    expect(saved.version).toBe(1);
    expect(saved.settings.wallpaper).toBe('ocean');
  });
});

describe('filesystem actions', () => {
  it('creates, renames, writes and deletes nodes through the store', () => {
    const folder = store().fsCreateFolder('user', 'Archive');
    expect(getNodeByPath(store().fs, '/home/foundy/Archive')?.id).toBe(folder.id);

    const file = store().fsCreateFile(folder.id, 'notes.txt', 'first');
    expect(getNodeByPath(store().fs, '/home/foundy/Archive/notes.txt')?.content).toBe('first');

    store().fsWriteFile(file.id, 'second');
    expect(store().fs.nodes[file.id].content).toBe('second');

    store().fsRenameNode(file.id, 'final.txt');
    expect(store().fs.nodes[file.id].name).toBe('final.txt');
    expect(getNodeByPath(store().fs, '/home/foundy/Archive/final.txt')?.id).toBe(file.id);

    store().fsDeleteNode(folder.id);
    expect(getNodeByPath(store().fs, '/home/foundy/Archive')).toBeUndefined();
    expect(store().fs.nodes[file.id]).toBeUndefined();
    expect(getChildren(store().fs, 'user').map((node) => node.name)).not.toContain('Archive');
  });

  it('throws FileSystemError on invalid operations and leaves state untouched', () => {
    const before = store().fs;
    expect(() => store().fsCreateFolder('user', 'Documents')).toThrow(FileSystemError);
    expect(() => store().fsCreateFile('missing', 'x.txt')).toThrow(FileSystemError);
    expect(() => store().fsRenameNode('file-ideas', 'Getting Started.txt')).toThrow(FileSystemError);
    expect(() => store().fsDeleteNode('root')).toThrow(FileSystemError);
    expect(() => store().fsWriteFile('documents', 'text')).toThrow(FileSystemError);
    expect(store().fs).toBe(before);
  });

  it('persists filesystem changes', () => {
    const folder = store().fsCreateFolder('desktop', 'Saved');
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY)!);
    expect(saved.fs.nodes[folder.id]).toMatchObject({ name: 'Saved', parentId: 'desktop' });
    expect(getNodeByPath(saved.fs, '/home/foundy/Desktop/Saved')?.id).toBe(folder.id);
  });
});

describe('notifications', () => {
  it('prepends new unread notifications', () => {
    const before = store().notifications.length;
    store().notify({ title: 'Saved', body: 'Your file was saved.', appId: 'editor' });
    const [note] = store().notifications;
    expect(store().notifications).toHaveLength(before + 1);
    expect(note).toMatchObject({ title: 'Saved', body: 'Your file was saved.', appId: 'editor', read: false });
    expect(note.id).toMatch(/^note-/);
    expect(note.createdAt).toBeLessThanOrEqual(Date.now());
  });

  it('caps the list at 40 entries, keeping the newest', () => {
    for (let index = 0; index < 45; index += 1) {
      store().notify({ title: `Note ${index}`, body: 'Body' });
    }
    expect(store().notifications).toHaveLength(40);
    expect(store().notifications[0].title).toBe('Note 44');
    expect(store().notifications.some((note) => note.title === 'Note 4')).toBe(false);
  });

  it('marks one, marks all and clears notifications', () => {
    store().notify({ title: 'One', body: 'Body' });
    store().notify({ title: 'Two', body: 'Body' });
    const [first, second] = store().notifications;

    store().markNotificationRead(first.id);
    expect(store().notifications.find((note) => note.id === first.id)!.read).toBe(true);
    expect(store().notifications.find((note) => note.id === second.id)!.read).toBe(false);

    store().markNotificationRead('missing-id');
    expect(store().notifications.filter((note) => note.read)).toHaveLength(1);

    store().markAllNotificationsRead();
    expect(store().notifications.every((note) => note.read)).toBe(true);

    store().clearNotifications();
    expect(store().notifications).toEqual([]);
  });

  it('persists notification changes', () => {
    store().notify({ title: 'Persisted', body: 'Yes' });
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY)!);
    expect(saved.notifications[0].title).toBe('Persisted');
  });
});

describe('snake scores', () => {
  it('rejects non-positive and non-finite scores without notifying', () => {
    const before = store().notifications;
    expect(store().addSnakeScore(0)).toBe(false);
    expect(store().addSnakeScore(-3)).toBe(false);
    expect(store().addSnakeScore(Number.NaN)).toBe(false);
    expect(store().addSnakeScore(Number.POSITIVE_INFINITY)).toBe(false);
    expect(store().snakeScores).toEqual([]);
    expect(store().notifications).toBe(before);
  });

  it('saves the first score as a new high score and floors it', () => {
    expect(store().addSnakeScore(4.9)).toBe(true);
    expect(store().snakeScores).toHaveLength(1);
    expect(store().snakeScores[0]).toMatchObject({ score: 4 });
    expect(store().snakeScores[0].id).toMatch(/^score-/);
    expect(store().notifications[0]).toMatchObject({
      title: 'New Snake high score!',
      body: 'You scored 4 points and took the top spot.',
      appId: 'snake',
      read: false,
    });
  });

  it('uses singular wording for a one-point run', () => {
    store().addSnakeScore(1);
    expect(store().notifications[0].body).toBe('You scored 1 point and took the top spot.');
  });

  it('ranks scores in descending order and distinguishes best from personal bests', () => {
    expect(store().addSnakeScore(5)).toBe(true);
    expect(store().addSnakeScore(9)).toBe(true);
    expect(store().addSnakeScore(7)).toBe(true);
    expect(store().snakeScores.map((entry) => entry.score)).toEqual([9, 7, 5]);
    expect(store().notifications[0]).toMatchObject({
      title: 'Snake score saved',
      body: 'You scored 7 points — it made the top 10.',
    });
    expect(store().notifications[1].title).toBe('New Snake high score!');
    expect(store().notifications[1].body).toBe('You scored 9 points and took the top spot.');
  });

  it('treats a tied top score as saved but not as a new best', () => {
    store().addSnakeScore(6);
    store().addSnakeScore(6);
    expect(store().snakeScores.map((entry) => entry.score)).toEqual([6, 6]);
    // The newer tied run is listed first, but it did not beat the previous best.
    expect(store().snakeScores[0].date).toBeGreaterThanOrEqual(store().snakeScores[1].date);
    expect(store().notifications[0].title).toBe('Snake score saved');
  });

  it('keeps only the top 10 and ignores runs that do not qualify', () => {
    for (let score = 11; score <= 20; score += 1) {
      expect(store().addSnakeScore(score)).toBe(true);
    }
    expect(store().snakeScores.map((entry) => entry.score)).toEqual([20, 19, 18, 17, 16, 15, 14, 13, 12, 11]);

    const notificationsBefore = store().notifications.length;
    expect(store().addSnakeScore(1)).toBe(false);
    expect(store().snakeScores).toHaveLength(10);
    expect(store().snakeScores.map((entry) => entry.score)).toEqual([20, 19, 18, 17, 16, 15, 14, 13, 12, 11]);
    expect(store().notifications).toHaveLength(notificationsBefore);

    expect(store().addSnakeScore(21)).toBe(true);
    expect(store().snakeScores.map((entry) => entry.score)).toEqual([21, 20, 19, 18, 17, 16, 15, 14, 13, 12]);
  });

  it('replaces the oldest bottom score when a new run ties it', () => {
    let clock = 1_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => (clock += 1000));
    for (let score = 1; score <= 10; score += 1) {
      expect(store().addSnakeScore(score)).toBe(true);
    }
    const oldestBottom = store().snakeScores[9];
    expect(oldestBottom.score).toBe(1);
    expect(store().addSnakeScore(1)).toBe(true);
    expect(store().snakeScores).toHaveLength(10);
    expect(store().snakeScores.map((entry) => entry.score)).toEqual([10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
    expect(store().snakeScores.some((entry) => entry.id === oldestBottom.id)).toBe(false);
  });

  it('clears scores without touching notifications', () => {
    store().addSnakeScore(3);
    const notifications = store().notifications;
    store().clearSnakeScores();
    expect(store().snakeScores).toEqual([]);
    expect(store().notifications).toBe(notifications);
  });

  it('persists scores', () => {
    store().addSnakeScore(8);
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY)!);
    expect(saved.snakeScores).toHaveLength(1);
    expect(saved.snakeScores[0].score).toBe(8);
  });
});

describe('persistence boundary', () => {
  it('does not write to storage for window management changes', () => {
    store().openApp('files', { area: AREA });
    store().moveWindow('files', 100, 80, AREA);
    store().toggleMaximize('files', AREA);
    store().openApp('terminal', { area: AREA });
    store().minimizeWindow('terminal');
    store().closeWindow('files');
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('writes only durable slices with version 1', () => {
    store().updateSettings({ theme: 'system' });
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY)!);
    expect(Object.keys(saved).sort()).toEqual(['fs', 'notifications', 'settings', 'snakeScores', 'version']);
    expect(saved.version).toBe(1);
    expect(saved.settings.theme).toBe('system');
    expect(saved.windows).toBeUndefined();
  });

  it('rehydrates state saved by an earlier session', async () => {
    const fresh = createDefaultPersistedState();
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        ...fresh,
        settings: { ...fresh.settings, theme: 'light', accent: 'teal' },
        snakeScores: [{ id: 'score-old', score: 14, date: 1 }],
      }),
    );
    // Re-import the store module so the persisted state is read at load time.
    vi.resetModules();
    const reloaded = await import('../src/store/useOS');
    expect(reloaded.useOS.getState().settings).toMatchObject({ theme: 'light', accent: 'teal' });
    expect(reloaded.useOS.getState().snakeScores).toEqual([{ id: 'score-old', score: 14, date: 1 }]);
    expect(reloaded.useOS.getState().windows).toEqual([]);
  });
});
