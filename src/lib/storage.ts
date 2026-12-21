import type {
  AccentId,
  AppId,
  DockSize,
  FileSystemState,
  FSNode,
  OSNotification,
  PersistedState,
  PersistedWindow,
  Settings,
  SnakeScore,
  TaskItem,
  TaskPriority,
  ThemeMode,
  WallpaperId,
} from '../types';
import { createDefaultFileSystem, DEFAULT_SETTINGS } from './defaultData';

export const STORAGE_KEY = 'foundyos.state.v1';
/** Largest custom wallpaper data URI accepted (keeps localStorage below typical quotas). */
export const MAX_CUSTOM_WALLPAPER_LENGTH = 1_500_000;

const APP_IDS: AppId[] = ['files', 'terminal', 'editor', 'calculator', 'monitor', 'settings', 'snake', 'tasks'];
const THEMES: ThemeMode[] = ['dark', 'light', 'system'];
const WALLPAPERS: WallpaperId[] = ['aurora', 'sunset', 'ocean', 'forest', 'custom'];
const ACCENTS: AccentId[] = ['violet', 'blue', 'teal', 'rose', 'amber'];
const DOCK_SIZES: DockSize[] = ['small', 'medium', 'large'];
const PRIORITIES: TaskPriority[] = ['low', 'medium', 'high'];
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

let lastSaveError: string | null = null;

/** Why the last persistence attempt failed, or null when it succeeded. */
export function getSaveError(): string | null {
  return lastSaveError;
}

export function isQuotaError(error: unknown): boolean {
  if (!isRecord(error)) return false;
  const name = typeof error.name === 'string' ? error.name : '';
  const code = typeof error.code === 'number' ? error.code : -1;
  return name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED' || code === 22 || code === 1014;
}

export function describeSaveError(error: unknown): string {
  if (isQuotaError(error)) {
    return 'Browser storage is full. FoundyOS could not save your latest change. Free up space (empty the Trash or remove large files) and try again.';
  }
  return 'FoundyOS could not save your latest change because browser storage is unavailable. Your data may not survive a reload.';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function createDefaultPersistedState(now = Date.now()): PersistedState {
  return {
    version: 1,
    settings: { ...DEFAULT_SETTINGS },
    fs: createDefaultFileSystem(),
    snakeScores: [],
    notifications: [
      {
        id: 'welcome',
        title: 'Welcome to FoundyOS',
        body: 'Double-click a desktop file, press Ctrl/Cmd + K to search, or explore the dock below.',
        createdAt: now - 60_000,
        read: false,
      },
      {
        id: 'tip-terminal',
        title: 'Terminal tip',
        body: 'Run "help" in Terminal to see every supported command.',
        appId: 'terminal',
        createdAt: now - 30_000,
        read: false,
      },
    ],
  };
}

/**
 * Validate and copy settings. Invalid values fall back to defaults. The optional
 * v1.1 fields are only present in the result when explicitly saved, so data
 * written by older builds round-trips unchanged.
 */
export function sanitizeSettings(raw: unknown): Settings {
  if (!isRecord(raw)) return { ...DEFAULT_SETTINGS };
  const customWallpaper =
    typeof raw.customWallpaper === 'string' &&
    raw.customWallpaper.startsWith('data:image/') &&
    raw.customWallpaper.length <= MAX_CUSTOM_WALLPAPER_LENGTH
      ? raw.customWallpaper
      : undefined;
  let wallpaper: WallpaperId = WALLPAPERS.includes(raw.wallpaper as WallpaperId)
    ? (raw.wallpaper as WallpaperId)
    : DEFAULT_SETTINGS.wallpaper;
  if (wallpaper === 'custom' && !customWallpaper) wallpaper = DEFAULT_SETTINGS.wallpaper;

  const result: Settings = {
    theme: THEMES.includes(raw.theme as ThemeMode) ? (raw.theme as ThemeMode) : DEFAULT_SETTINGS.theme,
    wallpaper,
    accent: ACCENTS.includes(raw.accent as AccentId) ? (raw.accent as AccentId) : DEFAULT_SETTINGS.accent,
    reduceMotion: typeof raw.reduceMotion === 'boolean' ? raw.reduceMotion : DEFAULT_SETTINGS.reduceMotion,
    highContrast: typeof raw.highContrast === 'boolean' ? raw.highContrast : DEFAULT_SETTINGS.highContrast,
    largeText: typeof raw.largeText === 'boolean' ? raw.largeText : DEFAULT_SETTINGS.largeText,
    reduceTransparency:
      typeof raw.reduceTransparency === 'boolean'
        ? raw.reduceTransparency
        : DEFAULT_SETTINGS.reduceTransparency,
  };

  if (typeof raw.interfaceScale === 'number' && Number.isFinite(raw.interfaceScale)) {
    const scale = Math.round(Math.min(125, Math.max(85, raw.interfaceScale)));
    if (scale !== 100) result.interfaceScale = scale;
  }
  if (typeof raw.customAccent === 'string' && HEX_COLOR.test(raw.customAccent)) {
    result.customAccent = raw.customAccent.toLowerCase();
  }
  if (DOCK_SIZES.includes(raw.dockSize as DockSize) && raw.dockSize !== 'medium') {
    result.dockSize = raw.dockSize as DockSize;
  }
  if (raw.sessionRestore === true) result.sessionRestore = true;
  if (raw.doNotDisturb === true) result.doNotDisturb = true;
  if (customWallpaper) result.customWallpaper = customWallpaper;
  return result;
}

function isValidNode(value: unknown, id: string): value is FSNode {
  if (!isRecord(value)) return false;
  if (value.trashedAt !== undefined && !isFiniteNumber(value.trashedAt)) return false;
  return (
    value.id === id &&
    typeof value.name === 'string' &&
    value.name.length > 0 &&
    (value.type === 'file' || value.type === 'folder') &&
    (value.parentId === null || typeof value.parentId === 'string') &&
    typeof value.content === 'string' &&
    isFiniteNumber(value.createdAt) &&
    isFiniteNumber(value.updatedAt)
  );
}

export function isValidFileSystem(value: unknown): value is FileSystemState {
  if (!isRecord(value) || !isRecord(value.nodes) || typeof value.rootId !== 'string') return false;
  const nodes = value.nodes;
  const ids = Object.keys(nodes);
  if (ids.length === 0 || !(value.rootId in nodes)) return false;
  for (const id of ids) {
    if (!isValidNode(nodes[id], id)) return false;
  }
  const root = nodes[value.rootId] as FSNode;
  if (root.type !== 'folder' || root.parentId !== null) return false;
  if (root.trashedAt !== undefined) return false;
  for (const id of ids) {
    const node = nodes[id] as FSNode;
    if (node.id === value.rootId) continue;
    if (!node.parentId || node.parentId === id || !(node.parentId in nodes)) return false;
    if (node.type === 'file' && (nodes[node.parentId] as FSNode).type !== 'folder') return false;
    // A trashed item may never contain the root; a parent cycle check below covers the rest.
    if (node.trashedAt !== undefined && node.type !== 'file' && node.type !== 'folder') return false;
  }
  // Reject parent cycles so path lookups can never loop forever.
  for (const id of ids) {
    let cursor: FSNode | undefined = nodes[id] as FSNode;
    let hops = 0;
    while (cursor && cursor.parentId) {
      cursor = nodes[cursor.parentId] as FSNode | undefined;
      hops += 1;
      if (hops > ids.length) return false;
    }
  }
  return true;
}

function sanitizeNotifications(raw: unknown): OSNotification[] {
  if (!Array.isArray(raw)) return [];
  const result: OSNotification[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    if (typeof item.id !== 'string' || typeof item.title !== 'string' || typeof item.body !== 'string') continue;
    if (!isFiniteNumber(item.createdAt)) continue;
    const appId = APP_IDS.includes(item.appId as AppId) ? (item.appId as AppId) : undefined;
    result.push({
      id: item.id,
      title: item.title.slice(0, 160),
      body: item.body.slice(0, 600),
      appId,
      createdAt: item.createdAt,
      read: item.read === true,
    });
    if (result.length >= 40) break;
  }
  return result;
}

function sanitizeScores(raw: unknown): SnakeScore[] {
  if (!Array.isArray(raw)) return [];
  const result: SnakeScore[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    if (typeof item.id !== 'string' || !isFiniteNumber(item.score) || !isFiniteNumber(item.date)) continue;
    if (item.score <= 0) continue;
    result.push({ id: item.id, score: Math.floor(item.score), date: item.date });
  }
  return result.sort((a, b) => b.score - a.score || b.date - a.date).slice(0, 10);
}

/** Keep ids of strings that look like node ids. Unknown ids are dropped later by the store. */
export function sanitizeFavorites(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item === 'string' && item.length > 0 && item.length <= 80) seen.add(item);
    if (seen.size >= 50) break;
  }
  return [...seen];
}

export function sanitizeTasks(raw: unknown): TaskItem[] {
  if (!Array.isArray(raw)) return [];
  const result: TaskItem[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    if (typeof item.id !== 'string' || typeof item.title !== 'string') continue;
    const title = item.title.trim().slice(0, 200);
    if (!title) continue;
    const priority = PRIORITIES.includes(item.priority as TaskPriority) ? (item.priority as TaskPriority) : 'medium';
    const category = typeof item.category === 'string' && item.category.trim() ? item.category.trim().slice(0, 40) : 'General';
    const dueDate = typeof item.dueDate === 'string' && ISO_DATE.test(item.dueDate) ? item.dueDate : null;
    result.push({
      id: item.id,
      title,
      done: item.done === true,
      priority,
      category,
      dueDate,
      createdAt: isFiniteNumber(item.createdAt) ? item.createdAt : 0,
    });
    if (result.length >= 500) break;
  }
  return result;
}

function sanitizeRect(raw: unknown): { x: number; y: number; width: number; height: number } | null {
  if (!isRecord(raw)) return null;
  const { x, y, width, height } = raw;
  if (!isFiniteNumber(x) || !isFiniteNumber(y) || !isFiniteNumber(width) || !isFiniteNumber(height)) return null;
  if (width <= 0 || height <= 0) return null;
  return { x, y, width, height };
}

export function sanitizeSession(raw: unknown): PersistedWindow[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<AppId>();
  const result: PersistedWindow[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    if (!APP_IDS.includes(item.appId as AppId)) continue;
    const appId = item.appId as AppId;
    if (seen.has(appId)) continue;
    const rect = sanitizeRect(item);
    if (!rect) continue;
    const entry: PersistedWindow = {
      appId,
      ...rect,
      minimized: item.minimized === true,
      maximized: item.maximized === true,
    };
    const restoreRect = sanitizeRect(item.restoreRect);
    if (restoreRect) entry.restoreRect = restoreRect;
    if (item.snapped === 'left' || item.snapped === 'right') entry.snapped = item.snapped;
    seen.add(appId);
    result.push(entry);
    if (result.length >= 16) break;
  }
  return result;
}

/** Parse persisted data defensively. Any broken slice falls back independently. */
export function parsePersistedState(raw: string | null, now = Date.now()): PersistedState {
  const defaults = createDefaultPersistedState(now);
  if (!raw) return defaults;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || parsed.version !== 1) return defaults;
    const result: PersistedState = {
      version: 1,
      settings: sanitizeSettings(parsed.settings),
      fs: isValidFileSystem(parsed.fs) ? parsed.fs : defaults.fs,
      notifications: Array.isArray(parsed.notifications)
        ? sanitizeNotifications(parsed.notifications)
        : defaults.notifications,
      snakeScores: sanitizeScores(parsed.snakeScores),
    };
    if (Array.isArray(parsed.favorites)) {
      const favorites = sanitizeFavorites(parsed.favorites);
      if (favorites.length > 0) result.favorites = favorites;
    }
    if (Array.isArray(parsed.tasks)) {
      const tasks = sanitizeTasks(parsed.tasks);
      if (tasks.length > 0) result.tasks = tasks;
    }
    if (result.settings.sessionRestore === true) {
      const session = sanitizeSession(parsed.session);
      if (session.length > 0) result.session = session;
    }
    return result;
  } catch {
    return defaults;
  }
}

export function loadPersistedState(): PersistedState {
  try {
    if (typeof localStorage === 'undefined') return createDefaultPersistedState();
    return parsePersistedState(localStorage.getItem(STORAGE_KEY));
  } catch {
    return createDefaultPersistedState();
  }
}

export function savePersistedState(state: PersistedState): boolean {
  try {
    if (typeof localStorage === 'undefined') {
      lastSaveError = describeSaveError(null);
      return false;
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    lastSaveError = null;
    return true;
  } catch (error) {
    lastSaveError = describeSaveError(error);
    console.warn('FoundyOS could not save state to localStorage.', error);
    return false;
  }
}

/** Test hook: forget the last save error. */
export function resetSaveErrorForTests(): void {
  lastSaveError = null;
}
