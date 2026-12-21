import {
  Accessibility,
  BellRing,
  Check,
  Database,
  Download,
  Eye,
  FileText,
  Gamepad2,
  HardDrive,
  Info,
  Keyboard,
  Layers,
  LayoutGrid,
  Monitor,
  Moon,
  Palette,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  Type,
  Upload,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  backupFilename,
  createBackup,
  downloadTextFile,
  MAX_BACKUP_BYTES,
  parseBackup,
  serializeBackup,
} from '../lib/backup';
import type { BackupFile, BackupPreview } from '../lib/backup';
import { ACCENTS } from '../lib/color';
import { DEFAULT_DOCK_SIZE, DEFAULT_INTERFACE_SCALE } from '../lib/defaultData';
import { MAX_CUSTOM_WALLPAPER_LENGTH, STORAGE_KEY } from '../lib/storage';
import { FOUNDYOS_CODENAME, FOUNDYOS_VERSION } from '../lib/version';
import { getTrashedNodes, isNodeTrashed } from '../lib/vfs';
import { buildPersistedState, useOS } from '../store/useOS';
import type { AccentId, DockSize, SettingsSection, ThemeMode, WallpaperId } from '../types';

type ToggleKey = 'reduceMotion' | 'highContrast' | 'largeText' | 'reduceTransparency' | 'sessionRestore' | 'doNotDisturb';

const NAV_ITEMS: Array<{ id: SettingsSection; label: string; icon: LucideIcon }> = [
  { id: 'appearance', label: 'Appearance', icon: Palette },
  { id: 'desktop', label: 'Desktop & dock', icon: LayoutGrid },
  { id: 'display', label: 'Display', icon: Monitor },
  { id: 'accessibility', label: 'Accessibility', icon: Accessibility },
  { id: 'notifications', label: 'Notifications', icon: BellRing },
  { id: 'storage', label: 'Storage', icon: HardDrive },
  { id: 'backup', label: 'Backup & recovery', icon: Database },
  { id: 'about', label: 'About & system', icon: Info },
];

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

const WALLPAPER_OPTIONS: Array<{ id: Exclude<WallpaperId, 'custom'>; label: string; description: string }> = [
  { id: 'aurora', label: 'Aurora', description: 'Midnight blue with cyan and violet ribbons' },
  { id: 'sunset', label: 'Sunset', description: 'Warm plum, coral and golden light' },
  { id: 'ocean', label: 'Ocean', description: 'Deep teal water with bright aqua glints' },
  { id: 'forest', label: 'Forest', description: 'Pine green with emerald and amber' },
];

const DOCK_OPTIONS: Array<{ id: DockSize; label: string; description: string }> = [
  { id: 'small', label: 'Small', description: 'More room for windows' },
  { id: 'medium', label: 'Medium', description: 'Balanced default size' },
  { id: 'large', label: 'Large', description: 'Easier touch targets' },
];

const SCALE_OPTIONS: Array<{ value: number; label: string; description: string }> = [
  { value: 90, label: 'Compact', description: '90% — more content on screen' },
  { value: 100, label: 'Default', description: '100% — the standard interface size' },
  { value: 110, label: 'Comfortable', description: '110% — larger text and controls' },
  { value: 125, label: 'Large', description: '125% — maximum interface scale' },
];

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

const SHORTCUTS: Array<{ keys: string; action: string }> = [
  { keys: 'Ctrl / ⌘ + K', action: 'Open the Command Center (apps, files, settings, actions)' },
  { keys: 'Esc', action: 'Close menus, dialogs and notifications' },
  { keys: 'Ctrl / ⌘ + Alt + ← / →', action: 'Snap the active window to the left or right half' },
  { keys: 'Ctrl / ⌘ + Alt + ↑', action: 'Maximize the active window' },
  { keys: 'Ctrl / ⌘ + Alt + ↓', action: 'Restore a maximized window, or minimize the active window' },
  { keys: 'Ctrl / ⌘ + Alt + Tab', action: 'Switch between open windows' },
  { keys: 'Ctrl / ⌘ + S', action: 'Save the current document in Text Editor' },
  { keys: 'Ctrl + L', action: 'Clear the Terminal screen' },
  { keys: '↑ / ↓', action: 'Browse Terminal or Calculator history' },
  { keys: 'Tab', action: 'Complete commands and paths in Terminal' },
];

const dateTimeFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});

function formatDateTime(time: number): string {
  try {
    return dateTimeFormatter.format(new Date(time));
  } catch {
    return 'Unknown date';
  }
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function clearAllDataAndReload() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage may be unavailable; reloading still restores in-memory defaults.
  }
  window.location.reload();
}

interface PendingImport {
  fileName: string;
  backup: BackupFile;
  preview: BackupPreview;
}

export function Settings() {
  const settings = useOS((state) => state.settings);
  const fs = useOS((state) => state.fs);
  const scores = useOS((state) => state.snakeScores);
  const notifications = useOS((state) => state.notifications);
  const favorites = useOS((state) => state.favorites);
  const tasks = useOS((state) => state.tasks);
  const persistenceError = useOS((state) => state.persistenceError);
  const updateSettings = useOS((state) => state.updateSettings);
  const resetSettings = useOS((state) => state.resetSettings);

  const launchData = useOS(
    (state) => state.windows.find((window) => window.appId === 'settings')?.launchData ?? null,
  );
  const launchRequestId = launchData?.kind === 'settings' ? launchData.requestId : null;
  const launchSection = launchData?.kind === 'settings' ? launchData.section : null;
  const lastLaunchRequest = useRef<number | null>(launchRequestId);

  const [section, setSection] = useState<SettingsSection>(() =>
    launchSection && NAV_ITEMS.some((item) => item.id === launchSection) ? launchSection : 'appearance',
  );
  const [toast, setToast] = useState<{ message: string; tone: 'success' | 'error' } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmEmptyTrash, setConfirmEmptyTrash] = useState(false);
  const [pendingImport, setPendingImport] = useState<PendingImport | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [estimate, setEstimate] = useState<{ usage?: number; quota?: number } | null>(null);
  const [storageEstimateSupported, setStorageEstimateSupported] = useState(true);
  const toastTimer = useRef<number | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const wallpaperInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (launchRequestId === null || launchRequestId === lastLaunchRequest.current) return;
    lastLaunchRequest.current = launchRequestId;
    if (launchSection && NAV_ITEMS.some((item) => item.id === launchSection)) setSection(launchSection);
  }, [launchRequestId, launchSection]);

  const showToast = useCallback((message: string, tone: 'success' | 'error' = 'success') => {
    setToast({ message, tone });
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  useEffect(
    () => () => {
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    },
    [],
  );

  // Browser-reported storage estimate, requested only while the Storage section is visible.
  useEffect(() => {
    if (section !== 'storage') return;
    let cancelled = false;
    const storage = typeof navigator === 'undefined' ? undefined : navigator.storage;
    if (!storage || typeof storage.estimate !== 'function') {
      setStorageEstimateSupported(false);
      return;
    }
    storage
      .estimate()
      .then((result) => {
        if (!cancelled) setEstimate({ usage: result.usage, quota: result.quota });
      })
      .catch(() => {
        if (!cancelled) setStorageEstimateSupported(false);
      });
    return () => {
      cancelled = true;
    };
  }, [section]);

  const counts = useMemo(() => {
    const nodes = Object.values(fs.nodes);
    const active = nodes.filter((node) => !isNodeTrashed(fs, node.id));
    return {
      files: active.filter((node) => node.type === 'file').length,
      folders: active.filter((node) => node.type === 'folder').length - 1,
      trash: getTrashedNodes(fs).length,
      favorites: favorites.filter((id) => fs.nodes[id] && !isNodeTrashed(fs, id)).length,
    };
  }, [fs, favorites]);

  const snapshotBytes = useMemo(() => {
    const snapshot = buildPersistedState({
      settings,
      fs,
      notifications,
      snakeScores: scores,
      favorites,
      tasks,
      windows: [],
    });
    const text = JSON.stringify(snapshot);
    return typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(text).length : text.length * 2;
  }, [settings, fs, notifications, scores, favorites, tasks]);

  const handleResetSettings = () => {
    resetSettings();
    showToast('Settings restored to defaults');
  };

  const handleExport = () => {
    const state = useOS.getState();
    const backup = createBackup(
      buildPersistedState({
        settings: state.settings,
        fs: state.fs,
        notifications: state.notifications,
        snakeScores: state.snakeScores,
        favorites: state.favorites,
        tasks: state.tasks,
        windows: state.windows,
      }),
    );
    const name = backupFilename();
    const started = downloadTextFile(name, serializeBackup(backup));
    if (started) {
      showToast(`Backup downloaded as ${name}`);
    } else {
      showToast('This browser could not start the download.', 'error');
    }
  };

  const handleImportFile = async (file: File | null) => {
    if (!file) return;
    setImportError(null);
    if (file.size > MAX_BACKUP_BYTES) {
      setImportError(
        `This file is ${formatBytes(file.size)}. Backups larger than ${formatBytes(MAX_BACKUP_BYTES)} are not accepted.`,
      );
      return;
    }
    try {
      const text = await file.text();
      const result = parseBackup(text);
      if (!result.ok) {
        setImportError(result.error);
        return;
      }
      setPendingImport({ fileName: file.name, backup: result.backup, preview: result.preview });
    } catch {
      setImportError('FoundyOS could not read this file.');
    }
  };

  const confirmImport = () => {
    if (!pendingImport) return;
    useOS.getState().importPersistedState(pendingImport.backup.data);
    const name = pendingImport.fileName;
    setPendingImport(null);
    setImportError(null);
    showToast('Backup restored');
    useOS.getState().notify({
      title: 'Backup restored',
      body: `Your FoundyOS data was replaced with the contents of "${name}".`,
      appId: 'settings',
    });
  };

  const activeScale = settings.interfaceScale ?? DEFAULT_INTERFACE_SCALE;
  const activeDockSize = settings.dockSize ?? DEFAULT_DOCK_SIZE;
  const online = typeof navigator === 'undefined' ? true : navigator.onLine;
  const standalone =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;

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
                    const selected = settings.accent === option.id && !settings.customAccent;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        className={`accent-option ${selected ? 'is-selected' : ''}`}
                        onClick={() => updateSettings({ accent: option.id, customAccent: undefined })}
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
                <div className="settings__custom-row">
                  <label className="settings__color-field" htmlFor="settings-custom-accent">
                    <span>Custom accent</span>
                    <input
                      id="settings-custom-accent"
                      type="color"
                      value={settings.customAccent ?? ACCENTS[settings.accent].hex}
                      onChange={(event) => updateSettings({ customAccent: event.target.value })}
                      data-testid="settings-accent-custom"
                    />
                  </label>
                  {settings.customAccent && (
                    <>
                      <code data-testid="settings-accent-custom-value">{settings.customAccent}</code>
                      <button
                        type="button"
                        className="soft-button"
                        onClick={() => updateSettings({ customAccent: undefined })}
                        data-testid="settings-accent-custom-reset"
                      >
                        Use preset
                      </button>
                    </>
                  )}
                </div>
              </section>

              <section className="settings__group" aria-labelledby="settings-wallpaper-title">
                <div className="settings__group-head">
                  <h3 id="settings-wallpaper-title">Animated wallpaper</h3>
                  <span>Each scene moves gently in the background</span>
                </div>
                <div className="settings__wallpapers" role="group" aria-label="Wallpaper">
                  {WALLPAPER_OPTIONS.map((option) => {
                    const selected = settings.wallpaper === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        className={`wallpaper-card ${selected ? 'is-selected' : ''}`}
                        onClick={() => updateSettings({ wallpaper: option.id })}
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
                  {settings.customWallpaper && (
                    <button
                      type="button"
                      className={`wallpaper-card ${settings.wallpaper === 'custom' ? 'is-selected' : ''}`}
                      onClick={() => updateSettings({ wallpaper: 'custom' })}
                      aria-pressed={settings.wallpaper === 'custom'}
                      data-testid="settings-wallpaper-custom"
                    >
                      <span
                        className="wallpaper-card__thumb"
                        style={{ backgroundImage: `url("${settings.customWallpaper}")`, backgroundSize: 'cover', backgroundPosition: 'center' }}
                        aria-hidden="true"
                      >
                        {settings.wallpaper === 'custom' && (
                          <span className="wallpaper-card__check">
                            <Check size={14} strokeWidth={3} />
                          </span>
                        )}
                      </span>
                      <span className="wallpaper-card__text">
                        <strong>Custom wallpaper</strong>
                        <small>Your uploaded image</small>
                      </span>
                    </button>
                  )}
                </div>
                <div className="settings__custom-row">
                  <input
                    ref={wallpaperInputRef}
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    aria-label="Choose a wallpaper image"
                    onChange={(event) => {
                      const file = event.target.files?.[0] ?? null;
                      event.target.value = '';
                      if (!file) return;
                      if (!file.type.startsWith('image/')) {
                        showToast('Choose an image file (PNG, JPEG, WebP or GIF).', 'error');
                        return;
                      }
                      if (file.size > 1_100_000) {
                        showToast('Choose a wallpaper image smaller than 1.1 MB.', 'error');
                        return;
                      }
                      const reader = new FileReader();
                      reader.onerror = () => showToast('FoundyOS could not read that image.', 'error');
                      reader.onload = () => {
                        const url = String(reader.result ?? '');
                        if (!url.startsWith('data:image/') || url.length > MAX_CUSTOM_WALLPAPER_LENGTH) {
                          showToast('That image is too large for local storage. Choose a smaller image.', 'error');
                          return;
                        }
                        updateSettings({ wallpaper: 'custom', customWallpaper: url });
                        showToast('Custom wallpaper applied');
                      };
                      reader.readAsDataURL(file);
                    }}
                    data-testid="settings-wallpaper-input"
                  />
                  <button
                    type="button"
                    className="soft-button"
                    onClick={() => wallpaperInputRef.current?.click()}
                    data-testid="settings-wallpaper-upload"
                  >
                    <Upload size={15} aria-hidden="true" />
                    Upload wallpaper
                  </button>
                  {settings.customWallpaper && (
                    <button
                      type="button"
                      className="soft-button"
                      onClick={() => updateSettings({ customWallpaper: undefined, wallpaper: 'aurora' })}
                      data-testid="settings-wallpaper-remove"
                    >
                      Remove custom wallpaper
                    </button>
                  )}
                  <small className="settings__hint">Images stay on this device. Maximum 1.1 MB.</small>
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

          {section === 'desktop' && (
            <>
              <header className="settings__header">
                <h2>Desktop &amp; dock</h2>
                <p>Control the dock and what FoundyOS remembers when you reload the page.</p>
              </header>

              <section className="settings__group" aria-labelledby="settings-dock-title">
                <div className="settings__group-head">
                  <h3 id="settings-dock-title">Dock size</h3>
                  <span>Applies to the dock icon tiles</span>
                </div>
                <div className="settings__option-row" role="group" aria-label="Dock size">
                  {DOCK_OPTIONS.map((option) => {
                    const selected = activeDockSize === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        className={`settings__option ${selected ? 'is-selected' : ''}`}
                        onClick={() => updateSettings({ dockSize: option.id })}
                        aria-pressed={selected}
                        data-testid={`settings-dock-${option.id}`}
                      >
                        <strong>{option.label}</strong>
                        <small>{option.description}</small>
                      </button>
                    );
                  })}
                </div>
              </section>

              <section className="settings__group" aria-labelledby="settings-session-title">
                <div className="settings__group-head">
                  <h3 id="settings-session-title">Session</h3>
                  <span>Off by default — a reload starts with a clean desktop</span>
                </div>
                <div className="settings__toggles">
                  <div className="toggle-row">
                    <span className="toggle-row__icon" aria-hidden="true">
                      <LayoutGrid size={18} />
                    </span>
                    <div className="toggle-row__text">
                      <strong id="toggle-label-sessionRestore">Restore windows after reload</strong>
                      <p>Reopen the same apps with their positions, sizes and snapped layout.</p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={settings.sessionRestore === true}
                      aria-labelledby="toggle-label-sessionRestore"
                      className={`switch ${settings.sessionRestore ? 'is-on' : ''}`}
                      onClick={() => updateSettings({ sessionRestore: !settings.sessionRestore })}
                      data-testid="settings-toggle-sessionRestore"
                    >
                      <span className="switch__knob" />
                    </button>
                  </div>
                </div>
              </section>
            </>
          )}

          {section === 'display' && (
            <>
              <header className="settings__header">
                <h2>Display</h2>
                <p>Scale the whole interface, or combine it with Larger text under Accessibility.</p>
              </header>
              <section className="settings__group" aria-labelledby="settings-scale-title">
                <div className="settings__group-head">
                  <h3 id="settings-scale-title">Interface scale</h3>
                  <span>Currently {activeScale}%</span>
                </div>
                <div className="settings__option-row" role="radiogroup" aria-label="Interface scale">
                  {SCALE_OPTIONS.map((option) => {
                    const selected = activeScale === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        className={`settings__option ${selected ? 'is-selected' : ''}`}
                        onClick={() => updateSettings({ interfaceScale: option.value })}
                        data-testid={`settings-scale-${option.value}`}
                      >
                        <strong>{option.label}</strong>
                        <small>{option.description}</small>
                      </button>
                    );
                  })}
                </div>
              </section>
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
                    const enabled = settings[option.key] === true;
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
                  <strong>Keyboard access is built in</strong>
                  <p>
                    Every menu, dialog and window uses visible focus rings. Use Tab to move between controls, Escape
                    to close menus and dialogs, and Ctrl/Cmd + Alt + Arrow keys to snap windows. The full list is in
                    About &amp; system.
                  </p>
                </div>
              </div>
            </>
          )}

          {section === 'notifications' && (
            <>
              <header className="settings__header">
                <h2>Notifications</h2>
                <p>FoundyOS notifications are shown inside the desktop only. Nothing is sent to your device.</p>
              </header>
              <section className="settings__group" aria-labelledby="settings-notify-title">
                <div className="settings__group-head">
                  <h3 id="settings-notify-title">Delivery</h3>
                  <span>{notifications.length} in history</span>
                </div>
                <div className="settings__toggles">
                  <div className="toggle-row">
                    <span className="toggle-row__icon" aria-hidden="true">
                      <BellRing size={18} />
                    </span>
                    <div className="toggle-row__text">
                      <strong id="toggle-label-doNotDisturb">Do Not Disturb</strong>
                      <p>Pause new notifications. Existing history stays in the notification centre.</p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={settings.doNotDisturb === true}
                      aria-labelledby="toggle-label-doNotDisturb"
                      className={`switch ${settings.doNotDisturb ? 'is-on' : ''}`}
                      onClick={() => updateSettings({ doNotDisturb: !settings.doNotDisturb })}
                      data-testid="settings-toggle-doNotDisturb"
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
                      useOS.getState().clearNotifications();
                      showToast('Notification history cleared');
                    }}
                    disabled={notifications.length === 0}
                    data-testid="settings-clear-notifications"
                  >
                    <Trash2 size={15} aria-hidden="true" />
                    Clear notification history
                  </button>
                </div>
              </section>
            </>
          )}

          {section === 'storage' && (
            <>
              <header className="settings__header">
                <h2>Storage</h2>
                <p>Everything FoundyOS stores lives in this browser profile. Nothing is uploaded or written to disk.</p>
              </header>

              {persistenceError && (
                <div className="settings__inline-error" role="alert" data-testid="settings-storage-error">
                  {persistenceError}
                </div>
              )}

              <div className="about-stats">
                <div className="about-stat">
                  <FileText size={17} aria-hidden="true" />
                  <strong>{counts.files}</strong>
                  <span>files in FoundyFS</span>
                </div>
                <div className="about-stat">
                  <HardDrive size={17} aria-hidden="true" />
                  <strong>{formatBytes(snapshotBytes)}</strong>
                  <span>saved snapshot size (FoundyOS)</span>
                </div>
                <div className="about-stat">
                  <Trash2 size={17} aria-hidden="true" />
                  <strong>{counts.trash}</strong>
                  <span>items in the Trash</span>
                </div>
              </div>

              <section className="settings__group" aria-labelledby="settings-storage-title">
                <div className="settings__group-head">
                  <h3 id="settings-storage-title">Local data</h3>
                  <span>{persistenceError ? 'Saving failed' : 'Saving normally'}</span>
                </div>
                <div className="settings__data">
                  <ul className="settings__kv" data-testid="settings-storage-breakdown">
                    <li><span>Files</span><strong>{counts.files}</strong></li>
                    <li><span>Folders</span><strong>{counts.folders}</strong></li>
                    <li><span>Trash</span><strong>{counts.trash}</strong></li>
                    <li><span>Favorites</span><strong>{counts.favorites}</strong></li>
                    <li><span>Tasks</span><strong>{tasks.length}</strong></li>
                    <li><span>Notifications</span><strong>{notifications.length}</strong></li>
                    <li><span>Snake scores</span><strong>{scores.length}</strong></li>
                  </ul>
                  <p>
                    <strong>Browser-reported estimate:</strong>{' '}
                    {storageEstimateSupported
                      ? estimate
                        ? `${formatBytes(estimate.usage ?? 0)} used of ${formatBytes(estimate.quota ?? 0)} available to this site (all browser data for this site).`
                        : 'Checking…'
                      : 'This browser does not report storage estimates.'}
                  </p>
                </div>
                <div className="settings__data-actions">
                  <button
                    type="button"
                    className="soft-button soft-button--danger"
                    onClick={() => setConfirmEmptyTrash(true)}
                    disabled={counts.trash === 0}
                    data-testid="settings-empty-trash"
                  >
                    <Trash2 size={15} aria-hidden="true" />
                    Empty Trash ({counts.trash})
                  </button>
                </div>
              </section>
            </>
          )}

          {section === 'backup' && (
            <>
              <header className="settings__header">
                <h2>Backup &amp; recovery</h2>
                <p>
                  Export a single JSON file with your files, settings, notifications, tasks and scores. Keep it
                  somewhere safe, or import it on another browser.
                </p>
              </header>

              <section className="settings__group" aria-labelledby="settings-backup-title">
                <div className="settings__group-head">
                  <h3 id="settings-backup-title">Backup file</h3>
                  <span>Versioned JSON · limit {formatBytes(MAX_BACKUP_BYTES)}</span>
                </div>
                <div className="settings__data">
                  <p>
                    A backup includes the FoundyFS filesystem (including the Trash), appearance and accessibility
                    settings, notifications, Snake scores, favorites and Tasks. Importing a backup replaces your
                    current data after you confirm a preview.
                  </p>
                  <div className="settings__data-actions">
                    <button
                      type="button"
                      className="primary-button"
                      onClick={handleExport}
                      data-testid="settings-export-backup"
                    >
                      <Download size={16} aria-hidden="true" />
                      Export backup
                    </button>
                    <input
                      ref={importInputRef}
                      type="file"
                      accept=".json,application/json"
                      className="sr-only"
                      aria-label="Choose a backup file to import"
                      onChange={(event) => {
                        const file = event.target.files?.[0] ?? null;
                        event.target.value = '';
                        void handleImportFile(file);
                      }}
                      data-testid="settings-import-input"
                    />
                    <button
                      type="button"
                      className="soft-button"
                      onClick={() => {
                        setImportError(null);
                        importInputRef.current?.click();
                      }}
                      data-testid="settings-import-backup"
                    >
                      <Upload size={15} aria-hidden="true" />
                      Import backup…
                    </button>
                  </div>
                  {importError && (
                    <div className="settings__inline-error" role="alert" data-testid="settings-import-error">
                      {importError}
                    </div>
                  )}
                </div>
              </section>

              <div className="settings__callout">
                <ShieldCheck size={17} aria-hidden="true" />
                <div>
                  <strong>Your data never leaves this browser on its own</strong>
                  <p>Backups are created and read locally. FoundyOS has no server and no account.</p>
                </div>
              </div>
            </>
          )}

          {section === 'about' && (
            <>
              <header className="settings__header">
                <h2>About &amp; system</h2>
                <p>FoundyOS is a self-contained desktop environment built with React and TypeScript.</p>
              </header>

              <section className="about-hero">
                <span className="about-hero__mark" aria-hidden="true">
                  F
                </span>
                <div>
                  <h3>FoundyOS {FOUNDYOS_VERSION}</h3>
                  <p>Codename “{FOUNDYOS_CODENAME}” · Browser desktop environment</p>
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
                  <span>files ready to edit</span>
                </div>
                <div className="about-stat">
                  <Gamepad2 size={17} aria-hidden="true" />
                  <strong>{scores[0]?.score ?? 0}</strong>
                  <span>best Snake score</span>
                </div>
              </div>

              <section className="settings__group" aria-labelledby="settings-system-title">
                <div className="settings__group-head">
                  <h3 id="settings-system-title">System information</h3>
                  <span>Reported by this browser</span>
                </div>
                <ul className="settings__kv" data-testid="settings-system-info">
                  <li>
                    <span>Version</span>
                    <strong>FoundyOS {FOUNDYOS_VERSION} ({FOUNDYOS_CODENAME})</strong>
                  </li>
                  <li>
                    <span>Browser</span>
                    <strong title={navigator.userAgent}>{navigator.userAgent.slice(0, 80)}</strong>
                  </li>
                  <li>
                    <span>Language</span>
                    <strong>{navigator.language}</strong>
                  </li>
                  <li>
                    <span>Viewport</span>
                    <strong>
                      {window.innerWidth} × {window.innerHeight}
                    </strong>
                  </li>
                  <li>
                    <span>Pixel ratio</span>
                    <strong>{window.devicePixelRatio}</strong>
                  </li>
                  <li>
                    <span>Connection</span>
                    <strong>{online ? 'Online' : 'Offline'}</strong>
                  </li>
                  <li>
                    <span>Display mode</span>
                    <strong>{standalone ? 'Installed app' : 'Browser tab'}</strong>
                  </li>
                  <li>
                    <span>Service workers</span>
                    <strong>{'serviceWorker' in navigator ? 'Supported' : 'Not supported'}</strong>
                  </li>
                </ul>
              </section>

              <section className="settings__group" aria-labelledby="settings-shortcuts-title">
                <div className="settings__group-head">
                  <h3 id="settings-shortcuts-title">
                    <Keyboard size={16} aria-hidden="true" /> Keyboard shortcuts
                  </h3>
                </div>
                <div className="shortcut-list" data-testid="settings-shortcuts">
                  {SHORTCUTS.map((shortcut) => (
                    <div className="shortcut-row" key={shortcut.keys}>
                      <span>{shortcut.action}</span>
                      <kbd>{shortcut.keys}</kbd>
                    </div>
                  ))}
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
                    Files, settings, notifications, tasks and Snake scores are saved in this browser&apos;s local
                    storage. Nothing is uploaded to a server. Export a backup before clearing data if you want to
                    keep it.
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
        <div
          className={`settings__toast ${toast.tone === 'error' ? 'settings__toast--error' : ''}`}
          role="status"
          data-testid="settings-toast"
        >
          {toast.message}
        </div>
      )}

      {confirmReset && (
        <div
          className="dialog-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setConfirmReset(false);
          }}
        >
          <div
            className="dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="settings-reset-title"
            onKeyDown={(event) => {
              if (event.key === 'Escape') setConfirmReset(false);
            }}
          >
            <div className="dialog__icon dialog__icon--danger">
              <Trash2 size={22} aria-hidden="true" />
            </div>
            <h3 id="settings-reset-title">Clear all FoundyOS data?</h3>
            <p>
              This removes every file and folder you created, your Snake scores, notifications, tasks and all
              settings, then restarts the desktop with fresh defaults. This cannot be undone.
            </p>
            <div className="dialog__actions">
              <button type="button" className="soft-button" onClick={() => setConfirmReset(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="primary-button primary-button--danger"
                onClick={clearAllDataAndReload}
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
          <div
            className="dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="settings-trash-title"
            onKeyDown={(event) => {
              if (event.key === 'Escape') setConfirmEmptyTrash(false);
            }}
          >
            <div className="dialog__icon dialog__icon--danger">
              <Trash2 size={22} aria-hidden="true" />
            </div>
            <h3 id="settings-trash-title">Empty the Trash?</h3>
            <p>
              {counts.trash} trashed item{counts.trash === 1 ? '' : 's'} and everything inside them will be
              permanently removed. This cannot be undone.
            </p>
            <div className="dialog__actions">
              <button type="button" className="soft-button" onClick={() => setConfirmEmptyTrash(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="primary-button primary-button--danger"
                onClick={() => {
                  const removed = useOS.getState().fsEmptyTrash();
                  setConfirmEmptyTrash(false);
                  showToast(`Trash emptied — ${removed} item${removed === 1 ? '' : 's'} removed`);
                }}
                data-testid="settings-empty-trash-confirm"
              >
                Empty Trash
              </button>
            </div>
          </div>
        </div>
      )}

      {pendingImport && (
        <div
          className="dialog-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setPendingImport(null);
          }}
        >
          <div
            className="dialog dialog--wide"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="settings-import-title"
            onKeyDown={(event) => {
              if (event.key === 'Escape') setPendingImport(null);
            }}
          >
            <div className="dialog__icon">
              <Database size={22} aria-hidden="true" />
            </div>
            <h3 id="settings-import-title">Import this backup?</h3>
            <p>
              Importing replaces your current files, settings, notifications, tasks and scores with the backup
              contents. This cannot be undone.
            </p>
            <div className="settings__preview" data-testid="settings-import-preview">
              <div>
                <span>File</span>
                <strong>{pendingImport.fileName}</strong>
              </div>
              <div>
                <span>Exported</span>
                <strong>{formatDateTime(pendingImport.preview.exportedAt)}</strong>
              </div>
              <div>
                <span>From FoundyOS</span>
                <strong>{pendingImport.preview.appVersion}</strong>
              </div>
              <div>
                <span>Files</span>
                <strong>{pendingImport.preview.files}</strong>
              </div>
              <div>
                <span>Folders</span>
                <strong>{pendingImport.preview.folders}</strong>
              </div>
              <div>
                <span>Trash</span>
                <strong>{pendingImport.preview.trash}</strong>
              </div>
              <div>
                <span>Tasks</span>
                <strong>{pendingImport.preview.tasks}</strong>
              </div>
              <div>
                <span>Favorites</span>
                <strong>{pendingImport.preview.favorites}</strong>
              </div>
              <div>
                <span>Notifications</span>
                <strong>{pendingImport.preview.notifications}</strong>
              </div>
              <div>
                <span>Snake scores</span>
                <strong>{pendingImport.preview.snakeScores}</strong>
              </div>
            </div>
            <div className="dialog__actions">
              <button
                type="button"
                className="soft-button"
                onClick={() => setPendingImport(null)}
                data-testid="settings-import-cancel"
              >
                Cancel
              </button>
              <button
                type="button"
                className="primary-button primary-button--danger"
                onClick={confirmImport}
                data-testid="settings-import-confirm"
              >
                Replace my data
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
