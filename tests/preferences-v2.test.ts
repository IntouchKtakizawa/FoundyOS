import { beforeEach, describe, expect, it } from 'vitest';
import { APP_ORDER } from '../src/config/apps';
import {
  APP_DATA_PREFIX,
  APP_DATA_SUFFIX,
  DEFAULT_PREFERENCES,
  PREFERENCES_KEY,
  SESSION_KEY,
  STORAGE_MIGRATIONS,
  STORAGE_SCHEMA_KEY,
  TRASH_KEY,
  appDataKey,
  clearAllFoundyKeys,
  clearSession,
  loadAppData,
  loadPreferences,
  loadSession,
  loadTrash,
  sanitizePreferences,
  saveAppData,
  savePreferences,
  saveSession,
  saveTrash,
} from '../src/lib/preferences';
import type { SessionSnapshot, TrashEntry } from '../src/types';

beforeEach(() => {
  localStorage.clear();
});

describe('preferences sanitising and persistence', () => {
  it('returns defaults for missing, non-object and malformed input', () => {
    for (const raw of [null, undefined, 'nope', 42, [], true]) {
      const result = sanitizePreferences(raw);
      expect(result).toEqual({ ...DEFAULT_PREFERENCES, dockApps: [...APP_ORDER] });
      // The returned defaults are a fresh copy, safe to mutate.
      result.dockApps.pop();
      expect(DEFAULT_PREFERENCES.dockApps).toHaveLength(APP_ORDER.length);
    }
  });

  it('keeps valid fields and repairs invalid ones', () => {
    const result = sanitizePreferences({
      lockOnStart: true,
      wallpaperFit: 'stretch',
      customWallpaperName: 'x'.repeat(300),
      restoreSession: 'yes',
      desktopOrder: ['welcome', 'welcome', 7, 'files', null],
      dockApps: ['files', 'files', 'not-an-app', 12],
      dockHidden: ['notes', 'ghost'],
      removedApps: ['notes', 'notes', 'ghost'],
      iconSize: 'huge',
      dockMagnify: 'no',
      notifyReminders: false,
      analyticsLocalOnly: 0,
      unknownField: 'ignored',
    });
    expect(result.lockOnStart).toBe(true);
    expect(result.wallpaperFit).toBe('cover');
    expect(result.customWallpaperName).toHaveLength(120);
    expect(result.restoreSession).toBe(false);
    expect(result.desktopOrder).toEqual(['welcome', 'files']);
    expect(result.dockApps).toEqual(['files']);
    expect(result.dockHidden).toEqual(['notes']);
    expect(result.removedApps).toEqual(['notes']); // deduplicated and limited to real apps
    expect(result.iconSize).toBe('medium');
    expect(result.dockMagnify).toBe(true);
    expect(result.notifyReminders).toBe(false);
    expect(result.analyticsLocalOnly).toBe(true);
    expect('unknownField' in result).toBe(false);
  });

  it('falls back to the full dock when every listed app is invalid', () => {
    expect(sanitizePreferences({ dockApps: ['ghost', 'nope'] }).dockApps).toEqual([...APP_ORDER]);
    expect(sanitizePreferences({ iconSize: 'large', wallpaperFit: 'contain', customWallpaper: true }).iconSize).toBe('large');
    expect(sanitizePreferences({ iconSize: 'small' }).wallpaperFit).toBe('cover');
    expect(sanitizePreferences({ wallpaperFit: 'contain' }).wallpaperFit).toBe('contain');
  });

  it('round-trips preferences and stamps the schema version', () => {
    const custom = { ...DEFAULT_PREFERENCES, lockOnStart: true, dockApps: ['files', 'notes'] as typeof DEFAULT_PREFERENCES.dockApps };
    expect(savePreferences(custom)).toBe(true);
    expect(localStorage.getItem(STORAGE_SCHEMA_KEY)).toBe('2');
    expect(loadPreferences()).toEqual(custom);
  });

  it('recovers from corrupt JSON in localStorage', () => {
    localStorage.setItem(PREFERENCES_KEY, '{not json');
    expect(loadPreferences()).toEqual({ ...DEFAULT_PREFERENCES, dockApps: [...APP_ORDER] });
    localStorage.setItem(PREFERENCES_KEY, '{"lockOnStart":true,"dockApps":"bad"}');
    const loaded = loadPreferences();
    expect(loaded.lockOnStart).toBe(true);
    expect(loaded.dockApps).toEqual([...APP_ORDER]);
  });

  it('documents the v1 → v2 migration path', () => {
    expect(STORAGE_MIGRATIONS[0]).toMatchObject({ from: 1, to: 2 });
    expect(STORAGE_MIGRATIONS[0].description).toMatch(/foundyos\.state\.v1/);
  });
});

describe('per-app data slices', () => {
  it('builds keys from the documented prefix and suffix', () => {
    expect(appDataKey('notes')).toBe(`${APP_DATA_PREFIX}notes${APP_DATA_SUFFIX}`);
    expect(appDataKey('notes')).toBe('foundyos.app.notes.v2');
  });

  it('round-trips app data and ignores corrupt or non-object slices', () => {
    expect(saveAppData({ notes: { drafts: ['a'] }, tasks: [] })).toBe(true);
    expect(localStorage.getItem(STORAGE_SCHEMA_KEY)).toBe('2');
    localStorage.setItem(appDataKey('paint'), '{broken');
    localStorage.setItem(appDataKey('photos'), '"just a string"');
    const loaded = loadAppData();
    expect(loaded.notes).toEqual({ drafts: ['a'] });
    expect(loaded.tasks).toEqual([]);
    expect('paint' in loaded).toBe(false);
    expect('photos' in loaded).toBe(false);
  });
});

describe('session snapshots', () => {
  const snapshot: SessionSnapshot = {
    version: 2,
    activeWorkspace: 'workspace-2',
    activeWindowId: 'notes',
    windows: [
      { appId: 'notes', x: 10, y: 20, width: 500, height: 400, minimized: false, maximized: false, workspaceId: 'workspace-2', launchData: null },
      { appId: 'files', x: 0, y: 0, width: 900, height: 650, minimized: true, maximized: false, workspaceId: 'workspace-1', launchData: null },
    ],
  };

  it('returns null when no session is stored or it is invalid', () => {
    expect(loadSession()).toBeNull();
    localStorage.setItem(SESSION_KEY, 'garbage{');
    expect(loadSession()).toBeNull();
    localStorage.setItem(SESSION_KEY, JSON.stringify({ version: 1, windows: [] }));
    expect(loadSession()).toBeNull();
    localStorage.setItem(SESSION_KEY, JSON.stringify({ version: 2, windows: 'nope' }));
    expect(loadSession()).toBeNull();
  });

  it('round-trips a valid snapshot', () => {
    expect(saveSession(snapshot)).toBe(true);
    expect(loadSession()).toEqual(snapshot);
    clearSession();
    expect(loadSession()).toBeNull();
  });

  it('sanitises hostile or outdated window records', () => {
    localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({
        version: 2,
        activeWorkspace: 'workspace-99',
        activeWindowId: 'ghost',
        windows: [
          { appId: 'notes', x: 1, y: 2, width: 50, height: 10, workspaceId: 'workspace-9', snap: 'left', extra: 'drop me' },
          { appId: 'notes', x: 1, y: 2, width: 300, height: 300 },
          { appId: 'not-real', x: 0, y: 0, width: 300, height: 300 },
          { appId: 'files', x: 'NaN', y: 0, width: 300, height: 300 },
          null,
        ],
      }),
    );
    const loaded = loadSession();
    expect(loaded?.activeWorkspace).toBe('workspace-1');
    expect(loaded?.activeWindowId).toBeNull();
    expect(loaded?.windows).toHaveLength(1);
    expect(loaded?.windows[0]).toEqual({
      appId: 'notes',
      x: 1,
      y: 2,
      width: 240,
      height: 200,
      minimized: false,
      maximized: false,
      workspaceId: 'workspace-1',
      launchData: null,
      snap: 'left',
    });
  });
});

describe('Recycle Bin storage', () => {
  function entry(overrides: Partial<TrashEntry> = {}): TrashEntry {
    return {
      id: 'file-1',
      name: 'notes.txt',
      type: 'file',
      originalParentId: 'documents',
      originalPath: '/home/foundy/Documents/notes.txt',
      deletedAt: 1000,
      nodes: { 'file-1': { id: 'file-1', name: 'notes.txt', type: 'file', parentId: 'documents', content: 'hi', createdAt: 1, updatedAt: 1 } },
      ...overrides,
    };
  }

  it('returns an empty list for missing or corrupt data', () => {
    expect(loadTrash()).toEqual([]);
    localStorage.setItem(TRASH_KEY, 'not json');
    expect(loadTrash()).toEqual([]);
    localStorage.setItem(TRASH_KEY, '{"not":"an array"}');
    expect(loadTrash()).toEqual([]);
  });

  it('filters malformed entries and round-trips valid ones', () => {
    const valid = entry();
    localStorage.setItem(
      TRASH_KEY,
      JSON.stringify([
        valid,
        { ...valid, id: 'x' }, // nodes does not contain the entry id
        { ...valid, type: 'symlink' },
        { ...valid, deletedAt: 'yesterday' },
        null,
        entry({ id: 'folder-2', type: 'folder', nodes: { 'folder-2': { id: 'folder-2', name: 'a', type: 'folder', parentId: 'user', content: '', createdAt: 1, updatedAt: 1 } } }),
      ]),
    );
    const loaded = loadTrash();
    expect(loaded.map((item) => item.id)).toEqual(['file-1', 'folder-2']);
    expect(saveTrash(loaded)).toBe(true);
    expect(loadTrash()).toEqual(loaded);
  });

  it('caps stored entries at 200', () => {
    const many = Array.from({ length: 250 }, (_, index) => entry({ id: `file-${index}`, nodes: { [`file-${index}`]: entry().nodes['file-1'] } }));
    saveTrash(many);
    const stored = JSON.parse(localStorage.getItem(TRASH_KEY) ?? '[]') as unknown[];
    expect(stored).toHaveLength(200);
  });
});

describe('clearAllFoundyKeys', () => {
  it('removes every FoundyOS key and leaves other apps alone', () => {
    localStorage.setItem('foundyos.state.v1', '{}');
    localStorage.setItem(PREFERENCES_KEY, '{}');
    localStorage.setItem(SESSION_KEY, '{}');
    localStorage.setItem(TRASH_KEY, '[]');
    localStorage.setItem(appDataKey('notes'), '{}');
    localStorage.setItem('foundyos.schema', '2');
    localStorage.setItem('some-other-app', 'keep me');
    localStorage.setItem('foundy.update.marker', 'not ours');

    const removed = clearAllFoundyKeys();
    expect(removed.sort()).toEqual(
      ['foundyos.state.v1', PREFERENCES_KEY, SESSION_KEY, TRASH_KEY, appDataKey('notes'), 'foundyos.schema'].sort(),
    );
    expect(localStorage.length).toBe(2);
    expect(localStorage.getItem('some-other-app')).toBe('keep me');
    expect(localStorage.getItem('foundy.update.marker')).not.toBeNull();
    expect(clearAllFoundyKeys()).toEqual([]);
  });
});
