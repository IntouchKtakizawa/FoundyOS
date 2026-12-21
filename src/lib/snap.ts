import type { SnapZone } from '../types';

/** Fractional work-area rectangles for each snap zone (mirrors the store's pixel maths). */
export const RELATIVE_SNAP_ZONES: Record<SnapZone, { x: number; y: number; width: number; height: number }> = {
  left: { x: 0, y: 0, width: 0.5, height: 1 },
  right: { x: 0.5, y: 0, width: 0.5, height: 1 },
  'top-left': { x: 0, y: 0, width: 0.5, height: 0.5 },
  'top-right': { x: 0.5, y: 0, width: 0.5, height: 0.5 },
  'bottom-left': { x: 0, y: 0.5, width: 0.5, height: 0.5 },
  'bottom-right': { x: 0.5, y: 0.5, width: 0.5, height: 0.5 },
  top: { x: 0, y: 0, width: 1, height: 1 },
  bottom: { x: 0, y: 0.5, width: 1, height: 0.5 },
};
