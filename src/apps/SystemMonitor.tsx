import {
  Activity,
  AppWindow,
  CircleAlert,
  Globe,
  HardDrive,
  MemoryStick,
  Monitor,
  RefreshCw,
  Square,
  Timer,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { APPS, APP_ORDER } from '../config/apps';
import { getWorkArea } from '../config/layout';
import { clearErrors, getErrors, subscribeErrors } from '../lib/errorLog';
import { formatBytesSafe as formatBytes } from '../lib/format';
import { buildPersistedState, useOS } from '../store/useOS';
import { getTrashedNodes, isNodeTrashed, totalContentBytes } from '../lib/vfs';
import { FOUNDYOS_VERSION } from '../lib/version';
import { AppIcon } from '../components/AppIcon';

interface NavTiming {
  domContentLoaded?: number;
  load?: number;
}

function formatUptime(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  return [hours, minutes, seconds].map((part) => String(part).padStart(2, '0')).join(':');
}

function readNavigationTiming(): NavTiming {
  if (typeof performance === 'undefined' || typeof performance.getEntriesByType !== 'function') return {};
  const entries = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
  const entry = entries[0];
  if (!entry) return {};
  return {
    domContentLoaded: Math.round(entry.domContentLoadedEventEnd),
    load: Math.round(entry.loadEventEnd || entry.duration),
  };
}

interface StorageEstimateState {
  supported: boolean;
  usage?: number;
  quota?: number;
}

export function SystemMonitor() {
  const windows = useOS((state) => state.windows);
  const activeWindowId = useOS((state) => state.activeWindowId);
  const fs = useOS((state) => state.fs);
  const settings = useOS((state) => state.settings);
  const notifications = useOS((state) => state.notifications);
  const favorites = useOS((state) => state.favorites);
  const tasks = useOS((state) => state.tasks);
  const snakeScores = useOS((state) => state.snakeScores);

  const errors = useSyncExternalStore(subscribeErrors, getErrors, getErrors);
  const [now, setNow] = useState(() => Date.now());
  const [estimate, setEstimate] = useState<StorageEstimateState>({ supported: true });
  const [viewport, setViewport] = useState(() => ({
    width: typeof window === 'undefined' ? 0 : window.innerWidth,
    height: typeof window === 'undefined' ? 0 : window.innerHeight,
    dpr: typeof window === 'undefined' ? 1 : window.devicePixelRatio,
  }));
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  const [timing] = useState<NavTiming>(() => readNavigationTiming());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const onResize = () => setViewport({ width: window.innerWidth, height: window.innerHeight, dpr: window.devicePixelRatio });
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    window.addEventListener('resize', onResize);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  useEffect(() => {
    const storage = typeof navigator === 'undefined' ? undefined : navigator.storage;
    if (!storage || typeof storage.estimate !== 'function') {
      setEstimate({ supported: false });
      return;
    }
    let cancelled = false;
    storage
      .estimate()
      .then((result) => {
        if (!cancelled) setEstimate({ supported: true, usage: result.usage, quota: result.quota });
      })
      .catch(() => {
        if (!cancelled) setEstimate({ supported: false });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const metrics = useMemo(() => {
    const nodes = Object.values(fs.nodes);
    const activeNodes = nodes.filter((node) => !isNodeTrashed(fs, node.id));
    const persisted = buildPersistedState({
      settings,
      fs,
      notifications,
      snakeScores,
      favorites,
      tasks,
      windows: [],
    });
    const snapshot = JSON.stringify(persisted);
    const snapshotBytes = typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(snapshot).length : snapshot.length * 2;
    return {
      activeFiles: activeNodes.filter((node) => node.type === 'file').length,
      activeFolders: activeNodes.filter((node) => node.type === 'folder').length - 1,
      trashItems: getTrashedNodes(fs).length,
      contentBytes: totalContentBytes(fs),
      snapshotBytes,
      openWindows: windows.length,
      minimized: windows.filter((window) => window.minimized).length,
      runningApps: windows.filter((window) => !window.minimized).length,
    };
  }, [fs, settings, notifications, snakeScores, favorites, tasks, windows]);

  const uptimeSeconds = (now - performance.timeOrigin) / 1000;
  const memoryGb =
    typeof navigator !== 'undefined' && 'deviceMemory' in navigator
      ? (navigator as Navigator & { deviceMemory?: number }).deviceMemory
      : undefined;
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency : undefined;

  const closeApp = useCallback((appId: (typeof APP_ORDER)[number]) => {
    useOS.getState().closeWindow(appId);
  }, []);

  const restartApp = useCallback((appId: (typeof APP_ORDER)[number]) => {
    const store = useOS.getState();
    store.closeWindow(appId);
    store.openApp(appId, { area: getWorkArea() });
  }, []);

  const ordered = useMemo(() => [...windows].sort((a, b) => b.z - a.z), [windows]);
  const suspendedApps = APP_ORDER.filter((appId) => !windows.some((window) => window.appId === appId));

  return (
    <div className="monitor" data-testid="monitor-app">
      <div className="monitor__scroll">
        <header className="monitor__header">
          <div>
            <div className="monitor__title-row">
              <h2>System Monitor</h2>
              <span className="monitor__sim-badge monitor__sim-badge--live" data-testid="monitor-live-badge">
                <Activity size={13} aria-hidden="true" />
                Live metrics
              </span>
            </div>
            <p>Real figures measured by FoundyOS or reported by this browser. Updated every second.</p>
          </div>
        </header>

        <div className="monitor__notice monitor__notice--live" role="note" data-testid="monitor-notice">
          <Activity size={16} aria-hidden="true" />
          <span>
            <strong>What FoundyOS can and cannot measure:</strong> a web page cannot read CPU, GPU or system
            memory usage. FoundyOS measures its own windows, virtual storage and errors, and shows browser-reported
            values (viewport, storage estimate, device information) where the browser provides them.
          </span>
        </div>

        <div className="monitor__charts">
          <section className="monitor__card monitor__metric" aria-labelledby="monitor-open-heading">
            <div className="monitor__metric-head">
              <div className="monitor__metric-label">
                <span className="monitor__metric-icon monitor__metric-icon--cpu">
                  <AppWindow size={17} aria-hidden="true" />
                </span>
                <div>
                  <h3 id="monitor-open-heading">Open apps &amp; windows</h3>
                  <small>FoundyOS internal</small>
                </div>
              </div>
              <div className="monitor__metric-value">
                <strong data-testid="monitor-open-count">{metrics.openWindows}</strong>
                <span>{metrics.runningApps} visible · {metrics.minimized} minimized</span>
              </div>
            </div>
            {ordered.length === 0 ? (
              <p className="monitor__empty" data-testid="monitor-no-windows">
                No apps are open. Launch an app from the dock to see it here.
              </p>
            ) : (
              <div className="monitor__table monitor__table--windows" role="table" aria-label="Open windows">
                <div className="monitor__table-row monitor__table-row--head" role="row">
                  <span role="columnheader">App</span>
                  <span role="columnheader">State</span>
                  <span role="columnheader">Actions</span>
                </div>
                {ordered.map((window) => {
                  const app = APPS[window.appId];
                  return (
                    <div className="monitor__table-row" role="row" key={window.appId} data-testid={`monitor-window-${window.appId}`}>
                      <span className="monitor__process-name" role="cell">
                        <AppIcon appId={window.appId} size={26} />
                        <span>
                          <strong>{app.name}</strong>
                          <small>
                            {window.width}×{window.height}
                            {activeWindowId === window.appId && !window.minimized ? ' · active' : ''}
                          </small>
                        </span>
                      </span>
                      <span role="cell">
                        {window.minimized ? 'Minimized' : window.maximized ? 'Maximized' : window.snapped ? `Snapped ${window.snapped}` : 'Open'}
                      </span>
                      <span role="cell" className="monitor__row-actions">
                        <button
                          type="button"
                          className="soft-button"
                          onClick={() => closeApp(window.appId)}
                          aria-label={`Close ${app.name}`}
                          data-testid={`monitor-close-${window.appId}`}
                        >
                          <Square size={13} aria-hidden="true" />
                          Close
                        </button>
                        <button
                          type="button"
                          className="soft-button"
                          onClick={() => restartApp(window.appId)}
                          aria-label={`Restart ${app.name}`}
                          data-testid={`monitor-restart-${window.appId}`}
                        >
                          <RefreshCw size={13} aria-hidden="true" />
                          Restart
                        </button>
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="monitor__card monitor__metric" aria-labelledby="monitor-fs-heading">
            <div className="monitor__metric-head">
              <div className="monitor__metric-label">
                <span className="monitor__metric-icon monitor__metric-icon--ram">
                  <HardDrive size={17} aria-hidden="true" />
                </span>
                <div>
                  <h3 id="monitor-fs-heading">FoundyFS storage</h3>
                  <small>FoundyOS internal · virtual filesystem</small>
                </div>
              </div>
              <div className="monitor__metric-value">
                <strong data-testid="monitor-fs-bytes">{formatBytes(metrics.snapshotBytes)}</strong>
                <span>saved snapshot size</span>
              </div>
            </div>
            <ul className="monitor__stats-list" data-testid="monitor-fs-stats">
              <li><span>Files</span><strong>{metrics.activeFiles}</strong></li>
              <li><span>Folders</span><strong>{metrics.activeFolders}</strong></li>
              <li><span>File contents</span><strong>{formatBytes(metrics.contentBytes)}</strong></li>
              <li><span>Items in Trash</span><strong>{metrics.trashItems}</strong></li>
              <li><span>Tasks</span><strong>{tasks.length}</strong></li>
              <li><span>Favorites</span><strong>{favorites.length}</strong></li>
            </ul>
          </section>
        </div>

        <div className="monitor__lower">
          <section className="monitor__card monitor__cores" aria-labelledby="monitor-uptime-heading">
            <div className="monitor__section-head">
              <h3 id="monitor-uptime-heading">FoundyOS session</h3>
              <span>Since this page loaded</span>
            </div>
            <ul className="monitor__stats-list" data-testid="monitor-session-stats">
              <li>
                <span><Timer size={14} aria-hidden="true" /> Session uptime</span>
                <strong data-testid="monitor-uptime">{formatUptime(uptimeSeconds)}</strong>
              </li>
              <li>
                <span>FoundyOS version</span>
                <strong>{FOUNDYOS_VERSION}</strong>
              </li>
              <li>
                <span>Notifications stored</span>
                <strong>{notifications.length}</strong>
              </li>
              <li>
                <span>Snake scores stored</span>
                <strong>{snakeScores.length}</strong>
              </li>
              <li>
                <span>Apps available</span>
                <strong>{APP_ORDER.length}</strong>
              </li>
            </ul>
            {suspendedApps.length > 0 && (
              <p className="monitor__hint">
                Not open: {suspendedApps.map((appId) => APPS[appId].name).join(', ')}
              </p>
            )}
          </section>

          <section className="monitor__card monitor__processes" aria-labelledby="monitor-browser-heading">
            <div className="monitor__section-head">
              <h3 id="monitor-browser-heading">Browser-reported environment</h3>
              <span>Provided by this browser</span>
            </div>
            <div className="monitor__table monitor__table--env" role="table" aria-label="Browser environment">
              <div className="monitor__table-row monitor__table-row--head" role="row">
                <span role="columnheader">Metric</span>
                <span role="columnheader">Value</span>
              </div>
              <div className="monitor__table-row" role="row">
                <span role="cell"><Monitor size={14} aria-hidden="true" /> Viewport</span>
                <span role="cell" data-testid="monitor-viewport">{viewport.width} × {viewport.height} @ {viewport.dpr}x</span>
              </div>
              <div className="monitor__table-row" role="row">
                <span role="cell"><Globe size={14} aria-hidden="true" /> Connection</span>
                <span role="cell" data-testid="monitor-online">{online ? 'Online' : 'Offline'}</span>
              </div>
              <div className="monitor__table-row" role="row">
                <span role="cell">Language</span>
                <span role="cell">{typeof navigator === 'undefined' ? 'Unknown' : navigator.language}</span>
              </div>
              <div className="monitor__table-row" role="row">
                <span role="cell">Logical processors</span>
                <span role="cell" data-testid="monitor-cores">{typeof cores === 'number' ? cores : 'Not reported'}</span>
              </div>
              <div className="monitor__table-row" role="row">
                <span role="cell"><MemoryStick size={14} aria-hidden="true" /> Approx. device memory</span>
                <span role="cell" data-testid="monitor-device-memory">
                  {typeof memoryGb === 'number' ? `${memoryGb} GB (approximate, browser-reported)` : 'Not reported by this browser'}
                </span>
              </div>
              <div className="monitor__table-row" role="row">
                <span role="cell">Site storage estimate</span>
                <span role="cell" data-testid="monitor-storage-estimate">
                  {estimate.supported
                    ? typeof estimate.usage === 'number' && typeof estimate.quota === 'number'
                      ? `${formatBytes(estimate.usage)} used of ${formatBytes(estimate.quota)}`
                      : 'Checking…'
                    : 'Not reported by this browser'}
                </span>
              </div>
              <div className="monitor__table-row" role="row">
                <span role="cell">Page load timing</span>
                <span role="cell" data-testid="monitor-timing">
                  {timing.load !== undefined ? `${timing.load} ms load · ${timing.domContentLoaded ?? '—'} ms DOM ready` : 'Not reported'}
                </span>
              </div>
              <div className="monitor__table-row" role="row">
                <span role="cell">Platform</span>
                <span role="cell" className="monitor__platform" title={typeof navigator === 'undefined' ? '' : navigator.userAgent}>
                  {typeof navigator === 'undefined' ? 'Unknown' : navigator.platform || 'Not reported'}
                </span>
              </div>
            </div>
          </section>
        </div>

        <section className="monitor__card monitor__errors" aria-labelledby="monitor-errors-heading">
          <div className="monitor__section-head">
            <h3 id="monitor-errors-heading">
              <CircleAlert size={15} aria-hidden="true" /> Application errors
            </h3>
            <span data-testid="monitor-error-count">{errors.length} recorded</span>
            <button
              type="button"
              className="soft-button"
              onClick={clearErrors}
              disabled={errors.length === 0}
              data-testid="monitor-clear-errors"
            >
              <Trash2 size={13} aria-hidden="true" />
              Clear
            </button>
          </div>
          {errors.length === 0 ? (
            <p className="monitor__empty" data-testid="monitor-no-errors">
              No uncaught errors were recorded in this session.
            </p>
          ) : (
            <ul className="monitor__error-list" data-testid="monitor-error-list">
              {errors.map((entry) => (
                <li key={entry.id}>
                  <strong>{entry.source === 'unhandledrejection' ? 'Promise rejection' : entry.source === 'error' ? 'Uncaught error' : 'App error'}</strong>
                  <span>{entry.message}</span>
                  <time dateTime={new Date(entry.time).toISOString()}>
                    {new Date(entry.time).toLocaleTimeString()}
                  </time>
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="monitor__footer">
          <span>
            <Timer size={14} aria-hidden="true" /> Updates every second
          </span>
          <span>
            <HardDrive size={14} aria-hidden="true" /> FoundyOS internal and browser-reported metrics only
          </span>
        </div>
      </div>
    </div>
  );
}
