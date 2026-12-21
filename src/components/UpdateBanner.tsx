import { RefreshCw, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { applyFoundyUpdate, registerFoundyServiceWorker } from '../lib/pwa';

interface UpdateBannerProps {
  /** Update checks are paused while the boot animation or lock screen is showing. */
  suspended?: boolean;
}

/**
 * Small, dismissible banner that appears only when a new service worker has
 * finished downloading. Nothing reloads until the person presses "Reload".
 */
export function UpdateBanner({ suspended = false }: UpdateBannerProps) {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => registerFoundyServiceWorker((worker) => setWaiting(worker)), []);

  if (!waiting || dismissed || suspended) return null;

  return (
    <div className="update-banner" role="status" aria-live="polite" data-testid="update-banner">
      <span className="update-banner__icon" aria-hidden="true">
        <RefreshCw size={15} />
      </span>
      <div className="update-banner__text">
        <strong>A new FoundyOS version is ready</strong>
        <small>Your files and settings stay exactly as they are.</small>
      </div>
      <button
        type="button"
        className="primary-button"
        onClick={() => applyFoundyUpdate(waiting)}
        data-testid="update-reload"
      >
        Reload to update
      </button>
      <button
        type="button"
        className="icon-button"
        aria-label="Dismiss update notice"
        title="Later"
        onClick={() => setDismissed(true)}
        data-testid="update-dismiss"
      >
        <X size={15} />
      </button>
    </div>
  );
}
