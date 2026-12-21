import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APPS } from '../src/config/apps';
import { createDefaultPersistedState, sanitizeSettings, STORAGE_KEY, parsePersistedState, resetSaveErrorForTests } from '../src/lib/storage';
import { getNodeByPath, getTrashedNodes } from '../src/lib/vfs';
import { buildPersistedState, getPersistedSnapshot, useOS } from '../src/store/useOS';

const AREA = { width: 1440, height: 764 };
const NARROW = { width: 390, height: 700 };

const store = () => useOS.getState();
const windowOf = (appId: string) => store().windows.find((entry) => entry.id === appId);
const saved = () => JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Record<string, unknown>;

function resetStore() {
  const fresh = createDefaultPersistedState();
  useOS.setState({
    settings: fresh.settings,
    fs: fresh.fs,
    notifications: fresh.notifications,
    snakeScores: fresh.snakeScores,
    favorites: [],
    tasks: [],
    windows: [],
    activeWindowId: null,
    nextZ: 10,
    persistenceError: null,
  });
  localStorage.clear();
  resetSaveErrorForTests();
}

beforeEach(() => {
  resetStore();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('window snapping and cycling', () => {
  it('snaps to half of the work area and remembers the previous rect across snaps', () => {
    store().openApp('files', { area: AREA });
    const original = windowOf('files')!;
    const originalRect = { x: original.x, y: original.y, width: original.width, height: original.height };

    store().snapWindow('files', 'left', AREA);
    let win = windowOf('files')!;
    expect(win).toMatchObject({ x: 0, y: 0, width: 720, height: 764, snapped: 'left', maximized: false, minimized: false });
    expect(store().activeWindowId).toBe('files');
    expect(win.restoreRect).toEqual(originalRect);

    store().snapWindow('files', 'right', AREA);
    win = windowOf('files')!;
    expect(win).toMatchObject({ x: 720, y: 0, width: 720, height: 764, snapped: 'right' });
    expect(win.restoreRect).toEqual(originalRect);

    store().moveWindow('files', 100, 120, AREA);
    win = windowOf('files')!;
    expect(win).toMatchObject({ x: 100, y: 0, snapped: null });
    expect(win.restoreRect).toBeUndefined();
  });

  it('fills the whole work area when it is too narrow to split', () => {
    store().openApp('files', { area: AREA });
    store().snapWindow('files', 'left', NARROW);
    expect(windowOf('files')).toMatchObject({ x: 0, y: 0, width: 390, height: 700, snapped: 'left' });
  });

  it('ignores snapping for closed windows and un-snaps when resized', () => {
    store().snapWindow('files', 'left', AREA);
    expect(store().windows).toEqual([]);

    store().openApp('files', { area: AREA });
    store().snapWindow('files', 'left', AREA);
    store().resizeWindow('files', { x: 10, y: 20, width: 500, height: 400 }, AREA);
    expect(windowOf('files')).toMatchObject({ x: 10, y: 20, snapped: null });
    expect(windowOf('files')!.restoreRect).toBeUndefined();
  });

  it('cycles focus through visible windows and skips minimized ones', () => {
    store().openApp('files', { area: AREA });
    store().openApp('terminal', { area: AREA });
    store().openApp('calculator', { area: AREA });
    expect(store().activeWindowId).toBe('calculator');

    store().cycleWindows();
    expect(store().activeWindowId).toBe('terminal');
    store().cycleWindows();
    expect(store().activeWindowId).toBe('calculator');

    store().minimizeWindow('files');
    store().minimizeWindow('terminal');
    // Only calculator is visible, so there is nothing to cycle to.
    store().cycleWindows();
    expect(store().activeWindowId).toBe('calculator');
  });
});

describe('openSettings', () => {
  it('opens Settings with the requested section and focuses it', () => {
    store().openSettings('backup');
    const win = windowOf('settings')!;
    expect(win.launchData).toMatchObject({ kind: 'settings', section: 'backup' });
    expect(store().activeWindowId).toBe('settings');
    store().openApp('files', { area: AREA });
    store().openSettings('storage');
    expect(store().activeWindowId).toBe('settings');
    expect(windowOf('settings')!.launchData).toMatchObject({ kind: 'settings', section: 'storage' });
  });
});

describe('FoundyFS store actions', () => {
  it('trashes, restores and deletes items', () => {
    store().fsTrashNode('file-ideas');
    expect(getNodeByPath(store().fs, '/home/foundy/Documents/Ideas.txt')).toBeUndefined();
    expect(getTrashedNodes(store().fs).map((node) => node.id)).toEqual(['file-ideas']);
    expect(saved().fs).toBeDefined();

    const restored = store().fsRestoreFromTrash('file-ideas');
    expect(restored.name).toBe('Ideas.txt');
    expect(getNodeByPath(store().fs, '/home/foundy/Documents/Ideas.txt')?.id).toBe('file-ideas');

    store().fsTrashNode('file-ideas');
    store().fsDeleteTrashed('file-ideas');
    expect(store().fs.nodes['file-ideas']).toBeUndefined();
    expect(getTrashedNodes(store().fs)).toEqual([]);
  });

  it('empties the trash and reports how many items were removed', () => {
    expect(store().fsEmptyTrash()).toBe(0);
    store().fsTrashNode('file-ideas');
    store().fsTrashNode('projects');
    expect(store().fsEmptyTrash()).toBe(2);
    expect(store().fs.nodes['projects']).toBeUndefined();
    expect(store().fs.nodes['file-hello']).toBeUndefined();
    expect(store().fs.nodes['file-welcome']).toBeDefined();
    expect(getTrashedNodes(store().fs)).toEqual([]);
  });

  it('copies, moves and duplicates nodes', () => {
    const copy = store().fsCopyNode('file-hello', 'documents');
    expect(copy.parentId).toBe('documents');
    expect(getNodeByPath(store().fs, `/home/foundy/Documents/${copy.name}`)?.id).toBe(copy.id);

    const duplicate = store().fsDuplicateNode('file-hello');
    expect(duplicate.name).toBe('hello (2).txt');

    const moved = store().fsMoveNode('file-hello', 'desktop', { name: 'moved.txt' });
    expect(moved).toMatchObject({ parentId: 'desktop', name: 'moved.txt' });
    expect(getNodeByPath(store().fs, '/home/foundy/Desktop/moved.txt')?.id).toBe('file-hello');
    expect(() => store().fsMoveNode('file-welcome', 'desktop', { name: 'moved.txt' })).toThrow('already exists');
  });

  it('toggles favorites only for active nodes', () => {
    store().fsToggleFavorite('file-welcome');
    expect(store().favorites).toEqual(['file-welcome']);
    expect(getPersistedSnapshot(store()).favorites).toEqual(['file-welcome']);
    expect(saved().favorites).toEqual(['file-welcome']);

    store().fsToggleFavorite('file-welcome');
    expect(store().favorites).toEqual([]);
    expect(getPersistedSnapshot(store()).favorites).toBeUndefined();

    store().fsToggleFavorite('root');
    store().fsToggleFavorite('missing');
    store().fsTrashNode('file-ideas');
    store().fsToggleFavorite('file-ideas');
    expect(store().favorites).toEqual([]);
  });
});

describe('tasks', () => {
  it('adds tasks with defaults and trims input', () => {
    const task = store().addTask({ title: '  Ship 2.0  ' });
    expect(task).toMatchObject({
      title: 'Ship 2.0',
      done: false,
      priority: 'medium',
      category: 'General',
      dueDate: null,
    });
    expect(task.id).toMatch(/^task-/);
    expect(store().tasks).toHaveLength(1);

    const detailed = store().addTask({ title: 'Fix bug', priority: 'high', category: '  Dev  ', dueDate: '2026-08-01' });
    expect(detailed).toMatchObject({ priority: 'high', category: 'Dev', dueDate: '2026-08-01' });
    expect(store().tasks.map((item) => item.title)).toEqual(['Fix bug', 'Ship 2.0']);

    const badDate = store().addTask({ title: 'Someday', dueDate: 'tomorrow' });
    expect(badDate.dueDate).toBeNull();
    expect(store().addTask({ title: 'Long' }).title.length).toBeLessThanOrEqual(200);
  });

  it('rejects empty titles and caps the list', () => {
    expect(() => store().addTask({ title: '   ' })).toThrow('Task title cannot be empty.');
    for (let index = 0; index < 500; index += 1) store().addTask({ title: `Task ${index}` });
    expect(store().tasks).toHaveLength(500);
    expect(() => store().addTask({ title: 'Overflow' })).toThrow('up to 500 tasks');
  });

  it('toggles, updates and deletes tasks', () => {
    const first = store().addTask({ title: 'First', category: 'Home' });
    const second = store().addTask({ title: 'Second', priority: 'low' });

    store().toggleTask(first.id);
    expect(store().tasks.find((task) => task.id === first.id)).toMatchObject({ done: true });
    store().toggleTask(first.id);
    expect(store().tasks.find((task) => task.id === first.id)).toMatchObject({ done: false });

    store().updateTask(second.id, { title: '  ', category: '   ', dueDate: 'bad-date', priority: 'high' });
    expect(store().tasks.find((task) => task.id === second.id)).toMatchObject({
      title: 'Second',
      category: 'General',
      dueDate: null,
      priority: 'high',
    });
    store().updateTask(second.id, { title: 'Renamed', dueDate: '2026-09-09', category: 'Work' });
    expect(store().tasks.find((task) => task.id === second.id)).toMatchObject({
      title: 'Renamed',
      dueDate: '2026-09-09',
      category: 'Work',
    });

    store().deleteTask(first.id);
    expect(store().tasks.map((task) => task.title)).toEqual(['Renamed']);
  });

  it('clears completed tasks and returns the count', () => {
    const a = store().addTask({ title: 'A' });
    const b = store().addTask({ title: 'B' });
    expect(store().clearCompletedTasks()).toBe(0);
    store().toggleTask(a.id);
    store().toggleTask(b.id);
    store().toggleTask(b.id);
    expect(store().clearCompletedTasks()).toBe(1);
    expect(store().tasks.map((task) => task.title)).toEqual(['B']);
  });

  it('persists tasks only when the list is not empty', () => {
    const fresh = getPersistedSnapshot(store());
    expect(Object.keys(fresh).sort()).toEqual(['fs', 'notifications', 'settings', 'snakeScores', 'version']);
    store().addTask({ title: 'Persisted task', priority: 'high' });
    expect(saved().tasks).toHaveLength(1);
    expect((saved().tasks as Array<{ title: string }>)[0].title).toBe('Persisted task');
  });
});

describe('notification preferences', () => {
  it('suppresses new notifications in Do Not Disturb mode', () => {
    const before = store().notifications.length;
    store().updateSettings({ doNotDisturb: true });
    expect(saved().settings).toMatchObject({ doNotDisturb: true });
    store().notify({ title: 'Muted', body: 'Should not appear' });
    expect(store().notifications).toHaveLength(before);

    store().updateSettings({ doNotDisturb: false });
    expect(getPersistedSnapshot(store()).settings.doNotDisturb).toBeUndefined();
    store().notify({ title: 'Audible', body: 'Should appear', appId: 'terminal' });
    expect(store().notifications[0]).toMatchObject({ title: 'Audible', body: 'Should appear', appId: 'terminal' });
    expect(store().notifications).toHaveLength(before + 1);
  });
});

describe('session persistence and import', () => {
  it('omits the session slice until session restore is enabled', () => {
    store().openApp('files', { area: AREA });
    expect(getPersistedSnapshot(store()).session).toBeUndefined();
    expect(saved()).toBeNull();

    store().updateSettings({ sessionRestore: true });
    const session = getPersistedSnapshot(store()).session;
    expect(session).toHaveLength(1);
    expect(session![0]).toMatchObject({ appId: 'files', width: windowOf('files')!.width, height: windowOf('files')!.height });
    expect(saved().session).toHaveLength(1);
  });

  it('imports a validated backup snapshot and filters stale favorites', () => {
    const fresh = createDefaultPersistedState();
    const imported = {
      ...fresh,
      settings: { ...fresh.settings, theme: 'light' as const, accent: 'teal' as const },
      favorites: ['file-hello', 'ghost-node', 'root'],
      tasks: [
        {
          id: 'task-imported',
          title: 'Imported task',
          done: true,
          priority: 'low' as const,
          category: 'General',
          dueDate: null,
          createdAt: 5,
        },
      ],
    };
    store().importPersistedState({ ...imported, settings: { ...imported.settings, sessionRestore: true } });
    expect(store().settings).toMatchObject({ theme: 'light', accent: 'teal' });
    expect(store().favorites).toEqual(['file-hello']);
    expect(store().tasks).toEqual(imported.tasks);
    expect(store().persistenceError).toBeNull();
    expect(saved().favorites).toEqual(['file-hello']);
    expect((saved().tasks as Array<{ id: string }>)[0].id).toBe('task-imported');
  });

  it('keeps the persisted key set stable for old snapshots', () => {
    const fresh = createDefaultPersistedState();
    expect(Object.keys(fresh).sort()).toEqual(['fs', 'notifications', 'settings', 'snakeScores', 'version']);
    const snapshot = buildPersistedState({
      settings: fresh.settings,
      fs: fresh.fs,
      notifications: fresh.notifications,
      snakeScores: fresh.snakeScores,
      favorites: [],
      tasks: [],
      windows: [],
    });
    expect(Object.keys(snapshot).sort()).toEqual(['fs', 'notifications', 'settings', 'snakeScores', 'version']);
  });

  it('rehydrates a saved window session inside the work area', async () => {
    const fresh = createDefaultPersistedState();
    const payload = {
      ...fresh,
      settings: { ...fresh.settings, sessionRestore: true },
      session: [
        { appId: 'files', x: 5000, y: 5000, width: 300, height: 200, minimized: false, maximized: false, snapped: 'left', restoreRect: { x: 5000, y: 5000, width: 800, height: 500 } },
        { appId: 'calculator', x: 10, y: 10, width: 100, height: 100, minimized: true, maximized: true },
        { appId: 'not-an-app', x: 0, y: 0, width: 100, height: 100, minimized: false, maximized: false },
      ],
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    vi.resetModules();
    const reloaded = await import('../src/store/useOS');
    const state = reloaded.useOS.getState();
    expect(state.windows.map((window) => window.id)).toEqual(['files', 'calculator']);

    const files = state.windows[0];
    expect(files).toMatchObject({ snapped: 'left', minimized: false, maximized: false });
    expect(files.x).toBeGreaterThanOrEqual(0);
    expect(files.x + files.width).toBeLessThanOrEqual(window.innerWidth);
    expect(files.width).toBe(Math.min(APPS.files.minSize.width, window.innerWidth));
    expect(files.restoreRect).toBeDefined();

    const calculator = state.windows[1];
    expect(calculator).toMatchObject({ minimized: true, maximized: true, x: 0, y: 0 });
    expect(calculator.width).toBeLessThanOrEqual(window.innerWidth);
    // The minimized window is not the active one.
    expect(state.activeWindowId).toBe('files');
    localStorage.clear();
  });
});

describe('save error reporting', () => {
  it('reports a full storage quota and clears it after the next successful save', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const quotaError = new Error('Quota exceeded');
    quotaError.name = 'QuotaExceededError';
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
      throw quotaError;
    });
    store().updateSettings({ theme: 'light' });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(store().persistenceError).toContain('Browser storage is full');
    expect(getPersistedSnapshot(store()).settings.theme).toBe('light');

    store().updateSettings({ theme: 'dark' });
    expect(store().persistenceError).toBeNull();
    expect(saved().settings).toMatchObject({ theme: 'dark' });
    expect(warn).toHaveBeenCalled();
  });

  it('reports unavailable storage for other errors', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
      throw new Error('SecurityError');
    });
    store().updateSettings({ accent: 'teal' });
    expect(store().persistenceError).toContain('storage is unavailable');
    expect(warn).toHaveBeenCalled();
  });
});

describe('new settings sanitisation', () => {
  it('keeps valid optional settings and clamps or drops invalid ones', () => {
    const settings = sanitizeSettings({
      theme: 'light',
      wallpaper: 'custom',
      customWallpaper: 'data:image/png;base64,AAAA',
      accent: 'orange',
      reduceMotion: false,
      highContrast: false,
      largeText: false,
      interfaceScale: 500,
      customAccent: '#AbCdEf',
      dockSize: 'large',
      sessionRestore: true,
      doNotDisturb: true,
    });
    expect(settings).toMatchObject({
      wallpaper: 'custom',
      customWallpaper: 'data:image/png;base64,AAAA',
      interfaceScale: 125,
      customAccent: '#abcdef',
      dockSize: 'large',
      sessionRestore: true,
      doNotDisturb: true,
    });
  });

  it('drops a custom wallpaper without data and defaults invalid option values', () => {
    const settings = sanitizeSettings({
      theme: 'light',
      wallpaper: 'custom',
      accent: 'teal',
      reduceMotion: false,
      highContrast: false,
      largeText: false,
      interfaceScale: 100,
      customAccent: 'red',
      dockSize: 'medium',
      sessionRestore: 'yes',
      doNotDisturb: 1,
      customWallpaper: 'https://example.com/wall.png',
    });
    expect(settings).toEqual({
      theme: 'light',
      wallpaper: 'aurora',
      accent: 'teal',
      reduceMotion: false,
      highContrast: false,
      largeText: false,
      reduceTransparency: false,
    });
  });

  it('parses optional slices and ignores invalid entries', () => {
    const fresh = createDefaultPersistedState();
    const parsed = parsePersistedState(
      JSON.stringify({
        ...fresh,
        settings: { ...fresh.settings, sessionRestore: true },
        favorites: ['file-hello', 'file-hello', '', 5],
        tasks: [{ id: 't1', title: 'Keep', priority: 'high' }, { id: 't2', title: '   ' }, 'bad'],
        session: [
          { appId: 'files', x: 1, y: 2, width: 300, height: 200, minimized: false, maximized: false },
          { appId: 'files', x: 5, y: 5, width: 300, height: 200, minimized: false, maximized: false },
          { appId: 'terminal', x: 'a', y: 0, width: 300, height: 200 },
        ],
      }),
    );
    expect(parsed.favorites).toEqual(['file-hello']);
    expect(parsed.tasks).toEqual([
      { id: 't1', title: 'Keep', done: false, priority: 'high', category: 'General', dueDate: null, createdAt: 0 },
    ]);
    expect(parsed.session).toHaveLength(1);
    expect(parsed.session![0].appId).toBe('files');
  });
});
