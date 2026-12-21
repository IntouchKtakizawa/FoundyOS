import { useEffect, useState } from 'react';

/** Load a raw IndexedDB blob into an object URL, revoking it when the id changes or the hook unmounts. */
export function useBlobUrl(blobId: string, enabled = true): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled) {
      setUrl(null);
      return;
    }
    let cancelled = false;
    let created: string | null = null;
    void (async () => {
      try {
        const { getBlob } = await import('../lib/blobStore');
        const blob = await getBlob(blobId);
        if (cancelled || !blob) return;
        created = URL.createObjectURL(blob);
        setUrl(created);
      } catch {
        if (!cancelled) setUrl(null);
      }
    })();
    return () => {
      cancelled = true;
      if (created) URL.revokeObjectURL(created);
    };
  }, [blobId, enabled]);
  return url;
}
