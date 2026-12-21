import { create } from 'zustand';
import { APPS } from '../config/apps';
import { getWorkArea } from '../config/layout';
import { DEFAULT_SETTINGS } from '../lib/defaultData';
import { uid } from '../lib/ids';
import {
  copyNode as vfsCopyNode,
  createFile as vfsCreateFile,
  createFolder as vfsCreateFolder,
  deleteFromTrash as vfsDeleteFromTrash,
  deleteNode as vfsDeleteNode,
  duplicateNode as vfsDuplicateNode,
  emptyTrash as vfsEmptyTrash,
  getTrashedNodes,
  isNodeTrashed,
  moveNode as vfsMoveNode,
  renameNode as vfsRenameNode,
  restoreFromTrash as vfsRestoreFromTrash,
  trashNode as vfsTrashNode,
  writeFile as vfsWriteFile,
} from '../lib/vfs';
import type { CopyOptions } from '../lib/vfs';
import {
  getSaveError,
  loadPersistedState,
  savePersistedState,
} from '../lib/storage';
import type {
  AppId,
  FileSystemState,
  FSNode,
  LaunchData,
  OSNotification,
  PersistedState,
  PersistedWindow,
  Rect,
  Settings,
  SettingsSection,
  Size,
  SnapPosition,
  SnakeScore,
  TaskItem,
  TaskPriority,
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

export interface TaskInput {
  title: string;
  priority?: TaskPriority;
  category?: string;
  dueDate?: string | null;
}

export type TaskPatch = Partial<Pick<TaskItem, 'title' | 'done' | 'priority' | 'category' | 'dueDate'>>;

export interface OSStore {
  // Persisted slices
  settings: Settings;
  fs: FileSystemState;
  notifications: OSNotification[];
  snakeScores: SnakeScore[];
  favorites: string[];
  tasks: TaskItem[];

  // Runtime-only state
  windows: WindowState[];
  activeWindowId: AppId | null;
  nextZ: number;
  persistenceError: string | null;

  // Window actions
  openApp: (appId: AppId, options?: OpenAppOptions) => void;
  closeWindow: (appId: AppId) => void;
  focusWindow: (appId: AppId) => void;
  minimizeWindow: (appId: AppId) => void;
  toggleMaximize: (appId: AppId, area: Size) => void;
  moveWindow: (appId: AppId, x: number, y: number, area: Size) => void;
  resizeWindow: (appId: AppId, rect: Rect, area: Size) => void;
  snapWindow: (appId: AppId, position: SnapPosition, area: Size) => void;
  cycleWindows: () => void;
  syncWorkArea: (area: Size) => void;
  openFileInEditor: (fileId: string) => void;
  openFolderInFiles: (folderId: string) => void;
  openTerminalAt: (cwd: string) => void;
  openSettings: (section: SettingsSection) => void;
  minimizeAll: () => void;

  // Settings actions
  updateSettings: (patch: Partial<Settings>) => void;
  resetSettings: () => void;

  // Filesystem actions (throw FileSystemError on invalid operations)
  fsCreateFolder: (parentId: string, name: string) => FSNode;
  fsCreateFile: (parentId: string, name: string, content?: string) => FSNode;
  fsRenameNode: (id: string, name: string) => void;
  /** Permanently delete a node and its subtree (used by terminal `rm`). */
  fsDeleteNode: (id: string) => void;
  fsWriteFile: (id: string, content: string) => void;
  fsTrashNode: (id: string) => void;
  fsRestoreFromTrash: (id: string) => FSNode;
  fsDeleteTrashed: (id: string) => void;
  fsEmptyTrash: () => number;
  fsCopyNode: (id: string, targetParentId: string, options?: CopyOptions) => FSNode;
  fsMoveNode: (id: string, targetParentId: string, options?: { name?: string }) => FSNode;
  fsDuplicateNode: (id: string) => FSNode;
  fsToggleFavorite: (id: string) => void;

  // Tasks
  addTask: (input: TaskInput) => TaskItem;
  toggleTask: (id: string) => void;
  updateTask: (id: string, patch: TaskPatch) => void;
  deleteTask: (id: string) => void;
  clearCompletedTasks: () => number;

  // Notifications
  notify: (input: NotificationInput) => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  clearNotifications: () => void;

  // Snake scores
  addSnakeScore: (score: number) => boolean;
  clearSnakeScores: () => void;

  // Backup restore
  importPersistedState: (state: PersistedState) => void;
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

function activeFavoriteIds(fs: FileSystemState, ids: string[] | undefined): string[] {
  if (!ids || ids.length === 0) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    const node = fs.nodes[id];
    if (node && node.id !== fs.rootId && !isNodeTrashed(fs, id)) result.push(id);
  }
  return result;
}

/** Build the opt-in window layout slice from live windows. */
function toPersistedWindows(windows: WindowState[]): PersistedWindow[] {
  return windows.map((window) => {
    const entry: PersistedWindow = {
      appId: window.appId,
      x: window.x,
      y: window.y,
      width: window.width,
      height: window.height,
      minimized: window.minimized,
      maximized: window.maximized,
    };
    if (window.restoreRect) entry.restoreRect = { ...window.restoreRect };
    if (window.snapped) entry.snapped = window.snapped;
    return entry;
  });
}

function hydrateWindows(persisted: PersistedState, area: Size): WindowState[] {
  if (persisted.settings.sessionRestore !== true || !persisted.session?.length) return [];
  const windows: WindowState[] = [];
  persisted.session.forEach((entry, index) => {
    const definition = APPS[entry.appId];
    if (!definition) return;
    const fitted = entry.maximized
      ? { x: 0, y: 0, width: area.width, height: area.height }
      : fitRect(entry, area, definition.minSize);
    const window: WindowState = {
      id: entry.appId,
      appId: entry.appId,
      ...fitted,
      minimized: entry.minimized,
      maximized: entry.maximized,
      z: 10 + index,
      launchData: null,
      snapped: entry.snapped ?? null,
    };
    const restoreRect = entry.restoreRect
      ? fitRect(entry.restoreRect, area, definition.minSize)
      : undefined;
    if (restoreRect) window.restoreRect = restoreRect;
    windows.push(window);
  });
  return windows;
}

const persisted = loadPersistedState();
const initialArea = getWorkArea();
const initialWindows = hydrateWindows(persisted, initialArea);
const initialActive = topVisibleWindow(initialWindows)?.id ?? null;

export const useOS = create<OSStore>()((set, get) => ({
  settings: persisted.settings,
  fs: persisted.fs,
  notifications: persisted.notifications,
  snakeScores: persisted.snakeScores,
  favorites: activeFavoriteIds(persisted.fs, persisted.favorites),
  tasks: persisted.tasks ?? [],

  windows: initialWindows,
  activeWindowId: initialActive,
  nextZ: 10 + initialWindows.length,
  persistenceError: null,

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
      updated = { ...target, ...restore, maximized: false, restoreRect: undefined, snapped: null, minimized: false, z: zIndex };
    } else {
      updated = {
        ...target,
        restoreRect: { x: target.x, y: target.y, width: target.width, height: target.height },
        x: 0,
        y: 0,
        width: area.width,
        height: area.height,
        maximized: true,
        snapped: null,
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

  snapWindow: (appId, position, area) => {
    const state = get();
    const target = state.windows.find((window) => window.id === appId);
    if (!target) return;
    const definition = APPS[target.appId];
    const half = Math.floor(area.width / 2);
    const canSplit = area.width >= Math.min(definition.minSize.width, area.width) * 2;
    const rect: Rect = canSplit
      ? {
          x: position === 'left' ? 0 : area.width - half,
          y: 0,
          width: half,
          height: area.height,
        }
      : { x: 0, y: 0, width: area.width, height: area.height };
    const baseRect = target.restoreRect && target.snapped
      ? target.restoreRect
      : { x: target.x, y: target.y, width: target.width, height: target.height };
    const restoreRect = fitRect(baseRect, area, definition.minSize);
    const zIndex = state.nextZ;
    const updated: WindowState = {
      ...target,
      ...rect,
      restoreRect,
      maximized: false,
      snapped: position,
      minimized: false,
      z: zIndex,
    };
    set({
      windows: state.windows.map((window) => (window.id === appId ? updated : window)),
      activeWindowId: appId,
      nextZ: zIndex + 1,
    });
  },

  cycleWindows: () => {
    const state = get();
    const visible = state.windows.filter((window) => !window.minimized).sort((a, b) => b.z - a.z);
    if (visible.length < 2) return;
    const next = visible[1];
    const zIndex = state.nextZ;
    set({
      windows: state.windows.map((window) =>
        window.id === next.id ? { ...window, z: zIndex } : window,
      ),
      activeWindowId: next.id,
      nextZ: zIndex + 1,
    });
  },

  moveWindow: (appId, x, y, area) => {
    const state = get();
    const target = state.windows.find((window) => window.id === appId);
    if (!target || target.minimized || target.maximized) return;
    const nextX = clamp(Math.round(x), 0, area.width - target.width);
    const nextY = clamp(Math.round(y), 0, area.height - target.height);
    if (nextX === target.x && nextY === target.y && !target.snapped) return;
    set({
      windows: state.windows.map((window) =>
        window.id === appId ? { ...window, x: nextX, y: nextY, snapped: null, restoreRect: undefined } : window,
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
        window.id === appId ? { ...window, ...fitted, snapped: null, restoreRect: undefined } : window,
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

  openSettings: (section) => {
    get().openApp('settings', {
      area: getWorkArea(),
      launch: { kind: 'settings', section, requestId: nextRequestId() },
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
    const next: Settings = { ...get().settings, ...patch };
    for (const key of Object.keys(next) as Array<keyof Settings>) {
      const value = next[key];
      // Optional keys equal to their defaults are removed so they match sanitizeSettings output.
      if (
        value === undefined ||
        ((key === 'sessionRestore' || key === 'doNotDisturb') && value === false) ||
        (key === 'interfaceScale' && value === 100) ||
        (key === 'dockSize' && value === 'medium')
      ) {
        delete next[key];
      }
    }
    set({ settings: next });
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
    const nextFs = vfsDeleteNode(get().fs, id);
    set({
      fs: nextFs,
      favorites: get().favorites.filter((favoriteId) => Boolean(nextFs.nodes[favoriteId])),
    });
  },

  fsWriteFile: (id, content) => {
    set({ fs: vfsWriteFile(get().fs, id, content) });
  },

  fsTrashNode: (id) => {
    const nextFs = vfsTrashNode(get().fs, id);
    set({ fs: nextFs });
  },

  fsRestoreFromTrash: (id) => {
    const result = vfsRestoreFromTrash(get().fs, id);
    set({ fs: result.fs });
    return result.node;
  },

  fsDeleteTrashed: (id) => {
    const nextFs = vfsDeleteFromTrash(get().fs, id);
    set({
      fs: nextFs,
      favorites: get().favorites.filter((favoriteId) => Boolean(nextFs.nodes[favoriteId])),
    });
  },

  fsEmptyTrash: () => {
    const state = get();
    const count = getTrashedNodes(state.fs).length;
    if (count === 0) return 0;
    const nextFs = vfsEmptyTrash(state.fs);
    set({
      fs: nextFs,
      favorites: activeFavoriteIds(nextFs, state.favorites),
    });
    return count;
  },

  fsCopyNode: (id, targetParentId, options) => {
    const result = vfsCopyNode(get().fs, id, targetParentId, options);
    set({ fs: result.fs });
    return result.node;
  },

  fsMoveNode: (id, targetParentId, options) => {
    const result = vfsMoveNode(get().fs, id, targetParentId, options);
    set({ fs: result.fs });
    return result.node;
  },

  fsDuplicateNode: (id) => {
    const result = vfsDuplicateNode(get().fs, id);
    set({ fs: result.fs });
    return result.node;
  },

  fsToggleFavorite: (id) => {
    const state = get();
    const node = state.fs.nodes[id];
    if (!node || node.id === state.fs.rootId || isNodeTrashed(state.fs, id)) return;
    const has = state.favorites.includes(id);
    set({
      favorites: has ? state.favorites.filter((favoriteId) => favoriteId !== id) : [...state.favorites, id],
    });
  },

  addTask: (input) => {
    const state = get();
    const title = input.title.trim();
    if (!title) throw new Error('Task title cannot be empty.');
    if (state.tasks.length >= 500) throw new Error('You can keep up to 500 tasks.');
    const task: TaskItem = {
      id: uid('task'),
      title: title.slice(0, 200),
      done: false,
      priority: input.priority ?? 'medium',
      category: input.category?.trim().slice(0, 40) || 'General',
      dueDate: input.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(input.dueDate) ? input.dueDate : null,
      createdAt: Date.now(),
    };
    set({ tasks: [task, ...state.tasks] });
    return task;
  },

  toggleTask: (id) => {
    set({ tasks: get().tasks.map((task) => (task.id === id ? { ...task, done: !task.done } : task)) });
  },

  updateTask: (id, patch) => {
    set({
      tasks: get().tasks.map((task) => {
        if (task.id !== id) return task;
        const next = { ...task, ...patch };
        if (typeof next.title === 'string') {
          const title = next.title.trim().slice(0, 200);
          next.title = title || task.title;
        }
        if (next.dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(next.dueDate)) next.dueDate = null;
        if (typeof next.category === 'string') next.category = next.category.trim().slice(0, 40) || 'General';
        return next;
      }),
    });
  },

  deleteTask: (id) => {
    set({ tasks: get().tasks.filter((task) => task.id !== id) });
  },

  clearCompletedTasks: () => {
    const state = get();
    const remaining = state.tasks.filter((task) => !task.done);
    const removed = state.tasks.length - remaining.length;
    if (removed > 0) set({ tasks: remaining });
    return removed;
  },

  notify: (input) => {
    if (get().settings.doNotDisturb === true) return;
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

  importPersistedState: (state) => {
    const favorites = activeFavoriteIds(state.fs, state.favorites);
    set({
      settings: { ...state.settings },
      fs: state.fs,
      notifications: state.notifications,
      snakeScores: state.snakeScores,
      favorites,
      tasks: state.tasks ?? [],
      persistenceError: null,
    });
  },
}));

/**
 * Durable snapshot. Optional v1.1 slices are written only when they carry data,
 * so snapshots keep the original five-key shape until a feature is used.
 * Window layout is written only when the user enables session restore.
 */
export function buildPersistedState(state: {
  settings: Settings;
  fs: FileSystemState;
  notifications: OSNotification[];
  snakeScores: SnakeScore[];
  favorites: string[];
  tasks: TaskItem[];
  windows: WindowState[];
}): PersistedState {
  const snapshot: PersistedState = {
    version: 1,
    settings: state.settings,
    fs: state.fs,
    notifications: state.notifications,
    snakeScores: state.snakeScores,
  };
  if (state.favorites.length > 0) snapshot.favorites = state.favorites;
  if (state.tasks.length > 0) snapshot.tasks = state.tasks;
  if (state.settings.sessionRestore === true && state.windows.length > 0) {
    snapshot.session = toPersistedWindows(state.windows);
  }
  return snapshot;
}

// Persist durable slices. Window layout is session-only unless session restore is on.
useOS.subscribe((state, previous) => {
  const durableChanged =
    state.settings !== previous.settings ||
    state.fs !== previous.fs ||
    state.notifications !== previous.notifications ||
    state.snakeScores !== previous.snakeScores ||
    state.favorites !== previous.favorites ||
    state.tasks !== previous.tasks;
  const sessionChanged =
    state.settings.sessionRestore === true &&
    (state.windows !== previous.windows || previous.settings.sessionRestore !== true);
  if (!durableChanged && !sessionChanged) return;

  const ok = savePersistedState(
    buildPersistedState({
      settings: state.settings,
      fs: state.fs,
      notifications: state.notifications,
      snakeScores: state.snakeScores,
      favorites: state.favorites,
      tasks: state.tasks,
      windows: state.windows,
    }),
  );
  if (!ok) {
    const message = getSaveError() ?? 'FoundyOS could not save your latest change.';
    if (useOS.getState().persistenceError !== message) {
      useOS.setState({ persistenceError: message });
    }
  } else if (useOS.getState().persistenceError !== null) {
    useOS.setState({ persistenceError: null });
  }
});

export function getPersistedSnapshot(state: OSStore): PersistedState {
  return buildPersistedState(state);
}
