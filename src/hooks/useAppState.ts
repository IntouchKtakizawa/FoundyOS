import { useCallback, useEffect, useRef, useState } from 'react';
import { useOS } from '../store/useOS';
import type { AppId } from '../types';

function mergeDefaults<T>(defaults: T, stored: unknown): T {
  if (stored === undefined || stored === null) return defaults;
  if (Array.isArray(defaults)) return (Array.isArray(stored) ? stored : defaults) as T;
  if (typeof defaults === 'object' && defaults !== null && typeof stored === 'object' && !Array.isArray(stored)) {
    return { ...(defaults as object), ...(stored as object) } as T;
  }
  return typeof stored === typeof defaults ? (stored as T) : defaults;
}

/**
 * Durable per-app state stored in its own `foundyos.app.<id>.v2` slice.
 * Writes happen after mount-only changes so opening an untouched app does not create a key.
 */
export function useAppState<T>(appId: AppId, defaults: T): [T, (updater: T | ((previous: T) => T)) => void] {
  const stored = useOS((state) => state.appData[appId]);
  const saveAppState = useOS((state) => state.saveAppState);
  const [value, setValue] = useState<T>(() => mergeDefaults(defaults, stored));
  const skipSave = useRef(true);

  useEffect(() => {
    if (skipSave.current) {
      skipSave.current = false;
      return;
    }
    saveAppState(appId, value);
  }, [appId, value, saveAppState]);

  const update = useCallback((updater: T | ((previous: T) => T)) => {
    setValue((previous) => (typeof updater === 'function' ? (updater as (p: T) => T)(previous) : updater));
  }, []);

  return [value, update];
}

export function useLaunchFileId(appId: AppId): string | null {
  const launchData = useOS((state) => state.windows.find((window) => window.appId === appId)?.launchData ?? null);
  return launchData && launchData.kind === 'file' && launchData.appId === appId ? launchData.fileId : null;
}

/** Resolve a filesystem file to an object URL, revoking the previous URL on change/unmount. */
export function useFileUrl(fileId: string | null, reloadKey = 0): string | null {
  const [url, setUrl] = useState<string | null>(null);
  const fs = useOS((state) => state.fs);
  const node = fileId ? fs.nodes[fileId] : undefined;
  const isBlob = node?.storage === 'idb';
  useEffect(() => {
    let cancelled = false;
    let created: string | null = null;
    const load = async () => {
      if (!node || node.type !== 'file') {
        setUrl(null);
        return;
      }
      if (isBlob) {
        const blob = await useOS.getState().fsReadBlob(node.id);
        if (cancelled || !blob) {
          if (!cancelled) setUrl(null);
          return;
        }
        created = URL.createObjectURL(blob.type ? blob : new Blob([blob], { type: node.mime ?? 'application/octet-stream' }));
        setUrl(created);
      } else {
        created = URL.createObjectURL(new Blob([node.content], { type: node.mime ?? 'text/plain' }));
        setUrl(created);
      }
    };
    void load();
    return () => {
      cancelled = true;
      if (created) URL.revokeObjectURL(created);
    };
  }, [node?.id, node?.updatedAt, node?.content, isBlob, reloadKey]);
  return url;
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function timestampLabel(value: number): string {
  try {
    return new Date(value).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  } catch {
    return '';
  }
}
