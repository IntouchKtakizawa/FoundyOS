import {
  Accessibility,
  Check,
  Database,
  Eye,
  FileText,
  Gamepad2,
  HardDrive,
  Info,
  Keyboard,
  Layers,
  Monitor,
  Moon,
  Palette,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  Type,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { STORAGE_KEY } from '../lib/storage';
import { useOS } from '../store/useOS';
import type { AccentId, ThemeMode, WallpaperId } from '../types';

type SettingsSection = 'appearance' | 'accessibility' | 'about';
type ToggleKey = 'reduceMotion' | 'highContrast' | 'largeText' | 'reduceTransparency';

const NAV_ITEMS: Array<{ id: SettingsSection; label: string; icon: LucideIcon }> = [
  { id: 'appearance', label: 'Appearance', icon: Palette },
  { id: 'accessibility', label: 'Accessibility', icon: Accessibility },
  { id: 'about', label: 'About & data', icon: Info },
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

const WALLPAPER_OPTIONS: Array<{ id: WallpaperId; label: string; description: string }> = [
  { id: 'aurora', label: 'Aurora', description: 'Midnight blue with cyan and violet ribbons' },
  { id: 'sunset', label: 'Sunset', description: 'Warm plum, coral and golden light' },
  { id: 'ocean', label: 'Ocean', description: 'Deep teal water with bright aqua glints' },
  { id: 'forest', label: 'Forest', description: 'Pine green with emerald and amber' },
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
  { keys: 'Ctrl / ⌘ + K', action: 'Open the Start menu and search' },
  { keys: 'Esc', action: 'Close menus, dialogs and notifications' },
  { keys: 'Ctrl / ⌘ + S', action: 'Save the current document in Text Editor' },
  { keys: 'Ctrl + L', action: 'Clear the Terminal screen' },
  { keys: '↑ / ↓', action: 'Browse Terminal or Calculator history' },
];

function clearAllDataAndReload() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage may be unavailable; reloading still restores in-memory defaults.
  }
  window.location.reload();
}

export function Settings() {
  const settings = useOS((state) => state.settings);
  const fs = useOS((state) => state.fs);
  const scores = useOS((state) => state.snakeScores);
  const updateSettings = useOS((state) => state.updateSettings);
  const resetSettings = useOS((state) => state.resetSettings);

  const [section, setSection] = useState<SettingsSection>('appearance');
  const [toast, setToast] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const toastTimer = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2400);
  }, []);

  useEffect(
    () => () => {
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    },
    [],
  );

  const counts = {
    files: Object.values(fs.nodes).filter((node) => node.type === 'file').length,
    folders: Object.values(fs.nodes).filter((node) => node.type === 'folder').length - 1,
  };

  const handleResetSettings = () => {
    resetSettings();
    showToast('Settings restored to defaults');
  };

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

          {section === 'about' && (
            <>
              <header className="settings__header">
                <h2>About &amp; data</h2>
                <p>FoundyOS is a self-contained desktop simulator built with React and TypeScript.</p>
              </header>

              <section className="about-hero">
                <span className="about-hero__mark" aria-hidden="true">
                  F
                </span>
                <div>
                  <h3>FoundyOS 1.0</h3>
                  <p>Codename “Glasswave” · Browser desktop environment</p>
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

              <section className="settings__group" aria-labelledby="settings-shortcuts-title">
                <div className="settings__group-head">
                  <h3 id="settings-shortcuts-title">
                    <Keyboard size={16} aria-hidden="true" /> Keyboard shortcuts
                  </h3>
                </div>
                <div className="shortcut-list">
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
                    Files, settings, notifications and Snake scores are saved in this browser&apos;s local
                    storage. Nothing is uploaded to a server.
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
              This removes every file and folder you created, your Snake scores, notifications and all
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
    </div>
  );
}
