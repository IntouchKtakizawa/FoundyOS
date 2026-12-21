import type { AppId } from '../types';

/** Typed application communication channel (in-process, zero network). */
export interface AppEvents {
  'app:opened': { appId: AppId };
  'app:closed': { appId: AppId };
  'file:opened': { fileId: string; appId: AppId };
  'file:saved': { fileId: string; source: AppId };
  'fs:changed': { reason: string };
  'settings:section': { section: string };
  'wallpaper:changed': { source: string };
  'theme:changed': { theme: 'dark' | 'light' };
  'desktop:arrange': { ordered: string[] };
  'notification:created': { title: string };
}

type Handler<K extends keyof AppEvents> = (payload: AppEvents[K]) => void;

const listeners = new Map<keyof AppEvents, Set<Handler<never>>>();

export const appBus = {
  emit<K extends keyof AppEvents>(event: K, payload: AppEvents[K]): void {
    const handlers = listeners.get(event);
    if (!handlers) return;
    for (const handler of [...handlers]) {
      try {
        (handler as Handler<K>)(payload);
      } catch (error) {
        console.warn(`FoundyOS event handler failed for "${String(event)}".`, error);
      }
    }
  },

  on<K extends keyof AppEvents>(event: K, handler: Handler<K>): () => void {
    let handlers = listeners.get(event);
    if (!handlers) {
      handlers = new Set();
      listeners.set(event, handlers);
    }
    handlers.add(handler as Handler<never>);
    return () => {
      handlers?.delete(handler as Handler<never>);
      if (handlers?.size === 0) listeners.delete(event);
    };
  },

  clear(): void {
    listeners.clear();
  },
};
