import type { PersistedState } from '../types';
import {
  getTrashedNodes,
  isNodeTrashed,
} from './vfs';
import { parsePersistedState } from './storage';
import { APP_NAME, FOUNDYOS_VERSION } from './version';

export { APP_NAME };
export const BACKUP_FORMAT = 'foundyos-backup';
export const BACKUP_VERSION = 1;
export const APP_VERSION = FOUNDYOS_VERSION;
/** Maximum accepted backup size in UTF-8 bytes. */
export const MAX_BACKUP_BYTES = 2_000_000;

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  app: { name: string; version: string };
  exportedAt: number;
  data: PersistedState;
}

export interface BackupPreview {
  exportedAt: number;
  appVersion: string;
  files: number;
  folders: number;
  trash: number;
  notifications: number;
  unreadNotifications: number;
  snakeScores: number;
  tasks: number;
  favorites: number;
  theme: string;
}

export type BackupParseResult =
  | { ok: true; backup: BackupFile; preview: BackupPreview }
  | { ok: false; error: string };

function byteLength(text: string): number {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(text).length;
  return text.length * 2;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Build a versioned backup envelope from the current persisted state. */
export function createBackup(state: PersistedState, now = Date.now()): BackupFile {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    app: { name: APP_NAME, version: APP_VERSION },
    exportedAt: now,
    data: state,
  };
}

export function serializeBackup(backup: BackupFile): string {
  return JSON.stringify(backup, null, 2);
}

export function previewOf(state: PersistedState, exportedAt = Date.now(), appVersion = APP_VERSION): BackupPreview {
  const nodes = Object.values(state.fs.nodes);
  return {
    exportedAt,
    appVersion,
    files: nodes.filter((node) => node.type === 'file' && !isNodeTrashed(state.fs, node.id)).length,
    folders: nodes.filter((node) => node.type === 'folder' && node.id !== state.fs.rootId && !isNodeTrashed(state.fs, node.id)).length,
    trash: getTrashedNodes(state.fs).length,
    notifications: state.notifications.length,
    unreadNotifications: state.notifications.filter((note) => !note.read).length,
    snakeScores: state.snakeScores.length,
    tasks: state.tasks?.length ?? 0,
    favorites: (state.favorites ?? []).filter((id) => {
      const node = state.fs.nodes[id];
      return Boolean(node) && !isNodeTrashed(state.fs, id);
    }).length,
    theme: state.settings.theme,
  };
}

/**
 * Parse and validate a backup file. Never throws: every failure is returned as a
 * readable error so the UI can show it next to the file picker.
 */
export function parseBackup(raw: string, now = Date.now()): BackupParseResult {
  if (typeof raw !== 'string' || raw.trim() === '') {
    return { ok: false, error: 'The backup file is empty.' };
  }
  if (byteLength(raw) > MAX_BACKUP_BYTES) {
    return {
      ok: false,
      error: `This backup is larger than the ${Math.round(MAX_BACKUP_BYTES / 1_000_000)} MB limit and was not read.`,
    };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'This file is not valid JSON, so it is not a FoundyOS backup.' };
  }
  if (!isRecord(parsed)) {
    return { ok: false, error: 'This file is not a FoundyOS backup.' };
  }
  if (parsed.format !== BACKUP_FORMAT) {
    return { ok: false, error: 'This file is not a FoundyOS backup. Choose a file exported from Settings → Backup & recovery.' };
  }
  if (parsed.version !== BACKUP_VERSION) {
    return {
      ok: false,
      error: `Unsupported backup version (${String(parsed.version)}). This build of FoundyOS can import version ${BACKUP_VERSION} backups.`,
    };
  }
  const data = parsed.data;
  if (!isRecord(data)) {
    return { ok: false, error: 'The backup does not contain any FoundyOS data.' };
  }
  if (data.version !== 1) {
    return {
      ok: false,
      error: `Unsupported data version (${String(data.version)}). This build of FoundyOS can import version 1 data.`,
    };
  }
  // Re-run the same defensive parser used for localStorage. It requires a valid filesystem.
  const sanitized = parsePersistedState(JSON.stringify(data), now);
  const fsValid =
    isRecord(data.fs) &&
    isRecord(data.fs.nodes) &&
    typeof data.fs.rootId === 'string' &&
    Object.keys(data.fs.nodes).length > 0;
  if (!fsValid) {
    return { ok: false, error: 'The backup does not contain a valid FoundyOS filesystem.' };
  }
  const exportedAt =
    typeof parsed.exportedAt === 'number' && Number.isFinite(parsed.exportedAt) ? parsed.exportedAt : now;
  const app = isRecord(parsed.app) ? parsed.app : {};
  const appVersion = typeof app.version === 'string' ? app.version.slice(0, 40) : 'unknown';
  const backup: BackupFile = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    app: { name: APP_NAME, version: appVersion },
    exportedAt,
    data: sanitized,
  };
  return { ok: true, backup, preview: previewOf(sanitized, exportedAt, appVersion) };
}

/** Trigger a browser download for a text file. No-op outside a browser. */
export function downloadTextFile(filename: string, text: string, mime = 'application/json'): boolean {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof Blob === 'undefined') return false;
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

export function backupFilename(now = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `foundyos-backup-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}.json`;
}
