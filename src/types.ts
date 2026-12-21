export type AppId =
  | 'files'
  | 'terminal'
  | 'editor'
  | 'calculator'
  | 'monitor'
  | 'settings'
  | 'snake'
  | 'notes'
  | 'code'
  | 'paint'
  | 'media'
  | 'photos'
  | 'calendar'
  | 'tasks'
  | 'clock'
  | 'store'
  | 'help';

export type ThemeMode = 'dark' | 'light' | 'system';
export type ResolvedTheme = 'dark' | 'light';
export type WallpaperId = 'aurora' | 'sunset' | 'ocean' | 'forest';
export type AccentId = 'violet' | 'blue' | 'teal' | 'rose' | 'amber';

/** Legacy appearance settings (persisted in foundyos.state.v1). */
export interface Settings {
  theme: ThemeMode;
  wallpaper: WallpaperId;
  accent: AccentId;
  reduceMotion: boolean;
  highContrast: boolean;
  largeText: boolean;
  reduceTransparency: boolean;
}

/** Schema-v2 personalization and shell preferences (persisted separately). */
export interface Preferences {
  lockOnStart: boolean;
  wallpaperFit: 'cover' | 'contain';
  customWallpaper: boolean;
  customWallpaperName: string;
  restoreSession: boolean;
  desktopOrder: string[];
  dockApps: AppId[];
  dockHidden: AppId[];
  removedApps: AppId[];
  notifyReminders: boolean;
  analyticsLocalOnly: boolean;
  iconSize: 'small' | 'medium' | 'large';
  dockMagnify: boolean;
}

export type SnapZone =
  | 'left'
  | 'right'
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right'
  | 'top'
  | 'bottom';

export type WorkspaceId = 'workspace-1' | 'workspace-2' | 'workspace-3' | 'workspace-4';

export interface Size {
  width: number;
  height: number;
}

export interface Rect extends Size {
  x: number;
  y: number;
}

export type FileCategory = 'text' | 'code' | 'image' | 'audio' | 'video' | 'document' | 'other';

export interface FSNode {
  id: string;
  name: string;
  type: 'file' | 'folder';
  parentId: string | null;
  /** Text content for small text files. Binary/large files keep their bytes in IndexedDB. */
  content: string;
  createdAt: number;
  updatedAt: number;
  /** Optional v2 metadata. Legacy nodes omit these fields. */
  mime?: string;
  size?: number;
  storage?: 'local' | 'idb';
  binary?: boolean;
}

export interface FileSystemState {
  nodes: Record<string, FSNode>;
  rootId: string;
}

export interface TrashEntry {
  id: string;
  name: string;
  type: 'file' | 'folder';
  originalParentId: string;
  originalPath: string;
  deletedAt: number;
  nodes: Record<string, FSNode>;
}

export type LaunchData =
  | { kind: 'editor'; fileId?: string; requestId: number }
  | { kind: 'terminal'; cwd?: string; requestId: number }
  | { kind: 'files'; folderId?: string; requestId: number }
  | { kind: 'file'; appId: AppId; fileId: string; requestId: number }
  | { kind: 'settings'; section?: string; requestId: number }
  | null;

export interface WindowState extends Rect {
  id: AppId;
  appId: AppId;
  minimized: boolean;
  maximized: boolean;
  z: number;
  restoreRect?: Rect;
  launchData: LaunchData;
  workspaceId?: WorkspaceId;
  snap?: SnapZone;
  preSnapRect?: Rect;
}

export interface SessionWindow extends Rect {
  appId: AppId;
  minimized: boolean;
  maximized: boolean;
  workspaceId: WorkspaceId;
  launchData: LaunchData;
  snap?: SnapZone;
  restoreRect?: Rect;
}

export interface SessionSnapshot {
  version: 2;
  activeWorkspace: WorkspaceId;
  activeWindowId: AppId | null;
  windows: SessionWindow[];
}

export interface OSNotification {
  id: string;
  title: string;
  body: string;
  appId?: AppId;
  createdAt: number;
  read: boolean;
}

export interface SnakeScore {
  id: string;
  score: number;
  date: number;
}

export interface PersistedState {
  version: 1;
  settings: Settings;
  fs: FileSystemState;
  notifications: OSNotification[];
  snakeScores: SnakeScore[];
}

export interface ClipboardState {
  mode: 'copy' | 'cut';
  nodeIds: string[];
  sourceFolderId: string;
}

export interface BackupFile {
  format: 'foundyos-backup';
  version: 2;
  createdAt: number;
  appVersion: string;
  legacy: PersistedState;
  preferences: Preferences;
  trash: TrashEntry[];
  appData: Record<string, unknown>;
  blobs: Array<{ id: string; type: string; data: string }>;
}
