import { APP_ORDER, isAppId } from '../config/apps';
import type { AppId, Preferences } from '../types';

export const PREFERENCES_KEY = 'foundyos.prefs.v2';
export const SESSION_KEY = 'foundyos.session.v2';
export const TRASH_KEY = 'foundyos.trash.v2';
export const APP_DATA_PREFIX = 'foundyos.app.';
export const APP_DATA_SUFFIX = '.v2';
export const STORAGE_SCHEMA_KEY = 'foundyos.schema';

export const DEFAULT_PREFERENCES: Preferences = {
  lockOnStart: false,
  wallpaperFit: 'cover',
  customWallpaper: false,
  customWallpaperName: '',
  restoreSession: false,
  desktopOrder: ['files', 'projects', 'welcome', 'todo'],
  dockApps: [...APP_ORDER],
  dockHidden: [],
  removedApps: [],
  notifyReminders: true,
  analyticsLocalOnly: true,
  iconSize: 'medium',
  dockMagnify: true,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validAppList(raw: unknown): AppId[] {
  if (!Array.isArray(raw)) return [];
  return Array.from(new Set(raw.filter(isAppId)));
}

export function sanitizePreferences(raw: unknown): Preferences {
  if (!isRecord(raw)) return { ...DEFAULT_PREFERENCES, dockApps: [...DEFAULT_PREFERENCES.dockApps] };
  const dock = validAppList(raw.dockApps);
  return {
    lockOnStart: typeof raw.lockOnStart === 'boolean' ? raw.lockOnStart : DEFAULT_PREFERENCES.lockOnStart,
    wallpaperFit: raw.wallpaperFit === 'contain' ? 'contain' : 'cover',
    customWallpaper: raw.customWallpaper === true,
    customWallpaperName: typeof raw.customWallpaperName === 'string' ? raw.customWallpaperName.slice(0, 120) : '',
    restoreSession: raw.restoreSession === true,
    desktopOrder: Array.isArray(raw.desktopOrder)
      ? Array.from(new Set(raw.desktopOrder.filter((item): item is string => typeof item === 'string'))).slice(0, 20)
      : [...DEFAULT_PREFERENCES.desktopOrder],
    dockApps: dock.length > 0 ? dock : [...APP_ORDER],
    dockHidden: validAppList(raw.dockHidden),
    removedApps: validAppList(raw.removedApps).filter((id) => !DEFAULT_PREFERENCES.removedApps.includes(id)),
    notifyReminders: raw.notifyReminders !== false,
    analyticsLocalOnly: raw.analyticsLocalOnly !== false,
    iconSize: raw.iconSize === 'small' || raw.iconSize === 'large' ? raw.iconSize : 'medium',
    dockMagnify: raw.dockMagnify !== false,
  };
}

export function loadPreferences(): Preferences {
  try {
    if (typeof localStorage === 'undefined') return sanitizePreferences(null);
    return sanitizePreferences(JSON.parse(localStorage.getItem(PREFERENCES_KEY) ?? 'null'));
  } catch {
    return sanitizePreferences(null);
  }
}

export function savePreferences(preferences: Preferences): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify(preferences));
    localStorage.setItem(STORAGE_SCHEMA_KEY, '2');
    return true;
  } catch (error) {
    console.warn('FoundyOS could not save preferences.', error);
    return false;
  }
}

export function appDataKey(appId: string): string {
  return `${APP_DATA_PREFIX}${appId}${APP_DATA_SUFFIX}`;
}

export function loadAppData(): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  if (typeof localStorage === 'undefined') return result;
  for (const appId of APP_ORDER) {
    try {
      const raw = localStorage.getItem(appDataKey(appId));
      if (!raw) continue;
      const parsed: unknown = JSON.parse(raw);
      if (parsed !== null && typeof parsed === 'object') result[appId] = parsed;
    } catch {
      // A corrupt app slice must never prevent the desktop from booting.
    }
  }
  return result;
}

export function saveAppData(appData: Record<string, unknown>): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    for (const [appId, value] of Object.entries(appData)) {
      localStorage.setItem(appDataKey(appId), JSON.stringify(value));
    }
    localStorage.setItem(STORAGE_SCHEMA_KEY, '2');
    return true;
  } catch (error) {
    console.warn('FoundyOS could not save app data.', error);
    return false;
  }
}

/** v2 split-slice migration metadata: v1 remains readable and untouched. */
export const STORAGE_MIGRATIONS: ReadonlyArray<{ from: number; to: number; description: string }> = [
  { from: 1, to: 2, description: 'Legacy v1 desktop state stays in foundyos.state.v1; preferences, trash, app data and IndexedDB blobs are added as separate v2 slices.' },
];

function isWorkspaceId(value: unknown): value is import('../types').WorkspaceId {
  return value === 'workspace-1' || value === 'workspace-2' || value === 'workspace-3' || value === 'workspace-4';
}

/** Read an optional v2 window session. Returns null when restoration is disabled or data is invalid. */
export function loadSession(): import('../types').SessionSnapshot | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || parsed.version !== 2 || !Array.isArray(parsed.windows)) return null;
    const seen = new Set<string>();
    const windows: import('../types').SessionWindow[] = [];
    for (const item of parsed.windows) {
      if (!isRecord(item) || !isAppId(item.appId) || seen.has(item.appId)) continue;
      if (![item.x, item.y, item.width, item.height].every((value) => typeof value === 'number' && Number.isFinite(value))) continue;
      seen.add(item.appId);
      windows.push({
        appId: item.appId,
        x: item.x as number,
        y: item.y as number,
        width: Math.max(240, item.width as number),
        height: Math.max(200, item.height as number),
        minimized: item.minimized === true,
        maximized: item.maximized === true,
        workspaceId: isWorkspaceId(item.workspaceId) ? item.workspaceId : 'workspace-1',
        launchData: null,
        ...(typeof item.snap === 'string' ? { snap: item.snap as import('../types').SnapZone } : {}),
      });
    }
    return {
      version: 2,
      activeWorkspace: isWorkspaceId(parsed.activeWorkspace) ? parsed.activeWorkspace : 'workspace-1',
      activeWindowId: isAppId(parsed.activeWindowId) ? parsed.activeWindowId : null,
      windows,
    };
  } catch {
    return null;
  }
}

export function saveSession(snapshot: import('../types').SessionSnapshot): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(SESSION_KEY, JSON.stringify(snapshot));
    localStorage.setItem(STORAGE_SCHEMA_KEY, '2');
    return true;
  } catch {
    return false;
  }
}

export function clearSession(): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(SESSION_KEY);
  } catch {
    // Ignore storage restrictions.
  }
}

export function loadTrash(): import('../types').TrashEntry[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const parsed: unknown = JSON.parse(localStorage.getItem(TRASH_KEY) ?? '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is import('../types').TrashEntry => {
      return (
        isRecord(item) &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        (item.type === 'file' || item.type === 'folder') &&
        typeof item.originalParentId === 'string' &&
        typeof item.originalPath === 'string' &&
        typeof item.deletedAt === 'number' &&
        isRecord(item.nodes) &&
        typeof item.nodes[item.id as string] === 'object'
      );
    }).slice(0, 200);
  } catch {
    return [];
  }
}

export function saveTrash(trash: import('../types').TrashEntry[]): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(TRASH_KEY, JSON.stringify(trash.slice(0, 200)));
    localStorage.setItem(STORAGE_SCHEMA_KEY, '2');
    return true;
  } catch {
    return false;
  }
}

/** Remove all FoundyOS keys (legacy, v2 slices and helper keys) without touching other apps' data. */
export function clearAllFoundyKeys(): string[] {
  const removed: string[] = [];
  try {
    if (typeof localStorage === 'undefined') return removed;
    const keys: string[] = [];
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (key && key.startsWith('foundyos.')) keys.push(key);
    }
    for (const key of keys) {
      localStorage.removeItem(key);
      removed.push(key);
    }
  } catch {
    // Ignore storage restrictions.
  }
  return removed;
}
