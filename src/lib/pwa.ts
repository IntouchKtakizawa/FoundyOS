/**
 * Progressive Web App support: service-worker registration and update detection.
 * All work happens in the background; nothing here opens windows or steals focus.
 */

let waitingWorker: ServiceWorker | null = null;

export const UPDATE_READY_EVENT = 'foundyos:update-ready';

function notifyUpdateReady(worker: ServiceWorker) {
  waitingWorker = worker;
  window.dispatchEvent(new Event(UPDATE_READY_EVENT));
}

/** Tell the waiting service worker to activate now, then reload when it takes over. */
export function applyUpdate(): void {
  const worker = waitingWorker;
  if (!worker) {
    window.location.reload();
    return;
  }
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloaded) return;
    reloaded = true;
    window.location.reload();
  });
  worker.postMessage({ type: 'SKIP_WAITING' });
}

/** Register the service worker in production builds. Safe to call once. */
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD) return;
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    const swUrl = new URL('sw.js', document.baseURI).href;
    const scope = new URL('./', document.baseURI).href;
    navigator.serviceWorker
      .register(swUrl, { scope })
      .then((registration) => {
        if (registration.waiting && navigator.serviceWorker.controller) {
          notifyUpdateReady(registration.waiting);
        }
        registration.addEventListener('updatefound', () => {
          const installing = registration.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              notifyUpdateReady(installing);
            }
          });
        });
      })
      .catch((error: unknown) => {
        console.warn('FoundyOS service worker registration failed.', error);
      });
  });
}
