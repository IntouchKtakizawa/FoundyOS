export type AppId =
  | 'files'
  | 'terminal'
  | 'editor'
  | 'calculator'
  | 'monitor'
  | 'settings'
  | 'snake'
  | 'tasks';

export type ThemeMode = 'dark' | 'light' | 'system';
export type ResolvedTheme = 'dark' | 'light';
export type WallpaperId = 'aurora' | 'sunset' | 'ocean' | 'forest' | 'custom';
export type AccentId = 'violet' | 'blue' | 'teal' | 'rose' | 'amber';
export type DockSize = 'small' | 'medium' | 'large';
export type SnapPosition = 'left' | 'right';

export type SettingsSection =
  | 'appearance'
  | 'desktop'
  | 'display'
  | 'accessibility'
  | 'notifications'
  | 'storage'
  | 'backup'
  | 'about';

export interface Settings {
  theme: ThemeMode;
  wallpaper: WallpaperId;
  accent: AccentId;
  reduceMotion: boolean;
  highContrast: boolean;
  largeText: boolean;
  reduceTransparency: boolean;
  /** Interface scale in percent (85–125). Absent means 100. */
  interfaceScale?: number;
  /** Custom accent colour as #rrggbb. Absent means use the preset accent. */
  customAccent?: string;
  /** Dock icon size. Absent means "medium". */
  dockSize?: DockSize;
  /** Restore open apps and window geometry after a reload. Absent means false. */
  sessionRestore?: boolean;
  /** Suppress new notifications. Absent means false. */
  doNotDisturb?: boolean;
  /** Custom wallpaper as a data:image/… URI. Absent means none. */
  customWallpaper?: string;
}

export interface Size {
  width: number;
  height: number;
}

export interface Rect extends Size {
  x: number;
  y: number;
}

export interface FSNode {
  id: string;
  name: string;
  type: 'file' | 'folder';
  parentId: string | null;
  content: string;
  createdAt: number;
  updatedAt: number;
  /** Set when this item sits in the Trash. Descendants inherit the Trash state. */
  trashedAt?: number;
}

export interface FileSystemState {
  nodes: Record<string, FSNode>;
  rootId: string;
}

export type LaunchData =
  | { kind: 'editor'; fileId?: string; requestId: number }
  | { kind: 'terminal'; cwd?: string; requestId: number }
  | { kind: 'files'; folderId?: string; requestId: number }
  | { kind: 'settings'; section: SettingsSection; requestId: number }
  | null;

export interface WindowState extends Rect {
  id: AppId;
  appId: AppId;
  minimized: boolean;
  maximized: boolean;
  z: number;
  restoreRect?: Rect;
  snapped?: SnapPosition | null;
  launchData: LaunchData;
}

/** Window layout saved for opt-in session restore. */
export interface PersistedWindow extends Rect {
  appId: AppId;
  minimized: boolean;
  maximized: boolean;
  restoreRect?: Rect;
  snapped?: SnapPosition | null;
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

export type TaskPriority = 'low' | 'medium' | 'high';

export interface TaskItem {
  id: string;
  title: string;
  done: boolean;
  priority: TaskPriority;
  category: string;
  dueDate: string | null;
  createdAt: number;
}

export interface PersistedState {
  version: 1;
  settings: Settings;
  fs: FileSystemState;
  notifications: OSNotification[];
  snakeScores: SnakeScore[];
  /** Additive (v1.1) slices. Absent in data written by older builds. */
  favorites?: string[];
  tasks?: TaskItem[];
  session?: PersistedWindow[];
}
