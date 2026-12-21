import { lazy } from 'react';
import type { ComponentType, LazyExoticComponent } from 'react';
import { Calculator } from './Calculator';
import { FileManager } from './FileManager';
import { Settings } from './Settings';
import { Snake } from './Snake';
import { SystemMonitor } from './SystemMonitor';
import { Terminal } from './Terminal';
import { TextEditor } from './TextEditor';
import type { AppId } from '../types';

type AppComponent = ComponentType | LazyExoticComponent<ComponentType>;

/**
 * Application registry. Core original apps are bundled eagerly so the shell boots instantly;
 * the ten v1.1 apps are code-split and loaded only when their window opens.
 */
const APP_COMPONENTS: Record<AppId, AppComponent> = {
  files: FileManager,
  terminal: Terminal,
  editor: TextEditor,
  calculator: Calculator,
  monitor: SystemMonitor,
  settings: Settings,
  snake: Snake,
  notes: lazy(() => import('./Notes').then((module) => ({ default: module.Notes }))),
  code: lazy(() => import('./Code').then((module) => ({ default: module.Code }))),
  paint: lazy(() => import('./Paint').then((module) => ({ default: module.Paint }))),
  media: lazy(() => import('./Media').then((module) => ({ default: module.Media }))),
  photos: lazy(() => import('./Photos').then((module) => ({ default: module.Photos }))),
  calendar: lazy(() => import('./Calendar').then((module) => ({ default: module.Calendar }))),
  tasks: lazy(() => import('./Tasks').then((module) => ({ default: module.Tasks }))),
  clock: lazy(() => import('./Clock').then((module) => ({ default: module.Clock }))),
  store: lazy(() => import('./Store').then((module) => ({ default: module.Store }))),
  help: lazy(() => import('./Help').then((module) => ({ default: module.Help }))),
};

export function getAppComponent(appId: AppId): AppComponent {
  return APP_COMPONENTS[appId];
}

export const LAZY_APP_IDS: AppId[] = Object.entries(APP_COMPONENTS)
  .filter(([, component]) => typeof component === 'object')
  .map(([id]) => id as AppId);
