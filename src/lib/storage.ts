import type {
  AccentId,
  AppId,
  FileSystemState,
  FSNode,
  OSNotification,
  PersistedState,
  Settings,
  SnakeScore,
  ThemeMode,
  WallpaperId,
} from '../types';
import { createDefaultFileSystem, DEFAULT_SETTINGS } from './defaultData';

export const STORAGE_KEY = 'foundyos.state.v1';

const APP_IDS: AppId[] = ['files', 'terminal', 'editor', 'calculator', 'monitor', 'settings', 'snake'];
const THEMES: ThemeMode[] = ['dark', 'light', 'system'];
const WALLPAPERS: WallpaperId[] = ['aurora', 'sunset', 'ocean', 'forest'];
const ACCENTS: AccentId[] = ['violet', 'blue', 'teal', 'rose', 'amber'];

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

export function sanitizeSettings(raw: unknown): Settings {
  if (!isRecord(raw)) return { ...DEFAULT_SETTINGS };
  return {
    theme: THEMES.includes(raw.theme as ThemeMode) ? (raw.theme as ThemeMode) : DEFAULT_SETTINGS.theme,
    wallpaper: WALLPAPERS.includes(raw.wallpaper as WallpaperId)
      ? (raw.wallpaper as WallpaperId)
      : DEFAULT_SETTINGS.wallpaper,
    accent: ACCENTS.includes(raw.accent as AccentId) ? (raw.accent as AccentId) : DEFAULT_SETTINGS.accent,
    reduceMotion: typeof raw.reduceMotion === 'boolean' ? raw.reduceMotion : DEFAULT_SETTINGS.reduceMotion,
    highContrast: typeof raw.highContrast === 'boolean' ? raw.highContrast : DEFAULT_SETTINGS.highContrast,
    largeText: typeof raw.largeText === 'boolean' ? raw.largeText : DEFAULT_SETTINGS.largeText,
    reduceTransparency:
      typeof raw.reduceTransparency === 'boolean'
        ? raw.reduceTransparency
        : DEFAULT_SETTINGS.reduceTransparency,
  };
}

function isValidNode(value: unknown, id: string): value is FSNode {
  if (!isRecord(value)) return false;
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
  for (const id of ids) {
    const node = nodes[id] as FSNode;
    if (node.id === value.rootId) continue;
    if (!node.parentId || node.parentId === id || !(node.parentId in nodes)) return false;
    if (node.type === 'file' && (nodes[node.parentId] as FSNode).type !== 'folder') return false;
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
      title: item.title,
      body: item.body,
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

/** Parse persisted data defensively. Any broken slice falls back independently. */
export function parsePersistedState(raw: string | null, now = Date.now()): PersistedState {
  const defaults = createDefaultPersistedState(now);
  if (!raw) return defaults;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || parsed.version !== 1) return defaults;
    return {
      version: 1,
      settings: sanitizeSettings(parsed.settings),
      fs: isValidFileSystem(parsed.fs) ? parsed.fs : defaults.fs,
      notifications: Array.isArray(parsed.notifications)
        ? sanitizeNotifications(parsed.notifications)
        : defaults.notifications,
      snakeScores: sanitizeScores(parsed.snakeScores),
    };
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
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch (error) {
    console.warn('FoundyOS could not save state to localStorage.', error);
    return false;
  }
}
