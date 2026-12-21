/**
 * Service worker registration and the safe update handshake.
 *
 * The worker is only registered in production builds so development sessions
 * never serve stale modules. User data is never stored in the Cache Storage —
 * it lives in localStorage and IndexedDB, which worker updates leave intact.
 */
export type UpdateReadyHandler = (worker: ServiceWorker) => void;

const UPDATE_POLL_MS = 30 * 60 * 1000;

export function registerFoundyServiceWorker(onUpdateReady: UpdateReadyHandler): () => void {
  if (!import.meta.env.PROD) return () => {};
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return () => {};

  let disposed = false;
  const cleanups: Array<() => void> = [];
  const notify = (worker: ServiceWorker | null | undefined) => {
    if (!disposed && worker) onUpdateReady(worker);
  };

  const register = async () => {
    try {
      const registration = await navigator.serviceWorker.register('/sw.js', {
        scope: '/',
        updateViaCache: 'none',
      });
      if (disposed) return;

      // A previous visit already downloaded a newer worker that is waiting.
      if (registration.waiting && navigator.serviceWorker.controller) {
        notify(registration.waiting);
      }

      const watchInstalling = (worker: ServiceWorker | null) => {
        if (!worker) return;
        worker.addEventListener('statechange', () => {
          if (worker.state === 'installed' && navigator.serviceWorker.controller) {
            notify(registration.waiting ?? worker);
          }
        });
      };

      watchInstalling(registration.installing);
      const onUpdateFound = () => watchInstalling(registration.installing);
      registration.addEventListener('updatefound', onUpdateFound);
      cleanups.push(() => registration.removeEventListener('updatefound', onUpdateFound));

      const poll = window.setInterval(() => {
        registration.update().catch(() => {});
      }, UPDATE_POLL_MS);
      cleanups.push(() => window.clearInterval(poll));
    } catch {
      // Service workers can be blocked (private mode, insecure origin, policy).
      // The desktop still works normally without offline caching.
    }
  };

  void register();

  return () => {
    disposed = true;
    cleanups.forEach((cleanup) => cleanup());
  };
}

/** Ask the waiting worker to activate, then reload once it controls the page. */
export function applyFoundyUpdate(worker: ServiceWorker | null): void {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator) || !worker) {
    window.location.reload();
    return;
  }
  let reloaded = false;
  const reload = () => {
    if (reloaded) return;
    reloaded = true;
    window.location.reload();
  };
  navigator.serviceWorker.addEventListener('controllerchange', reload);
  worker.postMessage({ type: 'SKIP_WAITING' });
  // Safety net: if the browser refuses to swap controllers, still reload.
  window.setTimeout(reload, 2500);
}
