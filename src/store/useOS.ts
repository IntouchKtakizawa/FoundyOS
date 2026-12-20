import { create } from 'zustand';
import { APPS } from '../config/apps';
import { getWorkArea } from '../config/layout';
import { DEFAULT_SETTINGS } from '../lib/defaultData';
import { uid } from '../lib/ids';
import {
  createFile as vfsCreateFile,
  createFolder as vfsCreateFolder,
  deleteNode as vfsDeleteNode,
  renameNode as vfsRenameNode,
  writeFile as vfsWriteFile,
} from '../lib/vfs';
import { loadPersistedState, savePersistedState } from '../lib/storage';
import type {
  AppId,
  FileSystemState,
  FSNode,
  LaunchData,
  OSNotification,
  Rect,
  Settings,
  Size,
  SnakeScore,
  WindowState,
} from '../types';

export interface OpenAppOptions {
  area?: Size;
  launch?: LaunchData;
}

export interface NotificationInput {
  title: string;
  body: string;
  appId?: AppId;
}

export interface OSStore {
  // Persisted slices
  settings: Settings;
  fs: FileSystemState;
  notifications: OSNotification[];
  snakeScores: SnakeScore[];

  // Session-only window manager state
  windows: WindowState[];
  activeWindowId: AppId | null;
  nextZ: number;

  // Window actions
  openApp: (appId: AppId, options?: OpenAppOptions) => void;
  closeWindow: (appId: AppId) => void;
  focusWindow: (appId: AppId) => void;
  minimizeWindow: (appId: AppId) => void;
  toggleMaximize: (appId: AppId, area: Size) => void;
  moveWindow: (appId: AppId, x: number, y: number, area: Size) => void;
  resizeWindow: (appId: AppId, rect: Rect, area: Size) => void;
  syncWorkArea: (area: Size) => void;
  openFileInEditor: (fileId: string) => void;
  openFolderInFiles: (folderId: string) => void;
  openTerminalAt: (cwd: string) => void;
  minimizeAll: () => void;

  // Settings actions
  updateSettings: (patch: Partial<Settings>) => void;
  resetSettings: () => void;

  // Filesystem actions (throw FileSystemError on invalid operations)
  fsCreateFolder: (parentId: string, name: string) => FSNode;
  fsCreateFile: (parentId: string, name: string, content?: string) => FSNode;
  fsRenameNode: (id: string, name: string) => void;
  fsDeleteNode: (id: string) => void;
  fsWriteFile: (id: string, content: string) => void;

  // Notifications
  notify: (input: NotificationInput) => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  clearNotifications: () => void;

  // Snake scores
  addSnakeScore: (score: number) => boolean;
  clearSnakeScores: () => void;
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max));

let requestCounter = 0;
function nextRequestId(): number {
  requestCounter += 1;
  return Date.now() * 100 + (requestCounter % 100);
}

function fitRect(rect: Rect, area: Size, minSize: Size): Rect {
  const minWidth = Math.min(minSize.width, area.width);
  const minHeight = Math.min(minSize.height, area.height);
  const width = clamp(rect.width, minWidth, area.width);
  const height = clamp(rect.height, minHeight, area.height);
  return {
    x: clamp(rect.x, 0, area.width - width),
    y: clamp(rect.y, 0, area.height - height),
    width,
    height,
  };
}

function topVisibleWindow(windows: WindowState[]): WindowState | undefined {
  return windows
    .filter((window) => !window.minimized)
    .sort((a, b) => b.z - a.z)[0];
}

function sameRect(a: Rect, b: Rect): boolean {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

const persisted = loadPersistedState();

export const useOS = create<OSStore>()((set, get) => ({
  settings: persisted.settings,
  fs: persisted.fs,
  notifications: persisted.notifications,
  snakeScores: persisted.snakeScores,

  windows: [],
  activeWindowId: null,
  nextZ: 10,

  openApp: (appId, options = {}) => {
    const state = get();
    const area: Size = options.area ?? getWorkArea();
    const zIndex = state.nextZ;
    const existing = state.windows.find((window) => window.appId === appId);
    if (existing) {
      set({
        windows: state.windows.map((window) =>
          window.id === existing.id
            ? {
                ...window,
                minimized: false,
                z: zIndex,
                launchData: options.launch ?? window.launchData,
              }
            : window,
        ),
        activeWindowId: existing.id,
        nextZ: zIndex + 1,
      });
      return;
    }

    const definition = APPS[appId];
    const margin = 12;
    const maxWidth = Math.max(240, area.width - margin * 2);
    const maxHeight = Math.max(260, area.height - margin * 2);
    const width = Math.min(definition.defaultSize.width, maxWidth, area.width);
    const height = Math.min(definition.defaultSize.height, maxHeight, area.height);
    const cascade = (state.windows.length % 5) * 26;
    const x = clamp(Math.round((area.width - width) / 2 + cascade - 52), 0, area.width - width);
    const y = clamp(Math.round((area.height - height) / 2 + cascade - 44), 0, area.height - height);
    const window: WindowState = {
      id: appId,
      appId,
      minimized: false,
      maximized: false,
      z: zIndex,
      launchData: options.launch ?? null,
      x,
      y,
      width,
      height,
    };
    set({
      windows: [...state.windows, window],
      activeWindowId: appId,
      nextZ: zIndex + 1,
    });
  },

  closeWindow: (appId) => {
    const state = get();
    if (!state.windows.some((window) => window.id === appId)) return;
    const windows = state.windows.filter((window) => window.id !== appId);
    set({
      windows,
      activeWindowId: topVisibleWindow(windows)?.id ?? null,
    });
  },

  focusWindow: (appId) => {
    const state = get();
    const target = state.windows.find((window) => window.id === appId);
    if (!target) return;
    if (state.activeWindowId === appId && !target.minimized) return;
    const zIndex = state.nextZ;
    set({
      windows: state.windows.map((window) =>
        window.id === appId ? { ...window, minimized: false, z: zIndex } : window,
      ),
      activeWindowId: appId,
      nextZ: zIndex + 1,
    });
  },

  minimizeWindow: (appId) => {
    const state = get();
    if (!state.windows.some((window) => window.id === appId)) return;
    const windows = state.windows.map((window) =>
      window.id === appId ? { ...window, minimized: true } : window,
    );
    set({
      windows,
      activeWindowId: topVisibleWindow(windows)?.id ?? null,
    });
  },

  toggleMaximize: (appId, area) => {
    const state = get();
    const target = state.windows.find((window) => window.id === appId);
    if (!target) return;
    const zIndex = state.nextZ;
    let updated: WindowState;
    if (target.maximized) {
      const definition = APPS[target.appId];
      const restore = fitRect(
        target.restoreRect ?? {
          x: Math.round((area.width - definition.defaultSize.width) / 2),
          y: Math.round((area.height - definition.defaultSize.height) / 2),
          ...definition.defaultSize,
        },
        area,
        definition.minSize,
      );
      updated = { ...target, ...restore, maximized: false, restoreRect: undefined, minimized: false, z: zIndex };
    } else {
      updated = {
        ...target,
        restoreRect: { x: target.x, y: target.y, width: target.width, height: target.height },
        x: 0,
        y: 0,
        width: area.width,
        height: area.height,
        maximized: true,
        minimized: false,
        z: zIndex,
      };
    }
    set({
      windows: state.windows.map((window) => (window.id === appId ? updated : window)),
      activeWindowId: appId,
      nextZ: zIndex + 1,
    });
  },

  moveWindow: (appId, x, y, area) => {
    const state = get();
    const target = state.windows.find((window) => window.id === appId);
    if (!target || target.minimized) return;
    const nextX = clamp(Math.round(x), 0, area.width - target.width);
    const nextY = clamp(Math.round(y), 0, area.height - target.height);
    if (nextX === target.x && nextY === target.y) return;
    set({
      windows: state.windows.map((window) =>
        window.id === appId ? { ...window, x: nextX, y: nextY } : window,
      ),
    });
  },

  resizeWindow: (appId, rect, area) => {
    const state = get();
    const target = state.windows.find((window) => window.id === appId);
    if (!target || target.maximized || target.minimized) return;
    const fitted = fitRect(rect, area, APPS[target.appId].minSize);
    if (sameRect(fitted, target)) return;
    set({
      windows: state.windows.map((window) =>
        window.id === appId ? { ...window, ...fitted } : window,
      ),
    });
  },

  syncWorkArea: (area) => {
    const state = get();
    if (!state.windows.length) return;
    let changed = false;
    const windows = state.windows.map((window) => {
      if (window.maximized) {
        const next = { ...window, x: 0, y: 0, width: area.width, height: area.height };
        if (sameRect(next, window)) return window;
        changed = true;
        return next;
      }
      const fitted = fitRect(window, area, APPS[window.appId].minSize);
      if (sameRect(fitted, window)) return window;
      changed = true;
      return { ...window, ...fitted };
    });
    if (changed) set({ windows });
  },

  openFileInEditor: (fileId) => {
    get().openApp('editor', {
      area: getWorkArea(),
      launch: { kind: 'editor', fileId, requestId: nextRequestId() },
    });
  },

  openFolderInFiles: (folderId) => {
    get().openApp('files', {
      area: getWorkArea(),
      launch: { kind: 'files', folderId, requestId: nextRequestId() },
    });
  },

  openTerminalAt: (cwd) => {
    get().openApp('terminal', {
      area: getWorkArea(),
      launch: { kind: 'terminal', cwd, requestId: nextRequestId() },
    });
  },

  minimizeAll: () => {
    const state = get();
    if (!state.windows.length) return;
    set({
      windows: state.windows.map((window) => ({ ...window, minimized: true })),
      activeWindowId: null,
    });
  },

  updateSettings: (patch) => {
    set({ settings: { ...get().settings, ...patch } });
  },

  resetSettings: () => {
    set({ settings: { ...DEFAULT_SETTINGS } });
  },

  fsCreateFolder: (parentId, name) => {
    const result = vfsCreateFolder(get().fs, parentId, name);
    set({ fs: result.fs });
    return result.node;
  },

  fsCreateFile: (parentId, name, content = '') => {
    const result = vfsCreateFile(get().fs, parentId, name, content);
    set({ fs: result.fs });
    return result.node;
  },

  fsRenameNode: (id, name) => {
    set({ fs: vfsRenameNode(get().fs, id, name) });
  },

  fsDeleteNode: (id) => {
    set({ fs: vfsDeleteNode(get().fs, id) });
  },

  fsWriteFile: (id, content) => {
    set({ fs: vfsWriteFile(get().fs, id, content) });
  },

  notify: (input) => {
    const note: OSNotification = {
      id: uid('note'),
      title: input.title,
      body: input.body,
      appId: input.appId,
      createdAt: Date.now(),
      read: false,
    };
    set({ notifications: [note, ...get().notifications].slice(0, 40) });
  },

  markNotificationRead: (id) => {
    set({
      notifications: get().notifications.map((note) =>
        note.id === id ? { ...note, read: true } : note,
      ),
    });
  },

  markAllNotificationsRead: () => {
    set({
      notifications: get().notifications.map((note) => (note.read ? note : { ...note, read: true })),
    });
  },

  clearNotifications: () => {
    set({ notifications: [] });
  },

  addSnakeScore: (score) => {
    if (!Number.isFinite(score) || score <= 0) return false;
    const state = get();
    const entry: SnakeScore = { id: uid('score'), score: Math.floor(score), date: Date.now() };
    const sorted = [...state.snakeScores, entry].sort((a, b) => b.score - a.score || b.date - a.date);
    if (!sorted.slice(0, 10).some((item) => item.id === entry.id)) return false;
    const isNewBest = state.snakeScores.length === 0 || entry.score > state.snakeScores[0].score;
    set({ snakeScores: sorted.slice(0, 10) });
    get().notify(
      isNewBest
        ? {
            title: 'New Snake high score!',
            body: `You scored ${entry.score} point${entry.score === 1 ? '' : 's'} and took the top spot.`,
            appId: 'snake',
          }
        : {
            title: 'Snake score saved',
            body: `You scored ${entry.score} point${entry.score === 1 ? '' : 's'} — it made the top 10.`,
            appId: 'snake',
          },
    );
    return true;
  },

  clearSnakeScores: () => {
    set({ snakeScores: [] });
  },
}));

// Persist only durable slices. Window layout and z-order are intentionally session-only.
useOS.subscribe((state, previous) => {
  if (
    state.settings === previous.settings &&
    state.fs === previous.fs &&
    state.notifications === previous.notifications &&
    state.snakeScores === previous.snakeScores
  ) {
    return;
  }
  savePersistedState({
    version: 1,
    settings: state.settings,
    fs: state.fs,
    notifications: state.notifications,
    snakeScores: state.snakeScores,
  });
});

export function getPersistedSnapshot(state: OSStore) {
  return {
    version: 1 as const,
    settings: state.settings,
    fs: state.fs,
    notifications: state.notifications,
    snakeScores: state.snakeScores,
  };
}
