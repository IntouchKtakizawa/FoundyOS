import type { Size } from '../types';

export const TOPBAR_HEIGHT = 44;
export const DOCK_RESERVED = 92;

/** Work area available to windows, in viewport pixels. Shared by the shell and the store. */
export function getWorkArea(): Size {
  if (typeof window === 'undefined') return { width: 1280, height: 720 };
  return {
    width: Math.max(300, window.innerWidth),
    height: Math.max(260, window.innerHeight - TOPBAR_HEIGHT - DOCK_RESERVED),
  };
}
