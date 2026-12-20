export type AppId =
  | 'files'
  | 'terminal'
  | 'editor'
  | 'calculator'
  | 'monitor'
  | 'settings'
  | 'snake';

export type ThemeMode = 'dark' | 'light' | 'system';
export type ResolvedTheme = 'dark' | 'light';
export type WallpaperId = 'aurora' | 'sunset' | 'ocean' | 'forest';
export type AccentId = 'violet' | 'blue' | 'teal' | 'rose' | 'amber';

export interface Settings {
  theme: ThemeMode;
  wallpaper: WallpaperId;
  accent: AccentId;
  reduceMotion: boolean;
  highContrast: boolean;
  largeText: boolean;
  reduceTransparency: boolean;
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
}

export interface FileSystemState {
  nodes: Record<string, FSNode>;
  rootId: string;
}

export type LaunchData =
  | { kind: 'editor'; fileId?: string; requestId: number }
  | { kind: 'terminal'; cwd?: string; requestId: number }
  | { kind: 'files'; folderId?: string; requestId: number }
  | null;

export interface WindowState extends Rect {
  id: AppId;
  appId: AppId;
  minimized: boolean;
  maximized: boolean;
  z: number;
  restoreRect?: Rect;
  launchData: LaunchData;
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
