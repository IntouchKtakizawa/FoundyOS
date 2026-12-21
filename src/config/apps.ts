import type { LucideIcon } from 'lucide-react';
import {
  Activity,
  Calculator,
  FolderOpen,
  Gamepad2,
  ListChecks,
  NotebookPen,
  Settings,
  SquareTerminal,
} from 'lucide-react';
import type { AppId, Size } from '../types';

export interface AppDefinition {
  id: AppId;
  name: string;
  description: string;
  icon: LucideIcon;
  /** Gradient used for the app tile in the dock, Start menu and task switcher. */
  tile: string;
  glow: string;
  defaultSize: Size;
  minSize: Size;
}

export const APPS: Record<AppId, AppDefinition> = {
  files: {
    id: 'files',
    name: 'Files',
    description: 'Browse, organize and edit your virtual files',
    icon: FolderOpen,
    tile: 'linear-gradient(145deg, #ffd36e 0%, #f59e0b 48%, #ea7a0c 100%)',
    glow: 'rgba(245, 158, 11, 0.38)',
    defaultSize: { width: 980, height: 620 },
    minSize: { width: 560, height: 400 },
  },
  terminal: {
    id: 'terminal',
    name: 'Terminal',
    description: 'A friendly shell for the FoundyOS filesystem',
    icon: SquareTerminal,
    tile: 'linear-gradient(145deg, #3b4252 0%, #171b26 55%, #0b0e15 100%)',
    glow: 'rgba(100, 116, 139, 0.4)',
    defaultSize: { width: 780, height: 480 },
    minSize: { width: 440, height: 300 },
  },
  editor: {
    id: 'editor',
    name: 'Text Editor',
    description: 'Write notes and edit files in your workspace',
    icon: NotebookPen,
    tile: 'linear-gradient(145deg, #7dd3fc 0%, #3b82f6 55%, #4f46e5 100%)',
    glow: 'rgba(59, 130, 246, 0.4)',
    defaultSize: { width: 900, height: 600 },
    minSize: { width: 480, height: 340 },
  },
  calculator: {
    id: 'calculator',
    name: 'Calculator',
    description: 'Quick, precise arithmetic with a full expression parser',
    icon: Calculator,
    tile: 'linear-gradient(145deg, #c4b5fd 0%, #8b5cf6 52%, #6d28d9 100%)',
    glow: 'rgba(139, 92, 246, 0.42)',
    defaultSize: { width: 360, height: 600 },
    minSize: { width: 312, height: 500 },
  },
  monitor: {
    id: 'monitor',
    name: 'System Monitor',
    description: 'Explore live simulated CPU and memory activity',
    icon: Activity,
    tile: 'linear-gradient(145deg, #6ee7b7 0%, #10b981 52%, #0f766e 100%)',
    glow: 'rgba(16, 185, 129, 0.4)',
    defaultSize: { width: 920, height: 630 },
    minSize: { width: 560, height: 420 },
  },
  settings: {
    id: 'settings',
    name: 'Settings',
    description: 'Personalize appearance, wallpaper and accessibility',
    icon: Settings,
    tile: 'linear-gradient(145deg, #cbd5e1 0%, #64748b 52%, #334155 100%)',
    glow: 'rgba(100, 116, 139, 0.4)',
    defaultSize: { width: 890, height: 640 },
    minSize: { width: 560, height: 420 },
  },
  snake: {
    id: 'snake',
    name: 'Snake',
    description: 'Classic arcade snake with local high scores',
    icon: Gamepad2,
    tile: 'linear-gradient(145deg, #86efac 0%, #22c55e 50%, #15803d 100%)',
    glow: 'rgba(34, 197, 94, 0.4)',
    defaultSize: { width: 580, height: 700 },
    minSize: { width: 420, height: 580 },
  },
  tasks: {
    id: 'tasks',
    name: 'Tasks',
    description: 'Plan tasks with due dates, priorities and categories',
    icon: ListChecks,
    tile: 'linear-gradient(145deg, #fdba74 0%, #f97316 52%, #c2410c 100%)',
    glow: 'rgba(249, 115, 22, 0.42)',
    defaultSize: { width: 880, height: 600 },
    minSize: { width: 460, height: 380 },
  },
};

export const APP_ORDER: AppId[] = [
  'files',
  'terminal',
  'editor',
  'calculator',
  'monitor',
  'settings',
  'snake',
  'tasks',
];
