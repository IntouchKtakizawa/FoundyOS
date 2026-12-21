import {
  Accessibility,
  Bell,
  Check,
  Database,
  Download,
  Eye,
  FileText,
  Gamepad2,
  Gauge,
  HardDrive,
  Image as ImageIcon,
  Info,
  Keyboard,
  Layers,
  LayoutGrid,
  Lock,
  Monitor,
  Moon,
  Palette,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
  Type,
  Upload,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { APP_ORDER, APPS } from '../config/apps';
import { clearBlobStore, deleteBlob, getBlob, listBlobIds, putBlob } from '../lib/blobStore';
import { formatBytes } from '../lib/fileKinds';
import { clearAllFoundyKeys, STORAGE_MIGRATIONS } from '../lib/preferences';
import { SHORTCUTS } from '../lib/shortcuts';
import { STORAGE_KEY } from '../lib/storage';
import { useBlobUrl } from '../hooks/useBlobUrl';
import { downloadBlob } from '../hooks/useAppState';
import { useOS } from '../store/useOS';
import type { AccentId, AppId, BackupFile, Preferences, ThemeMode, WallpaperId } from '../types';

type SettingsSection =
  | 'appearance'
  | 'personalization'
  | 'accessibility'
  | 'storage'
  | 'applications'
  | 'notifications'
  | 'shortcuts'
  | 'privacy'
  | 'backup'
  | 'performance'
  | 'about';
type ToggleKey = 'reduceMotion' | 'highContrast' | 'largeText' | 'reduceTransparency';
type PreferenceToggleKey = 'lockOnStart' | 'restoreSession' | 'dockMagnify' | 'notifyReminders';

const NAV_ITEMS: Array<{ id: SettingsSection; label: string; icon: LucideIcon }> = [
  { id: 'appearance', label: 'Appearance', icon: Palette },
  { id: 'personalization', label: 'Personalization', icon: SlidersHorizontal },
  { id: 'accessibility', label: 'Accessibility', icon: Accessibility },
  { id: 'storage', label: 'Storage', icon: HardDrive },
  { id: 'applications', label: 'Applications', icon: LayoutGrid },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'shortcuts', label: 'Keyboard shortcuts', icon: Keyboard },
  { id: 'privacy', label: 'Privacy', icon: ShieldCheck },
  { id: 'backup', label: 'Backup and recovery', icon: Download },
  { id: 'performance', label: 'Performance', icon: Gauge },
  { id: 'about', label: 'About FoundyOS', icon: Info },
];

const SECTION_ALIASES: Record<string, SettingsSection> = {
  display: 'appearance',
  appearance: 'appearance',
  personalization: 'personalization',
  accessibility: 'accessibility',
  storage: 'storage',
  applications: 'applications',
  notifications: 'notifications',
  shortcuts: 'shortcuts',
  privacy: 'privacy',
  backup: 'backup',
  performance: 'performance',
  about: 'about',
};

const THEME_OPTIONS: Array<{ id: ThemeMode; label: string; description: string; icon: LucideIcon }> = [
  { id: 'dark', label: 'Dark', description: 'Deep glass and soft light', icon: Moon },
  { id: 'light', label: 'Light', description: 'Bright frosted surfaces', icon: Sun },
  { id: 'system', label: 'System', description: 'Follow your device', icon: Monitor },
];

const ACCENT_OPTIONS: Array<{ id: AccentId; label: string; color: string }> = [
  { id: 'violet', label: 'Violet', color: '#8b5cf6' },
  { id: 'blue', label: 'Blue', color: '#3b82f6' },
  { id: 'teal', label: 'Teal', color: '#14b8a6' },
  { id: 'rose', label: 'Rose', color: '#f43f5e' },
  { id: 'amber', label: 'Amber', color: '#f59e0b' },
];

const WALLPAPER_OPTIONS: Array<{ id: WallpaperId; label: string; description: string }> = [
  { id: 'aurora', label: 'Aurora', description: 'Midnight blue with cyan and violet ribbons' },
  { id: 'sunset', label: 'Sunset', description: 'Warm plum, coral and golden light' },
  { id: 'ocean', label: 'Ocean', description: 'Deep teal water with bright aqua glints' },
  { id: 'forest', label: 'Forest', description: 'Pine green with emerald and amber' },
];

const ICON_SIZES: Array<{ id: Preferences['iconSize']; label: string }> = [
  { id: 'small', label: 'Small' },
  { id: 'medium', label: 'Medium' },
  { id: 'large', label: 'Large' },
];

const DESKTOP_LABELS: Record<string, string> = {
  files: 'Files',
  projects: 'Projects',
  welcome: 'Welcome.md',
  todo: 'To-do',
};

const ACCESSIBILITY_OPTIONS: Array<{
  key: ToggleKey;
  title: string;
  description: string;
  icon: LucideIcon;
}> = [
  {
    key: 'reduceMotion',
    title: 'Reduce motion',
    description: 'Pause drifting wallpaper shapes and shorten interface animations.',
    icon: Sparkles,
  },
  {
    key: 'highContrast',
    title: 'High contrast',
    description: 'Strengthen panel borders, text contrast and focus rings.',
    icon: Eye,
  },
  {
    key: 'largeText',
    title: 'Larger text',
    description: 'Scale interface typography up for easier reading across apps.',
    icon: Type,
  },
  {
    key: 'reduceTransparency',
    title: 'Reduce transparency',
    description: 'Replace frosted glass panels with solid, opaque surfaces.',
    icon: Layers,
  },
];

const PREFERENCE_TOGGLES: Array<{
  key: PreferenceToggleKey;
  title: string;
  description: string;
  icon: LucideIcon;
}> = [
  {
    key: 'lockOnStart',
    title: 'Lock screen on startup',
    description: 'Show the lock screen after FoundyOS starts. Unlock with the button or Enter.',
    icon: Lock,
  },
  {
    key: 'restoreSession',
    title: 'Restore windows on startup',
    description: 'Reopen the windows, positions and workspaces that were open when you left.',
    icon: Monitor,
  },
  {
    key: 'dockMagnify',
    title: 'Dock hover highlight',
    description: 'Gently enlarge dock icons when you point at them.',
    icon: Sparkles,
  },
];

const DATA_KEYS_INFO = [
  { key: 'foundyos.state.v1', label: 'Desktop state — files, settings, notifications, Snake scores' },
  { key: 'foundyos.prefs.v2', label: 'Personalization and shell preferences' },
  { key: 'foundyos.trash.v2', label: 'Recycle Bin entries and their snapshots' },
  { key: 'foundyos.app.*.v2', label: 'Per-app documents (Notes, Tasks, Paint, Code and more)' },
  { key: 'foundyos.session.v2', label: 'Optional window session (only when session restore is on)' },
  { key: 'foundyos-blobs (IndexedDB)', label: 'Uploaded photos, audio, video, documents and custom wallpapers' },
];

async function clearAllDataAndReload() {
  clearAllFoundyKeys();
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage may be unavailable; reloading still restores in-memory defaults.
  }
  try {
    await clearBlobStore();
  } catch {
    // IndexedDB may be unavailable; keys are already removed.
  }
  window.location.reload();
}

function isValidBackup(value: unknown): value is BackupFile {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Partial<BackupFile>;
  if (candidate.format !== 'foundyos-backup' || candidate.version !== 2) return false;
  const legacy = candidate.legacy;
  return (
    typeof legacy === 'object' &&
    legacy !== null &&
    typeof legacy.fs === 'object' &&
    legacy.fs !== null &&
    typeof legacy.fs.nodes === 'object' &&
    legacy.fs.nodes !== null &&
    typeof legacy.fs.rootId === 'string'
  );
}

function browserLabel(): string {
  const agent = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  if (/Edg\//.test(agent)) return 'Microsoft Edge';
  if (/Firefox\//.test(agent)) return 'Mozilla Firefox';
  if (/Chrome\//.test(agent)) return 'Chromium-based browser';
  if (/Safari\//.test(agent)) return 'Safari';
  return agent || 'Unknown browser';
}

export function Settings() {
  const settings = useOS((state) => state.settings);
  const fs = useOS((state) => state.fs);
  const scores = useOS((state) => state.snakeScores);
  const preferences = useOS((state) => state.preferences);
  const trash = useOS((state) => state.trash);
  const notifications = useOS((state) => state.notifications);
  const windows = useOS((state) => state.windows);
  const updateSettings = useOS((state) => state.updateSettings);
  const resetSettings = useOS((state) => state.resetSettings);
  const updatePreferences = useOS((state) => state.updatePreferences);
  const resetPreferences = useOS((state) => state.resetPreferences);
  const reorderDesktop = useOS((state) => state.reorderDesktop);
  const toggleDockApp = useOS((state) => state.toggleDockApp);
  const installApp = useOS((state) => state.installApp);
  const removeApp = useOS((state) => state.removeApp);
  const openApp = useOS((state) => state.openApp);
  const exportBackup = useOS((state) => state.exportBackup);
  const importBackup = useOS((state) => state.importBackup);
  const markAllNotificationsRead = useOS((state) => state.markAllNotificationsRead);
  const clearNotifications = useOS((state) => state.clearNotifications);
  const fsEmptyTrash = useOS((state) => state.fsEmptyTrash);

  const launchData = useOS(
    (state) => state.windows.find((window) => window.appId === 'settings')?.launchData ?? null,
  );
  const launchRequestId = launchData?.kind === 'settings' ? launchData.requestId : null;
  const launchSection = launchData?.kind === 'settings' ? launchData.section : undefined;
  const lastLaunchRequest = useRef<number | null>(launchRequestId);

  const [section, setSection] = useState<SettingsSection>(() =>
    launchSection && SECTION_ALIASES[launchSection] ? SECTION_ALIASES[launchSection] : 'appearance',
  );
  const [toast, setToast] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmEmptyTrash, setConfirmEmptyTrash] = useState(false);
  const [pendingBackup, setPendingBackup] = useState<BackupFile | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [blobStats, setBlobStats] = useState<{ count: number; bytes: number }>({ count: 0, bytes: 0 });
  const [permission, setPermission] = useState<string>(() =>
    typeof Notification === 'undefined' ? 'unsupported' : Notification.permission,
  );
  const [importError, setImportError] = useState<string | null>(null);
  const [wallpaperError, setWallpaperError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const toastTimer = useRef<number | null>(null);
  const customWallpaperUrl = useBlobUrl('custom-wallpaper', preferences.customWallpaper);

  // Follow launch requests such as Settings → Personalization from the desktop menu.
  useEffect(() => {
    if (launchRequestId === lastLaunchRequest.current) return;
    lastLaunchRequest.current = launchRequestId;
    if (launchSection && SECTION_ALIASES[launchSection]) {
      setSection(SECTION_ALIASES[launchSection]);
    }
  }, [launchRequestId, launchSection]);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  useEffect(
    () => () => {
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    },
    [],
  );

  const counts = useMemo(() => {
    const nodes = Object.values(fs.nodes);
    return {
      files: nodes.filter((node) => node.type === 'file').length,
      folders: nodes.filter((node) => node.type === 'folder').length - 1,
    };
  }, [fs.nodes]);

  // Measure IndexedDB blob usage whenever Storage or Performance is shown or the filesystem changes.
  const blobRefreshKey = `${section}|${trash.length}|${fs.nodes ? Object.keys(fs.nodes).length : 0}|${preferences.customWallpaper}`;
  useEffect(() => {
    if (section !== 'storage' && section !== 'performance' && section !== 'about') return;
    let cancelled = false;
    void (async () => {
      try {
        const ids = await listBlobIds();
        let bytes = 0;
        for (const id of ids) {
          const blob = await getBlob(id);
          if (blob) bytes += blob.size;
        }
        if (!cancelled) setBlobStats({ count: ids.length, bytes });
      } catch {
        if (!cancelled) setBlobStats({ count: 0, bytes: 0 });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [blobRefreshKey, section, trash.length, preferences.customWallpaper, fs.nodes]);

  useEffect(() => {
    if (section !== 'performance') return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 2000);
    return () => window.clearInterval(timer);
  }, [section]);

  const localStorageBytes = useMemo(() => {
    try {
      let total = 0;
      for (let index = 0; index < localStorage.length; index += 1) {
        const key = localStorage.key(index);
        if (!key || !key.startsWith('foundyos.')) continue;
        total += (localStorage.getItem(key)?.length ?? 0) * 2;
      }
      return total;
    } catch {
      return 0;
    }
  }, [section, fs, preferences, trash, notifications]);

  const unread = notifications.filter((note) => !note.read).length;
  const removedApps = preferences.removedApps;
  const installedCount = APP_ORDER.filter((id) => !removedApps.includes(id)).length;
  const originalDock = useMemo(() => APP_ORDER.slice(0, 7), []);

  const handleResetSettings = () => {
    resetSettings();
    showToast('Settings restored to defaults');
  };

  const handleResetPreferences = () => {
    resetPreferences();
    showToast('Personalization reset to defaults');
  };

  const moveDesktopShortcut = (id: string, direction: -1 | 1) => {
    const order = [...preferences.desktopOrder];
    const index = order.indexOf(id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= order.length) return;
    [order[index], order[target]] = [order[target], order[index]];
    reorderDesktop(order);
  };

  const handleWallpaperUpload = async (file: File | undefined) => {
    if (!file) return;
    setWallpaperError(null);
    if (!file.type.startsWith('image/')) {
      const message = 'Choose an image file (PNG, JPEG, WebP, GIF or SVG) for the wallpaper.';
      setWallpaperError(message);
      showToast(message);
      return;
    }
    setBusy('wallpaper');
    try {
      const ok = await putBlob('custom-wallpaper', file);
      if (!ok) throw new Error('IndexedDB is unavailable in this browser.');
      updatePreferences({ customWallpaper: true, customWallpaperName: file.name.slice(0, 120) });
      showToast('Custom wallpaper applied');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The wallpaper could not be saved.';
      setWallpaperError(message);
      showToast('Custom wallpaper could not be saved');
    } finally {
      setBusy(null);
    }
  };

  const removeCustomWallpaper = async () => {
    setBusy('wallpaper');
    try {
      await deleteBlob('custom-wallpaper');
    } catch {
      // Missing blob is fine.
    }
    updatePreferences({ customWallpaper: false, customWallpaperName: '' });
    setBusy(null);
    showToast('Custom wallpaper removed');
  };

  const handleExportBackup = async () => {
    setBusy('export');
    try {
      const backup = await exportBackup();
      const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
      downloadBlob(new Blob([JSON.stringify(backup)], { type: 'application/json' }), `foundyos-backup-${stamp}.json`);
      showToast(`Backup downloaded — ${Object.keys(backup.legacy.fs.nodes).length} filesystem items, ${backup.blobs.length} stored files`);
    } catch (error) {
      showToast(error instanceof Error ? `Backup failed: ${error.message}` : 'Backup failed');
    } finally {
      setBusy(null);
    }
  };

  const handleBackupFile = async (file: File | undefined) => {
    setImportError(null);
    if (!file) return;
    try {
      const parsed: unknown = JSON.parse(await file.text());
      if (!isValidBackup(parsed)) {
        const message = 'That file is not a valid FoundyOS backup.';
        setImportError(message);
        showToast(message);
        return;
      }
      setPendingBackup(parsed);
    } catch {
      const message = 'That file could not be read as a JSON backup.';
      setImportError(message);
      showToast(message);
    }
  };

  const confirmImportBackup = async () => {
    if (!pendingBackup) return;
    setBusy('import');
    try {
      await importBackup(pendingBackup);
      setPendingBackup(null);
      showToast('Backup restored');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The backup could not be restored.';
      setImportError(message);
      showToast(message);
    } finally {
      setBusy(null);
    }
  };

  const requestBrowserPermission = async () => {
    if (typeof Notification === 'undefined') return;
    try {
      const result = await Notification.requestPermission();
      setPermission(result);
    } catch {
      showToast('This browser did not allow the permission prompt');
    }
  };

  const emptyTrash = async () => {
    await fsEmptyTrash();
    setConfirmEmptyTrash(false);
    showToast('Recycle Bin emptied');
  };

  const performanceInfo = useMemo(() => {
    const nav = navigator as Navigator & { deviceMemory?: number };
    const perf = performance as Performance & {
      memory?: { usedJSHeapSize: number; totalJSHeapSize: number; jsHeapSizeLimit: number };
    };
    const standalone =
      typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches;
    return {
      cores: typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : null,
      memoryGb: typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null,
      heap: perf.memory
        ? {
            used: perf.memory.usedJSHeapSize,
            total: perf.memory.totalJSHeapSize,
            limit: perf.memory.jsHeapSizeLimit,
          }
        : null,
      online: typeof navigator.onLine === 'boolean' ? navigator.onLine : null,
      standalone,
      serviceWorker: typeof navigator.serviceWorker !== 'undefined' ? Boolean(navigator.serviceWorker.controller) : false,
      reducedMotion: typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      pixelRatio: typeof window.devicePixelRatio === 'number' ? window.devicePixelRatio : 1,
    };
  }, [section, now]);

  const shortcutGroups = useMemo(() => {
    const groups: Array<{ name: string; items: Array<{ keys: string; action: string }> }> = [
      { name: 'Desktop', items: [] },
      { name: 'Windows', items: [] },
      { name: 'Apps', items: [] },
    ];
    for (const shortcut of SHORTCUTS) {
      groups.find((group) => group.name === shortcut.group)?.items.push(shortcut);
    }
    return groups;
  }, []);

  return (
    <div className="settings" data-testid="settings-app">
      <aside className="settings__nav" aria-label="Settings sections">
        <div className="settings__profile">
          <span className="settings__avatar" aria-hidden="true">
            F
          </span>
          <div>
            <strong>FoundyOS</strong>
            <small>Personalize your desktop</small>
          </div>
        </div>
        <nav className="settings__nav-list">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                className={`settings__nav-item ${section === item.id ? 'is-active' : ''}`}
                onClick={() => setSection(item.id)}
                aria-current={section === item.id ? 'page' : undefined}
                data-testid={`settings-nav-${item.id}`}
              >
                <Icon size={17} aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
        <div className="settings__nav-foot">
          <ShieldCheck size={15} aria-hidden="true" />
          <span>Settings save automatically in this browser.</span>
        </div>
      </aside>

      <div className="settings__content" data-testid={`settings-section-${section}`}>
        <div className="settings__scroll">
          {section === 'appearance' && (
            <>
              <header className="settings__header">
                <h2>Appearance</h2>
                <p>Choose how FoundyOS looks and feels. Changes apply instantly and persist on this device.</p>
              </header>

              <section className="settings__group" aria-labelledby="settings-theme-title">
                <div className="settings__group-head">
                  <h3 id="settings-theme-title">Theme</h3>
                  <span>Currently {settings.theme === 'system' ? 'following system' : settings.theme}</span>
                </div>
                <div className="settings__theme-grid" role="radiogroup" aria-label="Theme">
                  {THEME_OPTIONS.map((option) => {
                    const Icon = option.icon;
                    const selected = settings.theme === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        className={`theme-card ${selected ? 'is-selected' : ''}`}
                        onClick={() => updateSettings({ theme: option.id })}
                        data-testid={`settings-theme-${option.id}`}
                      >
                        <span className={`theme-card__preview theme-card__preview--${option.id}`} aria-hidden="true">
                          <span className="theme-card__preview-bar" />
                          <span className="theme-card__preview-window" />
                          <span className="theme-card__preview-dock" />
                        </span>
                        <span className="theme-card__meta">
                          <span className="theme-card__name">
                            <Icon size={15} aria-hidden="true" />
                            {option.label}
                          </span>
                          <small>{option.description}</small>
                        </span>
                        {selected && (
                          <span className="settings__selected-check" aria-hidden="true">
                            <Check size={13} strokeWidth={3} />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </section>

              <section className="settings__group" aria-labelledby="settings-accent-title">
                <div className="settings__group-head">
                  <h3 id="settings-accent-title">Accent colour</h3>
                  <span>Buttons, highlights and focus rings</span>
                </div>
                <div className="settings__accents" role="group" aria-label="Accent colour">
                  {ACCENT_OPTIONS.map((option) => {
                    const selected = settings.accent === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        className={`accent-option ${selected ? 'is-selected' : ''}`}
                        onClick={() => updateSettings({ accent: option.id })}
                        aria-pressed={selected}
                        aria-label={`${option.label} accent`}
                        data-testid={`settings-accent-${option.id}`}
                      >
                        <span
                          className="accent-option__swatch"
                          style={{ backgroundColor: option.color }}
                          aria-hidden="true"
                        >
                          {selected && <Check size={17} strokeWidth={3} />}
                        </span>
                        <span className="accent-option__label">{option.label}</span>
                      </button>
                    );
                  })}
                </div>
              </section>

              <section className="settings__group" aria-labelledby="settings-wallpaper-title">
                <div className="settings__group-head">
                  <h3 id="settings-wallpaper-title">Animated wallpaper</h3>
                  <span>Each scene moves gently in the background</span>
                </div>
                <div className="settings__wallpapers" role="group" aria-label="Wallpaper">
                  {WALLPAPER_OPTIONS.map((option) => {
                    const selected = settings.wallpaper === option.id && !preferences.customWallpaper;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        className={`wallpaper-card ${selected ? 'is-selected' : ''}`}
                        onClick={() => {
                          updateSettings({ wallpaper: option.id });
                          if (preferences.customWallpaper) updatePreferences({ customWallpaper: false });
                        }}
                        aria-pressed={selected}
                        data-testid={`settings-wallpaper-${option.id}`}
                      >
                        <span className={`wallpaper-card__thumb wallpaper-card__thumb--${option.id}`} aria-hidden="true">
                          <span className="wallpaper-card__orb wallpaper-card__orb--one" />
                          <span className="wallpaper-card__orb wallpaper-card__orb--two" />
                          <span className="wallpaper-card__orb wallpaper-card__orb--three" />
                          {selected && (
                            <span className="wallpaper-card__check">
                              <Check size={14} strokeWidth={3} />
                            </span>
                          )}
                        </span>
                        <span className="wallpaper-card__text">
                          <strong>{option.label}</strong>
                          <small>{option.description}</small>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>

              <section className="settings__group" aria-labelledby="settings-custom-wallpaper-title">
                <div className="settings__group-head">
                  <h3 id="settings-custom-wallpaper-title">
                    <ImageIcon size={16} aria-hidden="true" /> Custom wallpaper
                  </h3>
                  <span>{preferences.customWallpaper ? 'Using your image' : 'Use one of your own images'}</span>
                </div>
                <div className="settings__custom-wallpaper">
                  <div className="settings__custom-wallpaper-preview" data-testid="settings-custom-wallpaper-preview">
                    {customWallpaperUrl ? (
                      <img src={customWallpaperUrl} alt="Custom wallpaper preview" />
                    ) : (
                      <span>
                        <ImageIcon size={22} aria-hidden="true" />
                        No custom image
                      </span>
                    )}
                  </div>
                  <div className="settings__custom-wallpaper-body">
                    <p>
                      Pick a PNG, JPEG, WebP, GIF or SVG from this device. The image is stored in this browser&apos;s
                      IndexedDB and never uploaded.
                    </p>
                    {preferences.customWallpaper && (
                      <small data-testid="settings-custom-wallpaper-name">Current: {preferences.customWallpaperName || 'Custom image'}</small>
                    )}
                    <div className="settings__data-actions">
                      <label className={`soft-button settings__file-button ${busy === 'wallpaper' ? 'is-busy' : ''}`}>
                        <Upload size={15} aria-hidden="true" />
                        {preferences.customWallpaper ? 'Replace image…' : 'Choose image…'}
                        <input
                          type="file"
                          accept="image/*"
                          className="sr-only"
                          onChange={(event) => {
                            void handleWallpaperUpload(event.target.files?.[0]);
                            event.target.value = '';
                          }}
                          data-testid="settings-wallpaper-upload"
                        />
                      </label>
                      {preferences.customWallpaper && (
                        <button
                          type="button"
                          className="soft-button"
                          onClick={() => void removeCustomWallpaper()}
                          data-testid="settings-wallpaper-remove"
                        >
                          <Trash2 size={15} aria-hidden="true" />
                          Remove custom wallpaper
                        </button>
                      )}
                    </div>
                    {wallpaperError && (
                      <p className="settings__inline-error" role="alert" data-testid="settings-wallpaper-error">
                        {wallpaperError}
                      </p>
                    )}
                    <div className="settings__segmented" role="group" aria-label="Wallpaper fit">
                      {(['cover', 'contain'] as const).map((fit) => (
                        <button
                          key={fit}
                          type="button"
                          className={`chip ${preferences.wallpaperFit === fit ? 'is-active' : ''}`}
                          aria-pressed={preferences.wallpaperFit === fit}
                          onClick={() => updatePreferences({ wallpaperFit: fit })}
                          data-testid={`settings-wallpaper-fit-${fit}`}
                        >
                          {fit === 'cover' ? 'Fill screen (cover)' : 'Fit whole image (contain)'}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </section>

              <section className="settings__group" aria-labelledby="settings-icons-title">
                <div className="settings__group-head">
                  <h3 id="settings-icons-title">Desktop icon size</h3>
                  <span>Applies to shortcuts on every workspace</span>
                </div>
                <div className="settings__segmented" role="group" aria-label="Desktop icon size">
                  {ICON_SIZES.map((size) => (
                    <button
                      key={size.id}
                      type="button"
                      className={`chip ${preferences.iconSize === size.id ? 'is-active' : ''}`}
                      aria-pressed={preferences.iconSize === size.id}
                      onClick={() => updatePreferences({ iconSize: size.id })}
                      data-testid={`settings-iconsize-${size.id}`}
                    >
                      {size.label}
                    </button>
                  ))}
                </div>
              </section>

              <div className="settings__reset-row">
                <button type="button" className="soft-button" onClick={handleResetSettings}>
                  <RotateCcw size={15} aria-hidden="true" />
                  Reset settings to defaults
                </button>
              </div>
            </>
          )}

          {section === 'personalization' && (
            <>
              <header className="settings__header">
                <h2>Personalization</h2>
                <p>Arrange desktop shortcuts, choose which apps sit on the dock and decide how sessions start.</p>
              </header>

              <section className="settings__group" aria-labelledby="settings-desktop-order-title">
                <div className="settings__group-head">
                  <h3 id="settings-desktop-order-title">Desktop shortcuts</h3>
                  <span>Use the arrows to change the icon order</span>
                </div>
                <div className="settings__list" data-testid="settings-desktop-order">
                  {preferences.desktopOrder.map((id, index) => (
                    <div className="settings__list-row" key={id} data-testid={`settings-desktop-row-${id}`}>
                      <span className="settings__list-icon" aria-hidden="true">
                        <LayoutGrid size={16} />
                      </span>
                      <div className="settings__list-text">
                        <strong>{DESKTOP_LABELS[id] ?? id}</strong>
                        <small>Position {index + 1}</small>
                      </div>
                      <div className="settings__row-actions">
                        <button
                          type="button"
                          className="icon-button"
                          aria-label={`Move ${DESKTOP_LABELS[id] ?? id} up`}
                          disabled={index === 0}
                          onClick={() => moveDesktopShortcut(id, -1)}
                          data-testid={`settings-desktop-up-${id}`}
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          className="icon-button"
                          aria-label={`Move ${DESKTOP_LABELS[id] ?? id} down`}
                          disabled={index === preferences.desktopOrder.length - 1}
                          onClick={() => moveDesktopShortcut(id, 1)}
                          data-testid={`settings-desktop-down-${id}`}
                        >
                          ↓
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <section className="settings__group" aria-labelledby="settings-dock-apps-title">
                <div className="settings__group-head">
                  <h3 id="settings-dock-apps-title">Dock apps</h3>
                  <span>Drag icons on the dock or toggle apps here</span>
                </div>
                <div className="settings__app-toggle-grid">
                  {APP_ORDER.filter((id) => !removedApps.includes(id)).map((id) => {
                    const app = APPS[id];
                    const isCore = originalDock.includes(id);
                    const onDock = preferences.dockApps.includes(id) && !preferences.dockHidden.includes(id);
                    return (
                      <label className="settings__check-row" key={id}>
                        <input
                          type="checkbox"
                          checked={isCore || onDock}
                          disabled={isCore}
                          onChange={() => toggleDockApp(id as AppId)}
                          data-testid={`settings-dockapp-${id}`}
                        />
                        <span>{app.name}</span>
                        {isCore && <small>Always shown</small>}
                        {!isCore && !onDock && preferences.dockHidden.includes(id) && <small>Hidden</small>}
                      </label>
                    );
                  })}
                </div>
                <p className="settings__hint">On phones, only the original core apps stay on the dock to fit the screen.</p>
              </section>

              <section className="settings__group" aria-labelledby="settings-startup-title">
                <div className="settings__group-head">
                  <h3 id="settings-startup-title">Startup &amp; dock behaviour</h3>
                  <span>Saved as personalization preferences</span>
                </div>
                <div className="settings__toggles">
                  {PREFERENCE_TOGGLES.map((option) => {
                    const Icon = option.icon;
                    const enabled = preferences[option.key];
                    return (
                      <div className="toggle-row" key={option.key}>
                        <span className="toggle-row__icon" aria-hidden="true">
                          <Icon size={18} />
                        </span>
                        <div className="toggle-row__text">
                          <strong id={`pref-label-${option.key}`}>{option.title}</strong>
                          <p>{option.description}</p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={enabled}
                          aria-labelledby={`pref-label-${option.key}`}
                          className={`switch ${enabled ? 'is-on' : ''}`}
                          onClick={() => updatePreferences({ [option.key]: !enabled })}
                          data-testid={`settings-pref-${option.key}`}
                        >
                          <span className="switch__knob" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>

              <div className="settings__reset-row">
                <button type="button" className="soft-button" onClick={handleResetPreferences} data-testid="settings-reset-personalization">
                  <RotateCcw size={15} aria-hidden="true" />
                  Reset personalization to defaults
                </button>
              </div>
            </>
          )}

          {section === 'accessibility' && (
            <>
              <header className="settings__header">
                <h2>Accessibility</h2>
                <p>Make FoundyOS more comfortable to use. These options apply across the entire desktop right away.</p>
              </header>

              <section className="settings__group" aria-labelledby="settings-access-title">
                <div className="settings__group-head">
                  <h3 id="settings-access-title">Comfort &amp; visibility</h3>
                  <span>Saved with your other preferences</span>
                </div>
                <div className="settings__toggles">
                  {ACCESSIBILITY_OPTIONS.map((option) => {
                    const Icon = option.icon;
                    const enabled = settings[option.key];
                    return (
                      <div className="toggle-row" key={option.key}>
                        <span className="toggle-row__icon" aria-hidden="true">
                          <Icon size={18} />
                        </span>
                        <div className="toggle-row__text">
                          <strong id={`toggle-label-${option.key}`}>{option.title}</strong>
                          <p>{option.description}</p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={enabled}
                          aria-labelledby={`toggle-label-${option.key}`}
                          className={`switch ${enabled ? 'is-on' : ''}`}
                          onClick={() => updateSettings({ [option.key]: !enabled })}
                          data-testid={`settings-toggle-${option.key}`}
                        >
                          <span className="switch__knob" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>

              <div className="settings__callout">
                <Sparkles size={17} aria-hidden="true" />
                <div>
                  <strong>Reduced motion follows your choice</strong>
                  <p>
                    Turn on Reduce motion to freeze the animated wallpaper and tone down transitions in
                    windows, menus and the Dock.
                  </p>
                </div>
              </div>
            </>
          )}

          {section === 'storage' && (
            <>
              <header className="settings__header">
                <h2>Storage</h2>
                <p>Everything FoundyOS keeps lives in this browser. Here is what is currently stored on this device.</p>
              </header>

              <div className="about-stats">
                <div className="about-stat">
                  <FileText size={17} aria-hidden="true" />
                  <strong data-testid="settings-storage-files">{counts.files}</strong>
                  <span>files in your virtual filesystem</span>
                </div>
                <div className="about-stat">
                  <HardDrive size={17} aria-hidden="true" />
                  <strong data-testid="settings-storage-bytes">{formatBytes(localStorageBytes + blobStats.bytes)}</strong>
                  <span>used by FoundyOS data in this browser</span>
                </div>
                <div className="about-stat">
                  <Database size={17} aria-hidden="true" />
                  <strong data-testid="settings-storage-blobs">{blobStats.count}</strong>
                  <span>binary files kept in IndexedDB blob storage</span>
                </div>
              </div>

              <section className="settings__group" aria-labelledby="settings-storage-breakdown-title">
                <div className="settings__group-head">
                  <h3 id="settings-storage-breakdown-title">Where your data lives</h3>
                  <span>Nothing leaves this device</span>
                </div>
                <div className="settings__list">
                  <div className="settings__list-row">
                    <span className="settings__list-icon" aria-hidden="true">
                      <Database size={16} />
                    </span>
                    <div className="settings__list-text">
                      <strong>Browser local storage</strong>
                      <small>Desktop state, preferences, per-app data, trash snapshots and an optional window session.</small>
                    </div>
                    <span className="badge">{formatBytes(localStorageBytes)}</span>
                  </div>
                  <div className="settings__list-row">
                    <span className="settings__list-icon" aria-hidden="true">
                      <HardDrive size={16} />
                    </span>
                    <div className="settings__list-text">
                      <strong>IndexedDB blob storage</strong>
                      <small>Uploaded photos, audio, video, documents, single-file downloads and custom wallpapers.</small>
                    </div>
                    <span className="badge">{blobStats.count} files · {formatBytes(blobStats.bytes)}</span>
                  </div>
                  <div className="settings__list-row">
                    <span className="settings__list-icon" aria-hidden="true">
                      <Trash2 size={16} />
                    </span>
                    <div className="settings__list-text">
                      <strong>Recycle Bin</strong>
                      <small>Deleted items stay restorable until you remove them here or empty the bin in Files.</small>
                    </div>
                    <span className="badge" data-testid="settings-storage-trash">{trash.length} items</span>
                  </div>
                </div>
                <div className="settings__data-actions">
                  <button
                    type="button"
                    className="soft-button soft-button--danger"
                    onClick={() => setConfirmEmptyTrash(true)}
                    disabled={trash.length === 0}
                    data-testid="settings-empty-trash"
                  >
                    <Trash2 size={15} aria-hidden="true" />
                    Empty Recycle Bin
                  </button>
                </div>
                <p className="settings__hint">
                  Your browser may clear this data if you clear site data or use private browsing. Use a backup from
                  Backup and recovery to keep a copy.
                </p>
              </section>
            </>
          )}

          {section === 'applications' && (
            <>
              <header className="settings__header">
                <h2>Applications</h2>
                <p>{installedCount} of {APP_ORDER.length} built-in apps are available. Opening, installing and removing apps never touches your files.</p>
              </header>

              <section className="settings__group" aria-labelledby="settings-apps-title">
                <div className="settings__group-head">
                  <h3 id="settings-apps-title">Built-in apps</h3>
                  <span>Core apps cannot be removed</span>
                </div>
                <div className="settings__list">
                  {APP_ORDER.map((id) => {
                    const app = APPS[id];
                    const Icon = app.icon;
                    const removed = removedApps.includes(id);
                    const isOpen = windows.some((window) => window.appId === id);
                    return (
                      <div className="settings__list-row" key={id} data-testid={`settings-app-row-${id}`}>
                        <span className="settings__list-icon settings__list-icon--app" aria-hidden="true" style={{ background: app.tile }}>
                          <Icon size={16} />
                        </span>
                        <div className="settings__list-text">
                          <strong>{app.name}</strong>
                          <small>{app.category} · {app.description}</small>
                        </div>
                        <div className="settings__row-actions">
                          <button
                            type="button"
                            className="soft-button soft-button--small"
                            disabled={removed}
                            onClick={() => openApp(id, { area: { width: window.innerWidth, height: window.innerHeight - 44 } })}
                            data-testid={`settings-app-open-${id}`}
                          >
                            {isOpen ? 'Focus' : 'Open'}
                          </button>
                          {!app.core && (
                            <button
                              type="button"
                              className={`soft-button soft-button--small ${removed ? '' : 'soft-button--danger'}`}
                              onClick={() => {
                                if (removed) {
                                  installApp(id);
                                  showToast(`${app.name} installed`);
                                } else {
                                  removeApp(id);
                                  showToast(`${app.name} removed — your data is untouched`);
                                }
                              }}
                              data-testid={`settings-app-toggle-${id}`}
                            >
                              {removed ? 'Install' : 'Remove'}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
                <p className="settings__hint">Removing an app only hides it from the dock and Start menu. Its documents stay saved and come back when you install it again.</p>
              </section>
            </>
          )}

          {section === 'notifications' && (
            <>
              <header className="settings__header">
                <h2>Notifications</h2>
                <p>Control reminders inside FoundyOS and review what this browser allows.</p>
              </header>

              <section className="settings__group" aria-labelledby="settings-notify-title">
                <div className="settings__group-head">
                  <h3 id="settings-notify-title">Reminders</h3>
                  <span>{unread} unread of {notifications.length}</span>
                </div>
                <div className="settings__toggles">
                  <div className="toggle-row">
                    <span className="toggle-row__icon" aria-hidden="true">
                      <Bell size={18} />
                    </span>
                    <div className="toggle-row__text">
                      <strong id="pref-label-notifyReminders">Task and calendar reminders</strong>
                      <p>Show a notification in the FoundyOS notification center when a task or event is due.</p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={preferences.notifyReminders}
                      aria-labelledby="pref-label-notifyReminders"
                      className={`switch ${preferences.notifyReminders ? 'is-on' : ''}`}
                      onClick={() => updatePreferences({ notifyReminders: !preferences.notifyReminders })}
                      data-testid="settings-pref-notifyReminders"
                    >
                      <span className="switch__knob" />
                    </button>
                  </div>
                </div>
                <div className="settings__data-actions">
                  <button
                    type="button"
                    className="soft-button"
                    onClick={() => {
                      markAllNotificationsRead();
                      showToast('All notifications marked as read');
                    }}
                    disabled={unread === 0}
                    data-testid="settings-notifications-read"
                  >
                    Mark all as read
                  </button>
                  <button
                    type="button"
                    className="soft-button soft-button--danger"
                    onClick={() => {
                      clearNotifications();
                      showToast('Notifications cleared');
                    }}
                    disabled={notifications.length === 0}
                    data-testid="settings-notifications-clear"
                  >
                    <Trash2 size={15} aria-hidden="true" />
                    Clear notifications
                  </button>
                </div>
              </section>

              <section className="settings__group" aria-labelledby="settings-browser-notify-title">
                <div className="settings__group-head">
                  <h3 id="settings-browser-notify-title">Browser notification permission</h3>
                  <span>Reported live by this browser</span>
                </div>
                <p className="settings__hint" data-testid="settings-notification-permission">
                  Current permission: <strong>{permission}</strong>. FoundyOS itself always shows notifications in its
                  own notification center and never sends them to a server.
                </p>
                {permission === 'default' && (
                  <div className="settings__data-actions">
                    <button type="button" className="soft-button" onClick={() => void requestBrowserPermission()} data-testid="settings-notification-ask">
                      Ask browser for permission
                    </button>
                  </div>
                )}
              </section>
            </>
          )}

          {section === 'shortcuts' && (
            <>
              <header className="settings__header">
                <h2>Keyboard shortcuts</h2>
                <p>Move around FoundyOS without leaving the keyboard. Shortcuts work from anywhere unless an app uses the same keys.</p>
              </header>
              {shortcutGroups.map((group) => (
                <section className="settings__group" key={group.name} aria-labelledby={`settings-shortcut-${group.name}`}>
                  <div className="settings__group-head">
                    <h3 id={`settings-shortcut-${group.name}`}>
                      <Keyboard size={16} aria-hidden="true" /> {group.name}
                    </h3>
                    <span>{group.items.length} shortcuts</span>
                  </div>
                  <div className="shortcut-list">
                    {group.items.map((shortcut) => (
                      <div className="shortcut-row" key={shortcut.keys}>
                        <span>{shortcut.action}</span>
                        <kbd>{shortcut.keys}</kbd>
                      </div>
                    ))}
                  </div>
                </section>
              ))}
              <p className="settings__hint">
                On macOS use ⌘ where Ctrl is listed. Alt + Tab and browser-level shortcuts can be captured by your
                operating system or browser; the desktop menu offers the same window actions with a mouse.
              </p>
            </>
          )}

          {section === 'privacy' && (
            <>
              <header className="settings__header">
                <h2>Privacy</h2>
                <p>FoundyOS is local-first. There is no account, no analytics service and no server that receives your data.</p>
              </header>

              <div className="settings__callout">
                <ShieldCheck size={17} aria-hidden="true" />
                <div>
                  <strong>Nothing is uploaded</strong>
                  <p>
                    Files, notes, tasks, photos, settings and backups stay in this browser profile. The app only
                    fetches its own static files so it can run and work offline.
                  </p>
                </div>
              </div>

              <section className="settings__group" aria-labelledby="settings-privacy-stored-title">
                <div className="settings__group-head">
                  <h3 id="settings-privacy-stored-title">What is stored on this device</h3>
                  <span>Local storage and IndexedDB only</span>
                </div>
                <div className="settings__list">
                  {DATA_KEYS_INFO.map((item) => (
                    <div className="settings__list-row" key={item.key}>
                      <span className="settings__list-icon" aria-hidden="true">
                        <Database size={16} />
                      </span>
                      <div className="settings__list-text">
                        <strong>{item.label}</strong>
                        <small><code>{item.key}</code></small>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <section className="settings__group" aria-labelledby="settings-privacy-schema-title">
                <div className="settings__group-head">
                  <h3 id="settings-privacy-schema-title">Data format &amp; migrations</h3>
                  <span>Legacy v1 data stays readable</span>
                </div>
                {STORAGE_MIGRATIONS.map((migration) => (
                  <p className="settings__hint" key={`${migration.from}-${migration.to}`}>
                    <strong>v{migration.from} → v{migration.to}:</strong> {migration.description}
                  </p>
                ))}
                <p className="settings__hint">
                  Clearing all data removes every <code>foundyos.*</code> key and the IndexedDB blob database, and
                  leaves other sites and apps in this browser untouched.
                </p>
              </section>

              <section className="settings__group" aria-labelledby="settings-privacy-control-title">
                <div className="settings__group-head">
                  <h3 id="settings-privacy-control-title">Your controls</h3>
                </div>
                <div className="settings__data-actions">
                  <button
                    type="button"
                    className="soft-button"
                    onClick={() => {
                      clearNotifications();
                      showToast('Notifications cleared');
                    }}
                    disabled={notifications.length === 0}
                    data-testid="settings-privacy-clear-notifications"
                  >
                    Delete notification history ({notifications.length})
                  </button>
                </div>
              </section>
            </>
          )}

          {section === 'backup' && (
            <>
              <header className="settings__header">
                <h2>Backup and recovery</h2>
                <p>Download one file that contains all FoundyOS data, or restore a backup you made earlier.</p>
              </header>

              <section className="settings__group" aria-labelledby="settings-backup-export-title">
                <div className="settings__group-head">
                  <h3 id="settings-backup-export-title">
                    <Download size={16} aria-hidden="true" /> Create a backup
                  </h3>
                  <span>JSON file, saved to your device</span>
                </div>
                <p className="settings__hint">
                  The backup includes your virtual filesystem, uploaded binary files, settings, personalization,
                  Recycle Bin, per-app documents, notifications and Snake scores. Keep it somewhere safe — it is not
                  encrypted and may contain personal notes or photos.
                </p>
                <div className="settings__data-actions">
                  <button
                    type="button"
                    className="primary-button"
                    onClick={() => void handleExportBackup()}
                    disabled={busy === 'export'}
                    data-testid="settings-backup-export"
                  >
                    <Download size={15} aria-hidden="true" />
                    {busy === 'export' ? 'Preparing backup…' : 'Download backup'}
                  </button>
                </div>
              </section>

              <section className="settings__group" aria-labelledby="settings-backup-import-title">
                <div className="settings__group-head">
                  <h3 id="settings-backup-import-title">
                    <Upload size={16} aria-hidden="true" /> Restore from a backup
                  </h3>
                  <span>Replaces current FoundyOS data</span>
                </div>
                <p className="settings__hint">
                  Choose a <code>foundyos-backup-*.json</code> file. You will see a summary and can cancel before
                  anything changes. A backup from an unknown format or a damaged file is rejected and your current
                  data stays as it is.
                </p>
                <div className="settings__data-actions">
                  <label className="soft-button settings__file-button">
                    <Upload size={15} aria-hidden="true" />
                    Choose backup file…
                    <input
                      type="file"
                      accept="application/json,.json"
                      className="sr-only"
                      onChange={(event) => {
                        void handleBackupFile(event.target.files?.[0]);
                        event.target.value = '';
                      }}
                      data-testid="settings-backup-import-input"
                    />
                  </label>
                </div>
                {importError && (
                  <p className="settings__inline-error" role="alert" data-testid="settings-backup-error">
                    {importError}
                  </p>
                )}
              </section>

              <section className="settings__group" aria-labelledby="settings-backup-tips-title">
                <div className="settings__group-head">
                  <h3 id="settings-backup-tips-title">Recovery tips</h3>
                </div>
                <ul className="settings__tips">
                  <li>Deleted something by mistake? Open Files → Recycle Bin and restore it without a backup.</li>
                  <li>Moving to another browser or computer? Download a backup here, then restore it there.</li>
                  <li>App updates never clear your data: FoundyOS keeps versioned storage schemas and migrates them in place.</li>
                </ul>
              </section>
            </>
          )}

          {section === 'performance' && (
            <>
              <header className="settings__header">
                <h2>Performance</h2>
                <p>Real values reported by this browser are marked “Live”. Anything FoundyOS cannot read is shown as unavailable instead of being estimated.</p>
              </header>

              <section className="settings__group" aria-labelledby="settings-perf-live-title">
                <div className="settings__group-head">
                  <h3 id="settings-perf-live-title">This browser session</h3>
                  <span>Live · updated {new Date(now).toLocaleTimeString()}</span>
                </div>
                <div className="settings__list">
                  <div className="settings__list-row">
                    <span className="settings__list-icon" aria-hidden="true"><Gauge size={16} /></span>
                    <div className="settings__list-text">
                      <strong>Logical processor cores</strong>
                      <small>Live from <code>navigator.hardwareConcurrency</code></small>
                    </div>
                    <span className="badge" data-testid="settings-perf-cores">{performanceInfo.cores ?? 'Unavailable'}</span>
                  </div>
                  <div className="settings__list-row">
                    <span className="settings__list-icon" aria-hidden="true"><Layers size={16} /></span>
                    <div className="settings__list-text">
                      <strong>Device memory hint</strong>
                      <small>Live from <code>navigator.deviceMemory</code> when the browser exposes it</small>
                    </div>
                    <span className="badge" data-testid="settings-perf-memory">
                      {performanceInfo.memoryGb !== null ? `${performanceInfo.memoryGb} GB` : 'Not exposed by this browser'}
                    </span>
                  </div>
                  <div className="settings__list-row">
                    <span className="settings__list-icon" aria-hidden="true"><Database size={16} /></span>
                    <div className="settings__list-text">
                      <strong>JavaScript heap in use</strong>
                      <small>Live from <code>performance.memory</code> (Chromium only)</small>
                    </div>
                    <span className="badge" data-testid="settings-perf-heap">
                      {performanceInfo.heap
                        ? `${formatBytes(performanceInfo.heap.used)} of ${formatBytes(performanceInfo.heap.limit)}`
                        : 'Not exposed by this browser'}
                    </span>
                  </div>
                  <div className="settings__list-row">
                    <span className="settings__list-icon" aria-hidden="true"><Monitor size={16} /></span>
                    <div className="settings__list-text">
                      <strong>Display</strong>
                      <small>Live window size and device pixel ratio</small>
                    </div>
                    <span className="badge">{window.innerWidth} × {window.innerHeight} @ {performanceInfo.pixelRatio}x</span>
                  </div>
                  <div className="settings__list-row">
                    <span className="settings__list-icon" aria-hidden="true"><Bell size={16} /></span>
                    <div className="settings__list-text">
                      <strong>Network &amp; install mode</strong>
                      <small>Live from the browser</small>
                    </div>
                    <span className="badge" data-testid="settings-perf-network">
                      {performanceInfo.online === null ? 'Unknown' : performanceInfo.online ? 'Online' : 'Offline'}
                      {' · '}
                      {performanceInfo.standalone ? 'Installed app' : 'Browser tab'}
                      {' · '}
                      {performanceInfo.serviceWorker ? 'Offline cache active' : 'Offline cache not active yet'}
                    </span>
                  </div>
                  <div className="settings__list-row">
                    <span className="settings__list-icon" aria-hidden="true"><Sparkles size={16} /></span>
                    <div className="settings__list-text">
                      <strong>System motion preference</strong>
                      <small>Live from <code>prefers-reduced-motion</code></small>
                    </div>
                    <span className="badge">{performanceInfo.reducedMotion ? 'Reduce motion requested' : 'No preference'}</span>
                  </div>
                </div>
              </section>

              <section className="settings__group" aria-labelledby="settings-perf-tips-title">
                <div className="settings__group-head">
                  <h3 id="settings-perf-tips-title">Keep FoundyOS responsive</h3>
                </div>
                <ul className="settings__tips">
                  <li>Turn on Reduce motion in Accessibility if animations feel distracting or slow.</li>
                  <li>Empty the Recycle Bin in Files to free space used by deleted binary files.</li>
                  <li>Keep fewer than a dozen windows open on low-memory devices; minimized apps keep their state.</li>
                  <li>System Monitor shows simulated activity for demonstration and does not measure your device.</li>
                </ul>
                <div className="settings__data-actions">
                  <button type="button" className="soft-button" onClick={() => setSection('accessibility')}>
                    <Accessibility size={15} aria-hidden="true" />
                    Open Accessibility settings
                  </button>
                </div>
              </section>
            </>
          )}

          {section === 'about' && (
            <>
              <header className="settings__header">
                <h2>About FoundyOS</h2>
                <p>FoundyOS is a self-contained desktop environment built with React and TypeScript that runs entirely in your browser.</p>
              </header>

              <section className="about-hero">
                <span className="about-hero__mark" aria-hidden="true">
                  F
                </span>
                <div>
                  <h3>FoundyOS 1.1</h3>
                  <p>Codename “Wavecrest” · Browser desktop environment</p>
                </div>
              </section>

              <div className="about-stats">
                <div className="about-stat">
                  <HardDrive size={17} aria-hidden="true" />
                  <strong>{counts.files + counts.folders + 1}</strong>
                  <span>items in your virtual filesystem</span>
                </div>
                <div className="about-stat">
                  <FileText size={17} aria-hidden="true" />
                  <strong>{counts.files}</strong>
                  <span>text files ready to edit</span>
                </div>
                <div className="about-stat">
                  <Gamepad2 size={17} aria-hidden="true" />
                  <strong>{scores[0]?.score ?? 0}</strong>
                  <span>best Snake score</span>
                </div>
              </div>

              <section className="settings__group" aria-labelledby="settings-about-browser-title">
                <div className="settings__group-head">
                  <h3 id="settings-about-browser-title">Browser &amp; system</h3>
                  <span>Reported by this browser</span>
                </div>
                <div className="settings__list">
                  <div className="settings__list-row">
                    <span className="settings__list-icon" aria-hidden="true"><Monitor size={16} /></span>
                    <div className="settings__list-text">
                      <strong>Browser</strong>
                      <small data-testid="settings-about-ua">{navigator.userAgent}</small>
                    </div>
                    <span className="badge">{browserLabel()}</span>
                  </div>
                  <div className="settings__list-row">
                    <span className="settings__list-icon" aria-hidden="true"><Layers size={16} /></span>
                    <div className="settings__list-text">
                      <strong>Platform &amp; language</strong>
                      <small>From <code>navigator.platform</code> and <code>navigator.language</code></small>
                    </div>
                    <span className="badge">{navigator.platform || 'Unknown'} · {navigator.language || 'Unknown'}</span>
                  </div>
                  <div className="settings__list-row">
                    <span className="settings__list-icon" aria-hidden="true"><Sparkles size={16} /></span>
                    <div className="settings__list-text">
                      <strong>FoundyOS version</strong>
                      <small>Storage schema version 2 · 17 built-in apps</small>
                    </div>
                    <span className="badge">1.1.0</span>
                  </div>
                </div>
              </section>

              <section className="settings__group" aria-labelledby="settings-data-title">
                <div className="settings__group-head">
                  <h3 id="settings-data-title">
                    <Database size={16} aria-hidden="true" /> Your data
                  </h3>
                </div>
                <div className="settings__data">
                  <p>
                    Files, settings, notifications and Snake scores are saved in this browser&apos;s local storage;
                    uploaded binary files live in IndexedDB. Nothing is uploaded to a server.
                  </p>
                  <div className="settings__data-actions">
                    <button type="button" className="soft-button" onClick={handleResetSettings}>
                      <RotateCcw size={15} aria-hidden="true" />
                      Reset settings
                    </button>
                    <button
                      type="button"
                      className="soft-button soft-button--danger"
                      onClick={() => setConfirmReset(true)}
                      data-testid="settings-clear-data"
                    >
                      <Trash2 size={15} aria-hidden="true" />
                      Clear all FoundyOS data
                    </button>
                  </div>
                </div>
              </section>
            </>
          )}
        </div>
      </div>

      {toast && (
        <div className="settings__toast" role="status">
          {toast}
        </div>
      )}

      {confirmReset && (
        <div
          className="dialog-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setConfirmReset(false);
          }}
        >
          <div className="dialog" role="alertdialog" aria-modal="true" aria-labelledby="settings-reset-title">
            <div className="dialog__icon dialog__icon--danger">
              <Trash2 size={22} aria-hidden="true" />
            </div>
            <h3 id="settings-reset-title">Clear all FoundyOS data?</h3>
            <p>
              This removes every file and folder you created, uploaded files, documents from all apps, Snake scores,
              notifications, the Recycle Bin and all settings, then restarts the desktop with fresh defaults. This
              cannot be undone — download a backup first if you might need your data later.
            </p>
            <div className="dialog__actions">
              <button type="button" className="soft-button" onClick={() => setConfirmReset(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="primary-button primary-button--danger"
                onClick={() => void clearAllDataAndReload()}
                data-testid="settings-clear-confirm"
              >
                Clear everything
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmEmptyTrash && (
        <div
          className="dialog-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setConfirmEmptyTrash(false);
          }}
        >
          <div className="dialog" role="alertdialog" aria-modal="true" aria-labelledby="settings-empty-trash-title">
            <div className="dialog__icon dialog__icon--danger">
              <Trash2 size={22} aria-hidden="true" />
            </div>
            <h3 id="settings-empty-trash-title">Empty the Recycle Bin?</h3>
            <p>
              {trash.length === 1 ? '1 deleted item' : `${trash.length} deleted items`} will be permanently removed,
              including any uploaded binary files they contain. This cannot be undone.
            </p>
            <div className="dialog__actions">
              <button type="button" className="soft-button" onClick={() => setConfirmEmptyTrash(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="primary-button primary-button--danger"
                onClick={() => void emptyTrash()}
                data-testid="settings-empty-trash-confirm"
              >
                Empty Recycle Bin
              </button>
            </div>
          </div>
        </div>
      )}

      {pendingBackup && (
        <div
          className="dialog-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setPendingBackup(null);
          }}
        >
          <div className="dialog" role="alertdialog" aria-modal="true" aria-labelledby="settings-import-title" data-testid="settings-import-confirm">
            <div className="dialog__icon">
              <Upload size={22} aria-hidden="true" />
            </div>
            <h3 id="settings-import-title">Restore this backup?</h3>
            <p>
              This backup was created {new Date(pendingBackup.createdAt || 0).toLocaleString()} and contains{' '}
              {Object.keys(pendingBackup.legacy.fs.nodes).length} filesystem items and {pendingBackup.blobs?.length ?? 0}{' '}
              stored binary files. Restoring replaces your current files, settings, Recycle Bin and app documents.
            </p>
            <div className="dialog__actions">
              <button type="button" className="soft-button" onClick={() => setPendingBackup(null)} disabled={busy === 'import'}>
                Cancel
              </button>
              <button
                type="button"
                className="primary-button"
                onClick={() => void confirmImportBackup()}
                disabled={busy === 'import'}
                data-testid="settings-import-confirm-button"
              >
                {busy === 'import' ? 'Restoring…' : 'Restore backup'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
