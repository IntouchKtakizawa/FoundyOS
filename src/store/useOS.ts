import { create } from 'zustand';
import { APP_ORDER, APPS } from '../config/apps';
import { getWorkArea } from '../config/layout';
import { clearBlobStore, copyBlob, deleteBlob, exportBlobs, getBlob, importBlobs, putBlob } from '../lib/blobStore';
import { appBus } from '../lib/bus';
import { DEFAULT_SETTINGS } from '../lib/defaultData';
import { CODE_EXTENSIONS, TEXT_EXTENSIONS, extensionOf, mimeForName } from '../lib/fileKinds';
import { uid } from '../lib/ids';
import {
  DEFAULT_PREFERENCES,
  clearSession,
  loadAppData,
  loadPreferences,
  loadSession,
  loadTrash,
  saveAppData,
  savePreferences,
  saveSession,
  saveTrash,
  sanitizePreferences,
} from '../lib/preferences';
import { loadPersistedState, savePersistedState } from '../lib/storage';
import {
  copyNode as vfsCopyNode,
  createBinaryFile,
  createFile as vfsCreateFile,
  createFolder as vfsCreateFolder,
  deleteNode as vfsDeleteNode,
  getNodeByPath,
  getNodePath,
  getSubtreeIds,
  moveNode as vfsMoveNode,
  renameNode as vfsRenameNode,
  restoreSubtree,
  snapshotSubtree,
  writeFile as vfsWriteFile,
} from '../lib/vfs';
import type {
  AppId,
  BackupFile,
  ClipboardState,
  FileSystemState,
  FSNode,
  LaunchData,
  OSNotification,
  Preferences,
  Rect,
  SessionSnapshot,
  Settings,
  Size,
  SnakeScore,
  SnapZone,
  TrashEntry,
  WindowState,
  WorkspaceId,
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

  // Schema-v2 durable slices
  preferences: Preferences;
  trash: TrashEntry[];
  appData: Record<string, unknown>;

  // Session-only window manager state
  windows: WindowState[];
  activeWindowId: AppId | null;
  nextZ: number;
  activeWorkspace: WorkspaceId;
  clipboard: ClipboardState | null;

  // Window actions
  openApp: (appId: AppId, options?: OpenAppOptions) => void;
  closeWindow: (appId: AppId) => void;
  focusWindow: (appId: AppId) => void;
  minimizeWindow: (appId: AppId) => void;
  toggleMaximize: (appId: AppId, area: Size) => void;
  moveWindow: (appId: AppId, x: number, y: number, area: Size) => void;
  resizeWindow: (appId: AppId, rect: Rect, area: Size) => void;
  snapWindow: (appId: AppId, zone: SnapZone, area: Size) => void;
  unsnapWindow: (appId: AppId, area: Size) => void;
  syncWorkArea: (area: Size) => void;
  openFileInEditor: (fileId: string) => void;
  openFolderInFiles: (folderId: string) => void;
  openTerminalAt: (cwd: string) => void;
  openFileWith: (fileId: string, appId: AppId) => void;
  minimizeAll: () => void;
  cycleWindows: (direction?: 1 | -1) => void;
  setActiveWorkspace: (workspaceId: WorkspaceId) => void;
  moveWindowToWorkspace: (appId: AppId, workspaceId: WorkspaceId) => void;

  // Settings actions
  updateSettings: (patch: Partial<Settings>) => void;
  resetSettings: () => void;

  // Preferences and customization
  updatePreferences: (patch: Partial<Preferences>) => void;
  resetPreferences: () => void;
  reorderDock: (from: number, to: number) => void;
  toggleDockApp: (appId: AppId) => void;
  reorderDesktop: (orderedIds: string[]) => void;
  installApp: (appId: AppId) => void;
  removeApp: (appId: AppId) => void;

  // App data slices
  saveAppState: (appId: AppId, data: unknown) => void;

  // Filesystem actions (throw FileSystemError on invalid operations)
  fsCreateFolder: (parentId: string, name: string) => FSNode;
  fsCreateFile: (parentId: string, name: string, content?: string, extra?: Partial<FSNode>) => FSNode;
  fsRenameNode: (id: string, name: string) => void;
  fsDeleteNode: (id: string) => void;
  fsWriteFile: (id: string, content: string) => void;
  fsUploadFile: (parentId: string, file: File, name?: string) => Promise<FSNode>;
  fsCopyNode: (id: string, targetParentId: string, options?: { name?: string; unique?: boolean }) => Promise<FSNode>;
  fsMoveNode: (id: string, targetParentId: string, name?: string) => void;
  fsDuplicateNode: (id: string) => Promise<FSNode>;
  fsRestoreTrash: (trashId: string, targetParentId?: string) => FSNode;
  fsDeleteForever: (trashId: string) => Promise<void>;
  fsEmptyTrash: () => Promise<void>;
  fsReadBlob: (id: string) => Promise<Blob | null>;

  // Clipboard and backup
  copyToClipboard: (nodeIds: string[], mode: 'copy' | 'cut', sourceFolderId: string) => void;
  clearClipboard: () => void;
  pasteClipboard: (targetParentId: string) => Promise<FSNode[]>;
  exportBackup: () => Promise<BackupFile>;
  importBackup: (backup: BackupFile) => Promise<void>;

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

function topVisibleWindow(windows: WindowState[], workspaceId?: WorkspaceId): WindowState | undefined {
  return windows
    .filter((window) => !window.minimized && (!workspaceId || (window.workspaceId ?? 'workspace-1') === workspaceId))
    .sort((a, b) => b.z - a.z)[0];
}

function sameRect(a: Rect, b: Rect): boolean {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

const persisted = loadPersistedState();
const initialPreferences = loadPreferences();
const initialTrash = loadTrash();
const initialAppData = loadAppData();
const restoredSession: SessionSnapshot | null = initialPreferences.restoreSession ? loadSession() : null;

function sessionFromState(state: Pick<OSStore, 'windows' | 'activeWindowId' | 'activeWorkspace'>): SessionSnapshot {
  return {
    version: 2,
    activeWorkspace: state.activeWorkspace,
    activeWindowId: state.activeWindowId,
    windows: state.windows.map((window) => ({
      appId: window.appId,
      x: window.x,
      y: window.y,
      width: window.width,
      height: window.height,
      minimized: window.minimized,
      maximized: window.maximized,
      workspaceId: window.workspaceId ?? 'workspace-1',
      launchData: window.launchData,
      ...(window.snap ? { snap: window.snap } : {}),
      ...(window.restoreRect ? { restoreRect: window.restoreRect } : {}),
    })),
  };
}

function restoreWindows(session: SessionSnapshot): WindowState[] {
  // Stacking order is derived from array position. The saved list keeps creation order, so the
  // active window can sit in the middle; move it to the end to guarantee it is on top after a
  // restore (otherwise it would render underneath later-opened windows while still reporting focus).
  const ordered = [...session.windows];
  if (session.activeWindowId) {
    const activeIndex = ordered.findIndex((window) => window.appId === session.activeWindowId);
    if (activeIndex >= 0 && activeIndex < ordered.length - 1) ordered.push(...ordered.splice(activeIndex, 1));
  }
  return ordered.map((window, index) => ({
    ...window,
    id: window.appId,
    z: 10 + index,
    workspaceId: window.workspaceId ?? 'workspace-1',
  }));
}

const restoredWindows = restoredSession ? restoreWindows(restoredSession) : [];

/** Compute a snapped rect for a work area. Top snaps act as maximize. */
function rectForSnap(zone: SnapZone, area: Size): Rect {
  const halfWidth = Math.round(area.width / 2);
  const halfHeight = Math.round(area.height / 2);
  switch (zone) {
    case 'left':
      return { x: 0, y: 0, width: halfWidth, height: area.height };
    case 'right':
      return { x: halfWidth, y: 0, width: area.width - halfWidth, height: area.height };
    case 'top-left':
      return { x: 0, y: 0, width: halfWidth, height: halfHeight };
    case 'top-right':
      return { x: halfWidth, y: 0, width: area.width - halfWidth, height: halfHeight };
    case 'bottom-left':
      return { x: 0, y: halfHeight, width: halfWidth, height: area.height - halfHeight };
    case 'bottom-right':
      return { x: halfWidth, y: halfHeight, width: area.width - halfWidth, height: area.height - halfHeight };
    case 'bottom':
      return { x: 0, y: halfHeight, width: area.width, height: area.height - halfHeight };
    case 'top':
    default:
      return { x: 0, y: 0, width: area.width, height: area.height };
  }
}

export const useOS = create<OSStore>()((set, get) => ({
  settings: persisted.settings,
  fs: persisted.fs,
  notifications: persisted.notifications,
  snakeScores: persisted.snakeScores,
  preferences: initialPreferences,
  trash: initialTrash,
  appData: initialAppData,

  windows: restoredWindows,
  activeWindowId: restoredSession?.activeWindowId ?? null,
  nextZ: 10 + restoredWindows.length,
  activeWorkspace: restoredSession?.activeWorkspace ?? 'workspace-1',
  clipboard: null,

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
                workspaceId: state.activeWorkspace,
                launchData: options.launch ?? window.launchData,
              }
            : window,
        ),
        activeWindowId: existing.id,
        nextZ: zIndex + 1,
      });
      appBus.emit('app:opened', { appId });
      if (options.launch && options.launch.kind === 'file') appBus.emit('file:opened', { fileId: options.launch.fileId, appId });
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
      workspaceId: state.activeWorkspace,
    };
    set({
      windows: [...state.windows, window],
      activeWindowId: appId,
      nextZ: zIndex + 1,
    });
    appBus.emit('app:opened', { appId });
    if (options.launch && options.launch.kind === 'file') appBus.emit('file:opened', { fileId: options.launch.fileId, appId });
  },

  closeWindow: (appId) => {
    const state = get();
    if (!state.windows.some((window) => window.id === appId)) return;
    const windows = state.windows.filter((window) => window.id !== appId);
    set({
      windows,
      activeWindowId: topVisibleWindow(windows, state.activeWorkspace)?.id ?? null,
    });
    appBus.emit('app:closed', { appId });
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
      activeWindowId: topVisibleWindow(windows, state.activeWorkspace)?.id ?? null,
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
        target.restoreRect ?? target.preSnapRect ?? {
          x: Math.round((area.width - definition.defaultSize.width) / 2),
          y: Math.round((area.height - definition.defaultSize.height) / 2),
          ...definition.defaultSize,
        },
        area,
        definition.minSize,
      );
      updated = {
        ...target,
        ...restore,
        maximized: false,
        snap: undefined,
        preSnapRect: undefined,
        restoreRect: undefined,
        minimized: false,
        z: zIndex,
      };
    } else {
      updated = {
        ...target,
        restoreRect: { x: target.x, y: target.y, width: target.width, height: target.height },
        x: 0,
        y: 0,
        width: area.width,
        height: area.height,
        maximized: true,
        snap: undefined,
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
    const clearsSnap = Boolean(target.snap || target.preSnapRect);
    if (nextX === target.x && nextY === target.y && !clearsSnap) return;
    set({
      windows: state.windows.map((window) =>
        window.id === appId ? { ...window, x: nextX, y: nextY, snap: undefined, preSnapRect: undefined } : window,
      ),
    });
  },

  resizeWindow: (appId, rect, area) => {
    const state = get();
    const target = state.windows.find((window) => window.id === appId);
    if (!target || target.maximized || target.minimized) return;
    const fitted = fitRect(rect, area, APPS[target.appId].minSize);
    if (sameRect(fitted, target) && !target.snap) return;
    set({
      windows: state.windows.map((window) =>
        window.id === appId ? { ...window, ...fitted, snap: undefined } : window,
      ),
    });
  },

  snapWindow: (appId, zone, area) => {
    const state = get();
    const target = state.windows.find((window) => window.id === appId);
    if (!target || target.minimized) return;
    const baseRect = target.preSnapRect ?? target.restoreRect ?? {
      x: target.x,
      y: target.y,
      width: target.width,
      height: target.height,
    };
    const rect = rectForSnap(zone, area);
    const zIndex = state.nextZ;
    set({
      windows: state.windows.map((window) =>
        window.id === appId
          ? {
              ...window,
              ...rect,
              snap: zone,
              maximized: zone === 'top',
              preSnapRect: target.snap ? target.preSnapRect ?? baseRect : baseRect,
              restoreRect: zone === 'top' ? (target.snap ? target.restoreRect ?? baseRect : baseRect) : undefined,
              z: zIndex,
            }
          : window,
      ),
      activeWindowId: appId,
      nextZ: zIndex + 1,
    });
    appBus.emit('fs:changed', { reason: 'window-snapped' });
  },

  unsnapWindow: (appId, area) => {
    const state = get();
    const target = state.windows.find((window) => window.id === appId);
    if (!target || !target.snap) return;
    const definition = APPS[target.appId];
    const restore = fitRect(target.preSnapRect ?? target.restoreRect ?? { x: 80, y: 60, ...definition.defaultSize }, area, definition.minSize);
    set({
      windows: state.windows.map((window) =>
        window.id === appId
          ? { ...window, ...restore, snap: undefined, preSnapRect: undefined, maximized: false, restoreRect: undefined }
          : window,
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
      if (window.snap) {
        const next = { ...window, ...rectForSnap(window.snap, area) };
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

  openFileWith: (fileId, appId) => {
    get().openApp(appId, {
      area: getWorkArea(),
      launch: { kind: 'file', appId, fileId, requestId: nextRequestId() },
    });
  },

  minimizeAll: () => {
    const state = get();
    if (!state.windows.length) return;
    set({
      windows: state.windows.map((window) =>
        (window.workspaceId ?? 'workspace-1') === state.activeWorkspace ? { ...window, minimized: true } : window,
      ),
      activeWindowId: null,
    });
  },

  cycleWindows: (direction = 1) => {
    const state = get();
    const visible = state.windows
      .filter((window) => !window.minimized && (window.workspaceId ?? 'workspace-1') === state.activeWorkspace)
      .sort((a, b) => b.z - a.z);
    if (visible.length < 2) return;
    const currentIndex = visible.findIndex((window) => window.id === state.activeWindowId);
    const nextIndex = (currentIndex + direction + visible.length) % visible.length;
    get().focusWindow(visible[nextIndex].appId);
  },

  setActiveWorkspace: (workspaceId) => {
    const state = get();
    if (state.activeWorkspace === workspaceId) return;
    set({
      activeWorkspace: workspaceId,
      activeWindowId: topVisibleWindow(state.windows, workspaceId)?.id ?? null,
    });
  },

  moveWindowToWorkspace: (appId, workspaceId) => {
    const state = get();
    set({
      windows: state.windows.map((window) =>
        window.id === appId ? { ...window, workspaceId } : window,
      ),
      activeWindowId: state.activeWindowId === appId ? topVisibleWindow(state.windows.filter((w) => w.id !== appId), state.activeWorkspace)?.id ?? null : state.activeWindowId,
    });
  },

  updateSettings: (patch) => {
    set({ settings: { ...get().settings, ...patch } });
  },

  resetSettings: () => {
    set({ settings: { ...DEFAULT_SETTINGS } });
  },

  updatePreferences: (patch) => {
    const next = sanitizePreferences({ ...get().preferences, ...patch });
    set({ preferences: next });
  },

  resetPreferences: () => {
    set({
      preferences: sanitizePreferences({
        ...DEFAULT_PREFERENCES,
        dockApps: [...DEFAULT_PREFERENCES.dockApps],
        desktopOrder: [...DEFAULT_PREFERENCES.desktopOrder],
      }),
    });
  },

  reorderDock: (from, to) => {
    const state = get();
    const dockApps = [...state.preferences.dockApps];
    if (from < 0 || to < 0 || from >= dockApps.length || to >= dockApps.length || from === to) return;
    const [moved] = dockApps.splice(from, 1);
    dockApps.splice(to, 0, moved);
    set({ preferences: { ...state.preferences, dockApps } });
  },

  toggleDockApp: (appId) => {
    const state = get();
    const hidden = state.preferences.dockHidden.includes(appId);
    const dockApps = [...state.preferences.dockApps];
    if (hidden) {
      if (!dockApps.includes(appId)) dockApps.push(appId);
    } else {
      // Always keep the original seven dock apps visible on compact screens.
      const original = APP_ORDER.slice(0, 7);
      if (original.includes(appId)) return;
    }
    set({
      preferences: {
        ...state.preferences,
        dockApps,
        dockHidden: hidden ? state.preferences.dockHidden.filter((id) => id !== appId) : [...state.preferences.dockHidden, appId],
      },
    });
  },

  reorderDesktop: (orderedIds) => {
    set({ preferences: { ...get().preferences, desktopOrder: orderedIds } });
    appBus.emit('desktop:arrange', { ordered: orderedIds });
  },

  installApp: (appId) => {
    const state = get();
    set({
      preferences: {
        ...state.preferences,
        removedApps: state.preferences.removedApps.filter((id) => id !== appId),
        dockApps: state.preferences.dockApps.includes(appId) ? state.preferences.dockApps : [...state.preferences.dockApps, appId],
        dockHidden: state.preferences.dockHidden.filter((id) => id !== appId),
      },
    });
  },

  removeApp: (appId) => {
    const state = get();
    if (APPS[appId].core) return;
    if (state.windows.some((window) => window.appId === appId)) {
      set({ windows: state.windows.filter((window) => window.appId !== appId) });
    }
    set({
      preferences: {
        ...state.preferences,
        removedApps: state.preferences.removedApps.includes(appId) ? state.preferences.removedApps : [...state.preferences.removedApps, appId],
      },
    });
  },

  saveAppState: (appId, data) => {
    set({ appData: { ...get().appData, [appId]: data } });
  },

  fsCreateFolder: (parentId, name) => {
    const result = vfsCreateFolder(get().fs, parentId, name);
    set({ fs: result.fs });
    appBus.emit('fs:changed', { reason: 'create-folder' });
    return result.node;
  },

  fsCreateFile: (parentId, name, content = '', extra) => {
    const result = vfsCreateFile(get().fs, parentId, name, content, extra);
    set({ fs: result.fs });
    appBus.emit('fs:changed', { reason: 'create-file' });
    return result.node;
  },

  fsRenameNode: (id, name) => {
    set({ fs: vfsRenameNode(get().fs, id, name) });
    appBus.emit('fs:changed', { reason: 'rename' });
  },

  fsDeleteNode: (id) => {
    const state = get();
    const node = state.fs.nodes[id];
    if (!node) throw new Error('That item no longer exists.');
    // Validate deletion first (throws for root/missing), then keep a Recycle Bin snapshot.
    const nextFs = vfsDeleteNode(state.fs, id);
    // The entry id is the deleted root node's id: restoreSubtree looks the subtree root up by it,
    // and the persisted Recycle Bin only accepts entries whose nodes contain nodes[entry.id].
    const entry: TrashEntry = {
      id: node.id,
      name: node.name,
      type: node.type,
      originalParentId: node.parentId ?? state.fs.rootId,
      originalPath: getNodePath(state.fs, id),
      deletedAt: Date.now(),
      nodes: snapshotSubtree(state.fs, id),
    };
    set({
      fs: nextFs,
      trash: [entry, ...state.trash.filter((item) => item.id !== entry.id)].slice(0, 200),
    });
    appBus.emit('fs:changed', { reason: 'delete' });
  },

  fsWriteFile: (id, content) => {
    set({ fs: vfsWriteFile(get().fs, id, content) });
    appBus.emit('file:saved', { fileId: id, source: 'files' });
  },

  fsUploadFile: async (parentId, file, name) => {
    const filename = name ?? file.name;
    const ext = extensionOf(filename);
    const textual = file.type.startsWith('text/') || file.type === 'application/json' || TEXT_EXTENSIONS.has(ext) || CODE_EXTENSIONS.has(ext) || ext === '';
    const aboutText = file.size <= 200_000 && (textual || file.type === '');
    if (aboutText) {
      let content = '';
      try {
        content = await file.text();
      } catch {
        content = '';
      }
      return get().fsCreateFile(parentId, filename, content, {
        mime: file.type || mimeForName(filename),
        size: file.size,
        storage: 'local',
      });
    }
    const state = get();
    if (state.fs.nodes[parentId]?.type !== 'folder') throw new Error('The destination folder no longer exists.');
    // Create metadata only after the blob is safely stored, so a failed upload never leaves a broken file.
    const meta = createBinaryFile(state.fs, parentId, filename, { mime: file.type || mimeForName(filename), size: file.size });
    const stored = await putBlob(meta.node.id, file);
    if (!stored) throw new Error('Browser blob storage is unavailable. The file was not uploaded.');
    set({ fs: { ...state.fs, nodes: { ...state.fs.nodes, [meta.node.id]: meta.node } } });
    appBus.emit('fs:changed', { reason: 'upload' });
    return meta.node;
  },

  fsCopyNode: async (id, targetParentId, options = {}) => {
    const state = get();
    const result = vfsCopyNode(state.fs, id, targetParentId, options);
    for (const [oldId, newId] of Object.entries(result.idMap)) {
      const node = state.fs.nodes[oldId];
      if (node?.storage === 'idb') {
        const copied = await copyBlob(oldId, newId);
        if (!copied) throw new Error('The file data could not be copied from browser storage.');
      }
    }
    set({ fs: result.fs });
    appBus.emit('fs:changed', { reason: 'copy' });
    return result.node;
  },

  fsMoveNode: (id, targetParentId, name) => {
    set({ fs: vfsMoveNode(get().fs, id, targetParentId, name) });
    appBus.emit('fs:changed', { reason: 'move' });
  },

  fsDuplicateNode: async (id) => {
    const node = get().fs.nodes[id];
    if (!node?.parentId) throw new Error('That item cannot be duplicated.');
    return get().fsCopyNode(id, node.parentId, { unique: true });
  },

  fsRestoreTrash: (trashId, targetParentId) => {
    const state = get();
    const entry = state.trash.find((item) => item.id === trashId);
    if (!entry) throw new Error('That Recycle Bin item no longer exists.');
    let parentId = targetParentId ?? entry.originalParentId;
    const parent = state.fs.nodes[parentId];
    if (!parent || parent.type !== 'folder') {
      parentId = getNodeByPath(state.fs, '/home/foundy')?.id ?? state.fs.rootId;
    }
    const result = restoreSubtree(state.fs, entry.id, entry.nodes, parentId);
    set({
      fs: result.fs,
      trash: state.trash.filter((item) => item.id !== trashId),
    });
    appBus.emit('fs:changed', { reason: 'restore' });
    return result.node;
  },

  fsDeleteForever: async (trashId) => {
    const state = get();
    const entry = state.trash.find((item) => item.id === trashId);
    if (!entry) return;
    set({ trash: state.trash.filter((item) => item.id !== trashId) });
    await Promise.all(
      Object.values(entry.nodes)
        .filter((node) => node.storage === 'idb')
        .map((node) => deleteBlob(node.id)),
    );
  },

  fsEmptyTrash: async () => {
    const state = get();
    const ids = state.trash.flatMap((entry) =>
      Object.values(entry.nodes)
        .filter((node) => node.storage === 'idb')
        .map((node) => node.id),
    );
    set({ trash: [] });
    await Promise.all(ids.map((id) => deleteBlob(id)));
  },

  fsReadBlob: (id) => getBlob(id),

  copyToClipboard: (nodeIds, mode, sourceFolderId) => {
    if (nodeIds.length === 0) return;
    set({ clipboard: { mode, nodeIds: [...nodeIds], sourceFolderId } });
  },

  clearClipboard: () => set({ clipboard: null }),

  pasteClipboard: async (targetParentId) => {
    const clipboard = get().clipboard;
    if (!clipboard) return [];
    const results: FSNode[] = [];
    for (const sourceId of clipboard.nodeIds) {
      if (!get().fs.nodes[sourceId]) continue;
      if (clipboard.mode === 'cut') {
        try {
          get().fsMoveNode(sourceId, targetParentId);
          results.push(get().fs.nodes[sourceId]);
        } catch (error) {
          // Pasting into the same folder is a harmless no-op; real conflicts surface to the caller.
          if (clipboard.sourceFolderId !== targetParentId) throw error;
        }
      } else {
        results.push(await get().fsCopyNode(sourceId, targetParentId, { unique: true }));
      }
    }
    if (clipboard.mode === 'cut') set({ clipboard: null });
    return results;
  },

  exportBackup: async () => {
    const state = get();
    return {
      format: 'foundyos-backup',
      version: 2,
      createdAt: Date.now(),
      appVersion: '1.1.0',
      legacy: getPersistedSnapshot(state),
      preferences: state.preferences,
      trash: state.trash,
      appData: state.appData,
      blobs: await exportBlobs(),
    };
  },

  importBackup: async (backup) => {
    if (!backup || backup.format !== 'foundyos-backup' || backup.version !== 2) {
      throw new Error('This is not a valid FoundyOS backup file.');
    }
    // Import blobs first; only replace filesystem metadata once bytes are available.
    await clearBlobStore();
    await importBlobs(backup.blobs ?? []);
    const state = get();
    set({
      fs: backup.legacy.fs,
      settings: { ...DEFAULT_SETTINGS, ...backup.legacy.settings },
      notifications: Array.isArray(backup.legacy.notifications) ? backup.legacy.notifications : [],
      snakeScores: Array.isArray(backup.legacy.snakeScores) ? backup.legacy.snakeScores : [],
      preferences: sanitizePreferences(backup.preferences),
      trash: Array.isArray(backup.trash) ? backup.trash : [],
      appData: backup.appData && typeof backup.appData === 'object' ? backup.appData : {},
      clipboard: null,
      windows: state.windows.filter((window) => APPS[window.appId] && !(backup.preferences?.removedApps ?? []).includes(window.appId)),
    });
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
    appBus.emit('notification:created', { title: note.title });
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

// Legacy persistence: only the v1 durable slices, exactly as before.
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

// Schema-v2 slices are stored independently so a corrupt slice in one cannot damage another.
useOS.subscribe((state, previous) => {
  if (state.preferences !== previous.preferences) {
    savePreferences(state.preferences);
    if (!state.preferences.restoreSession) clearSession();
  }
  if (state.trash !== previous.trash) saveTrash(state.trash);
  if (state.appData !== previous.appData) saveAppData(state.appData);
  // Optional session restore is off by default; window changes never touch durable storage in that mode.
  if (
    state.preferences.restoreSession &&
    (state.windows !== previous.windows ||
      state.activeWindowId !== previous.activeWindowId ||
      state.activeWorkspace !== previous.activeWorkspace)
  ) {
    saveSession(sessionFromState(state));
  }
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
