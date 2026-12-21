import { describe, expect, it } from 'vitest';
import {
  BACKUP_FORMAT,
  BACKUP_VERSION,
  MAX_BACKUP_BYTES,
  backupFilename,
  createBackup,
  parseBackup,
  previewOf,
  serializeBackup,
} from '../src/lib/backup';
import { createDefaultFileSystem, DEFAULT_SETTINGS } from '../src/lib/defaultData';
import { createDefaultPersistedState } from '../src/lib/storage';
import { trashNode } from '../src/lib/vfs';

const NOW = Date.UTC(2026, 6, 4, 10, 30, 0);

function sampleState() {
  const state = createDefaultPersistedState(NOW);
  state.settings = { ...state.settings, theme: 'light', accent: 'teal', sessionRestore: true };
  state.fs = trashNode(createDefaultFileSystem(), 'projects');
  state.favorites = ['file-welcome'];
  state.tasks = [
    {
      id: 'task-1',
      title: 'Write tests',
      done: false,
      priority: 'high',
      category: 'Dev',
      dueDate: '2026-07-10',
      createdAt: NOW,
    },
  ];
  state.snakeScores = [{ id: 's1', score: 12, date: NOW }];
  state.session = [
    { appId: 'files', x: 20, y: 30, width: 800, height: 500, minimized: false, maximized: false },
  ];
  return state;
}

describe('createBackup and previewOf', () => {
  it('wraps state in a versioned envelope', () => {
    const state = sampleState();
    const backup = createBackup(state, NOW);
    expect(backup).toMatchObject({
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      exportedAt: NOW,
      app: { name: 'FoundyOS' },
    });
    expect(backup.data).toBe(state);
    expect(JSON.parse(serializeBackup(backup))).toEqual(backup);
  });

  it('summarises counts for the import preview', () => {
    const preview = previewOf(sampleState(), NOW, '2.0.0');
    expect(preview).toMatchObject({
      exportedAt: NOW,
      appVersion: '2.0.0',
      files: 5, // hello.txt is in the trashed Projects folder
      folders: 7, // Projects is in the Trash
      trash: 1,
      notifications: 2,
      unreadNotifications: 2,
      snakeScores: 1,
      tasks: 1,
      favorites: 1,
      theme: 'light',
    });
  });

  it('builds a dated file name', () => {
    expect(backupFilename(new Date(2026, 6, 4, 9, 5))).toBe('foundyos-backup-20260704-0905.json');
  });
});

describe('parseBackup', () => {
  it('round-trips a full backup', () => {
    const state = sampleState();
    const result = parseBackup(serializeBackup(createBackup(state, NOW)), NOW);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.backup.data).toEqual(state);
    expect(result.preview.files).toBe(5);
    expect(result.backup.app.version).toBeDefined();
  });

  it('accepts data saved by an older build without the optional slices', () => {
    const legacy = createDefaultPersistedState(NOW);
    const raw = JSON.stringify({
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      exportedAt: NOW,
      app: { name: 'FoundyOS', version: '1.0.0' },
      data: { ...legacy, settings: { ...DEFAULT_SETTINGS, theme: 'dark' } },
    });
    const result = parseBackup(raw, NOW);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.backup.data.tasks).toBeUndefined();
    expect(result.backup.data.favorites).toBeUndefined();
    expect(result.backup.data.settings).toEqual(DEFAULT_SETTINGS);
    expect(result.backup.app.version).toBe('1.0.0');
  });

  it('rejects empty, non-JSON and non-backup files with readable errors', () => {
    expect(parseBackup('')).toEqual({ ok: false, error: 'The backup file is empty.' });
    expect(parseBackup('{not json')).toMatchObject({ ok: false });
    expect(parseBackup('42')).toEqual({ ok: false, error: 'This file is not a FoundyOS backup.' });
    const wrongFormat = parseBackup(JSON.stringify({ format: 'other', version: 1, data: {} }));
    expect(wrongFormat.ok).toBe(false);
    if (!wrongFormat.ok) expect(wrongFormat.error).toContain('not a FoundyOS backup');
  });

  it('rejects unsupported versions', () => {
    const state = createDefaultPersistedState(NOW);
    const future = parseBackup(
      JSON.stringify({ format: BACKUP_FORMAT, version: 99, exportedAt: NOW, app: {}, data: state }),
    );
    expect(future.ok).toBe(false);
    if (!future.ok) expect(future.error).toContain('Unsupported backup version (99)');

    const oldData = parseBackup(
      JSON.stringify({ format: BACKUP_FORMAT, version: 1, exportedAt: NOW, app: {}, data: { ...state, version: 2 } }),
    );
    expect(oldData.ok).toBe(false);
    if (!oldData.ok) expect(oldData.error).toContain('Unsupported data version (2)');
  });

  it('rejects backups without a valid filesystem', () => {
    const missing = parseBackup(JSON.stringify({ format: BACKUP_FORMAT, version: 1, exportedAt: NOW, app: {} }));
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.error).toContain('does not contain any FoundyOS data');

    const brokenFs = parseBackup(
      JSON.stringify({
        format: BACKUP_FORMAT,
        version: 1,
        exportedAt: NOW,
        app: {},
        data: { version: 1, settings: DEFAULT_SETTINGS, fs: { nodes: {}, rootId: 'root' } },
      }),
    );
    expect(brokenFs.ok).toBe(false);
    if (!brokenFs.ok) expect(brokenFs.error).toContain('valid FoundyOS filesystem');
  });

  it('rejects files above the size limit before parsing', () => {
    const huge = 'x'.repeat(MAX_BACKUP_BYTES + 1);
    const result = parseBackup(huge);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('larger than');
  });

  it('sanitises malicious payload slices instead of trusting them', () => {
    const state = createDefaultPersistedState(NOW);
    const raw = JSON.stringify({
      format: BACKUP_FORMAT,
      version: 1,
      exportedAt: 'yesterday',
      app: { version: 7 },
      data: {
        ...state,
        settings: { ...state.settings, theme: 'neon', interfaceScale: 10_000 },
        favorites: ['file-hello', 'file-hello', 42, ''],
        tasks: [{ id: 't1', title: '  <b>Safe</b>  ', done: 'yes', priority: 'extreme', dueDate: 'tomorrow' }],
        notifications: [{ id: 'n1', title: 'Hi', body: 'There', createdAt: 5, appId: 'evil', read: 1 }],
        snakeScores: [{ id: 's', score: -5, date: 1 }],
      },
    });
    const result = parseBackup(raw, NOW);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const data = result.backup.data;
    expect(data.settings.theme).toBe('dark');
    expect(data.settings.interfaceScale).toBe(125);
    expect(data.favorites).toEqual(['file-hello']);
    expect(data.tasks).toEqual([
      { id: 't1', title: '<b>Safe</b>', done: false, priority: 'medium', category: 'General', dueDate: null, createdAt: 0 },
    ]);
    expect(data.notifications).toEqual([{ id: 'n1', title: 'Hi', body: 'There', appId: undefined, createdAt: 5, read: false }]);
    expect(data.snakeScores).toEqual([]);
    expect(result.backup.exportedAt).toBe(NOW);
    expect(result.backup.app.version).toBe('unknown');
  });
});
