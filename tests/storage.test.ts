import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultFileSystem, DEFAULT_SETTINGS } from '../src/lib/defaultData';
import {
  STORAGE_KEY,
  createDefaultPersistedState,
  isValidFileSystem,
  loadPersistedState,
  parsePersistedState,
  sanitizeSettings,
  savePersistedState,
} from '../src/lib/storage';
import type { PersistedState } from '../src/types';

const NOW = Date.UTC(2026, 5, 1, 12, 0, 0);

function defaults(): PersistedState {
  return createDefaultPersistedState(NOW);
}

function roundTrip(state: PersistedState, raw?: string): PersistedState {
  return parsePersistedState(raw ?? JSON.stringify(state), NOW);
}

describe('createDefaultPersistedState', () => {
  it('returns version 1 with default settings, seeded files and two welcome notifications', () => {
    const state = defaults();
    expect(state.version).toBe(1);
    expect(state.settings).toEqual(DEFAULT_SETTINGS);
    expect(state.settings).not.toBe(DEFAULT_SETTINGS);
    expect(state.snakeScores).toEqual([]);
    expect(state.notifications).toEqual([
      {
        id: 'welcome',
        title: 'Welcome to FoundyOS',
        body: 'Double-click a desktop file, press Ctrl/Cmd + K to search, or explore the dock below.',
        createdAt: NOW - 60_000,
        read: false,
      },
      {
        id: 'tip-terminal',
        title: 'Terminal tip',
        body: 'Run "help" in Terminal to see every supported command.',
        appId: 'terminal',
        createdAt: NOW - 30_000,
        read: false,
      },
    ]);
    expect(state.fs).toEqual(createDefaultFileSystem());
  });
});

describe('sanitizeSettings', () => {
  it('keeps valid values and drops unknown keys', () => {
    const result = sanitizeSettings({
      theme: 'light',
      wallpaper: 'ocean',
      accent: 'rose',
      reduceMotion: true,
      highContrast: true,
      largeText: true,
      reduceTransparency: true,
      extra: 'ignored',
    });
    expect(result).toEqual({
      theme: 'light',
      wallpaper: 'ocean',
      accent: 'rose',
      reduceMotion: true,
      highContrast: true,
      largeText: true,
      reduceTransparency: true,
    });
    expect('extra' in result).toBe(false);
  });

  it('falls back per field for invalid values', () => {
    expect(
      sanitizeSettings({
        theme: 'neon',
        wallpaper: 42,
        accent: 'magenta',
        reduceMotion: 'yes',
        highContrast: 1,
        largeText: null,
        reduceTransparency: undefined,
      }),
    ).toEqual(DEFAULT_SETTINGS);
  });

  it('returns defaults for non-object input', () => {
    expect(sanitizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(sanitizeSettings('dark')).toEqual(DEFAULT_SETTINGS);
    expect(sanitizeSettings([])).toEqual(DEFAULT_SETTINGS);
  });
});

describe('isValidFileSystem', () => {
  it('accepts the seeded filesystem', () => {
    expect(isValidFileSystem(createDefaultFileSystem())).toBe(true);
  });

  it('rejects structurally invalid values', () => {
    expect(isValidFileSystem(null)).toBe(false);
    expect(isValidFileSystem({})).toBe(false);
    expect(isValidFileSystem({ nodes: {}, rootId: 'root' })).toBe(false);
    const valid = createDefaultFileSystem();
    expect(isValidFileSystem({ ...valid, rootId: 'missing' })).toBe(false);
    expect(isValidFileSystem({ ...valid, rootId: 'desktop' })).toBe(false);
  });

  it('rejects nodes with mismatched ids, bad types or missing parents', () => {
    const valid = createDefaultFileSystem();
    const base = valid.nodes['file-hello'];

    const wrongId = { nodes: { ...valid.nodes, 'file-hello': { ...base, id: 'other' } }, rootId: 'root' };
    expect(isValidFileSystem(wrongId)).toBe(false);

    const badType = { nodes: { ...valid.nodes, x: { ...base, id: 'x', type: 'symlink' } }, rootId: 'root' };
    expect(isValidFileSystem(badType)).toBe(false);

    const orphan = { nodes: { ...valid.nodes, x: { ...base, id: 'x', parentId: 'ghost' } }, rootId: 'root' };
    expect(isValidFileSystem(orphan)).toBe(false);

    const selfParent = { nodes: { ...valid.nodes, x: { ...base, id: 'x', parentId: 'x' } }, rootId: 'root' };
    expect(isValidFileSystem(selfParent)).toBe(false);

    const fileInFile = { nodes: { ...valid.nodes, x: { ...base, id: 'x', parentId: 'file-hello' } }, rootId: 'root' };
    expect(isValidFileSystem(fileInFile)).toBe(false);

    const noParent = { nodes: { ...valid.nodes, x: { ...base, id: 'x', parentId: null } }, rootId: 'root' };
    expect(isValidFileSystem(noParent)).toBe(false);

    const badTime = { nodes: { ...valid.nodes, x: { ...base, id: 'x', createdAt: 'yesterday' } }, rootId: 'root' };
    expect(isValidFileSystem(badTime)).toBe(false);

    const emptyName = { nodes: { ...valid.nodes, x: { ...base, id: 'x', name: '' } }, rootId: 'root' };
    expect(isValidFileSystem(emptyName)).toBe(false);
  });

  it('rejects parent cycles', () => {
    const folder = { type: 'folder', content: '', createdAt: 1, updatedAt: 1 };
    const cyclic = {
      rootId: 'root',
      nodes: {
        root: { ...folder, id: 'root', name: '/', parentId: null },
        a: { ...folder, id: 'a', name: 'a', parentId: 'b' },
        b: { ...folder, id: 'b', name: 'b', parentId: 'a' },
      },
    };
    expect(isValidFileSystem(cyclic)).toBe(false);
  });
});

describe('parsePersistedState', () => {
  it('returns defaults for missing, corrupt or wrong-version data', () => {
    expect(parsePersistedState(null, NOW)).toEqual(defaults());
    expect(parsePersistedState('', NOW)).toEqual(defaults());
    expect(parsePersistedState('{not json', NOW)).toEqual(defaults());
    expect(parsePersistedState('42', NOW)).toEqual(defaults());
    expect(parsePersistedState('"text"', NOW)).toEqual(defaults());
    expect(parsePersistedState(JSON.stringify({ version: 2, settings: {}, fs: {} }), NOW)).toEqual(defaults());
    expect(parsePersistedState(JSON.stringify({ settings: DEFAULT_SETTINGS }), NOW)).toEqual(defaults());
  });

  it('round-trips a complete, valid state', () => {
    const state = defaults();
    state.settings = { ...state.settings, theme: 'light', accent: 'teal', wallpaper: 'forest', largeText: true };
    state.snakeScores = [{ id: 's1', score: 12, date: NOW }];
    state.notifications = [{ id: 'n1', title: 'Hello', body: 'World', appId: 'files', createdAt: NOW, read: true }];
    state.fs = createDefaultFileSystem();
    state.fs.nodes['custom'] = {
      id: 'custom',
      name: 'Persisted.txt',
      type: 'file',
      parentId: 'documents',
      content: 'saved',
      createdAt: 1,
      updatedAt: 2,
    };
    expect(roundTrip(state)).toEqual(state);
  });

  it('falls back only the broken slice', () => {
    const parsed = roundTrip(
      defaults(),
      JSON.stringify({
        version: 1,
        settings: { ...DEFAULT_SETTINGS, theme: 'light' },
        fs: { nodes: 'broken' },
        notifications: 'nope',
        snakeScores: { bad: true },
      }),
    );
    expect(parsed.settings.theme).toBe('light');
    expect(parsed.fs).toEqual(createDefaultFileSystem());
    expect(parsed.notifications).toEqual(defaults().notifications);
    expect(parsed.snakeScores).toEqual([]);
  });

  it('keeps an explicitly empty notification list', () => {
    const state = defaults();
    state.notifications = [];
    expect(roundTrip(state).notifications).toEqual([]);
  });

  it('sanitizes notifications item by item and caps the list at 40', () => {
    const items: unknown[] = [
      null,
      'text',
      { id: 1, title: 'Bad id', body: 'x', createdAt: NOW },
      { id: 'a', title: 'Missing body', createdAt: NOW },
      { id: 'b', title: 'Bad time', body: 'x', createdAt: 'now' },
      { id: 'valid', title: 'Hello', body: 'World', createdAt: NOW, read: 'yes', appId: 'not-an-app' },
      { id: 'read', title: 'Read', body: 'Already', createdAt: NOW, read: true, appId: 'snake', extra: 1 },
    ];
    for (let index = 0; index < 50; index += 1) {
      items.push({ id: `bulk-${index}`, title: 'Bulk', body: 'Item', createdAt: NOW });
    }
    const parsed = roundTrip(defaults(), JSON.stringify({ ...defaults(), notifications: items }));
    expect(parsed.notifications).toHaveLength(40);
    expect(parsed.notifications[0]).toEqual({
      id: 'valid',
      title: 'Hello',
      body: 'World',
      appId: undefined,
      createdAt: NOW,
      read: false,
    });
    expect(parsed.notifications[1]).toEqual({
      id: 'read',
      title: 'Read',
      body: 'Already',
      appId: 'snake',
      createdAt: NOW,
      read: true,
    });
    expect('extra' in parsed.notifications[1]).toBe(false);
  });

  it('sanitizes scores: drops invalid entries, floors, sorts and keeps the top 10', () => {
    const items: unknown[] = [
      null,
      { id: 'bad', score: 'ten', date: NOW },
      { id: 'zero', score: 0, date: NOW },
      { id: 'negative', score: -4, date: NOW },
      { id: 'nan', score: Number.NaN, date: NOW },
      { id: 'no-date', score: 5 },
      { id: 'frac', score: 3.9, date: NOW - 10 },
    ];
    for (let index = 0; index < 12; index += 1) {
      items.push({ id: `run-${index}`, score: index + 1, date: NOW - index });
    }
    const parsed = roundTrip(defaults(), JSON.stringify({ ...defaults(), snakeScores: items }));
    expect(parsed.snakeScores).toHaveLength(10);
    expect(parsed.snakeScores.map((entry) => entry.score)).toEqual([12, 11, 10, 9, 8, 7, 6, 5, 4, 3]);
    expect(parsed.snakeScores.some((entry) => entry.id === 'frac')).toBe(false);
  });

  it('breaks score ties by most recent date and floors fractional scores', () => {
    const parsed = roundTrip(
      defaults(),
      JSON.stringify({
        ...defaults(),
        snakeScores: [
          { id: 'old', score: 7, date: 100 },
          { id: 'new', score: 7.8, date: 500 },
          { id: 'mid', score: 7, date: 300 },
        ],
      }),
    );
    expect(parsed.snakeScores).toEqual([
      { id: 'new', score: 7, date: 500 },
      { id: 'mid', score: 7, date: 300 },
      { id: 'old', score: 7, date: 100 },
    ]);
  });
});

describe('localStorage load and save', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('uses the versioned storage key', () => {
    expect(STORAGE_KEY).toBe('foundyos.state.v1');
  });

  it('saves and loads a full state', () => {
    const state = defaults();
    state.settings = { ...state.settings, theme: 'light', accent: 'amber' };
    expect(savePersistedState(state)).toBe(true);
    expect(localStorage.getItem(STORAGE_KEY)).toBe(JSON.stringify(state));
    const loaded = loadPersistedState();
    expect(loaded.settings).toEqual(state.settings);
    expect(loaded.fs).toEqual(state.fs);
  });

  it('returns defaults when nothing is stored', () => {
    const loaded = loadPersistedState();
    expect(loaded.version).toBe(1);
    expect(loaded.settings).toEqual(DEFAULT_SETTINGS);
    expect(loaded.notifications).toHaveLength(2);
  });

  it('recovers from corrupt stored data', () => {
    localStorage.setItem(STORAGE_KEY, '{broken');
    const loaded = loadPersistedState();
    expect(loaded.settings).toEqual(DEFAULT_SETTINGS);
    expect(loaded.fs).toEqual(createDefaultFileSystem());
  });

  it('survives localStorage write failures', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    expect(savePersistedState(defaults())).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('survives localStorage read failures', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    const loaded = loadPersistedState();
    expect(loaded.settings).toEqual(DEFAULT_SETTINGS);
    expect(loaded.fs).toEqual(createDefaultFileSystem());
  });
});
