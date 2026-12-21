import {
  Accessibility,
  BellRing,
  CornerDownLeft,
  Database,
  FileText,
  Folder,
  HardDrive,
  Keyboard,
  LayoutGrid,
  Minimize2,
  MoonStar,
  Palette,
  Search,
  ShieldCheck,
  SunMoon,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { APP_ORDER, APPS } from '../config/apps';
import { getWorkArea } from '../config/layout';
import { FOUNDYOS_VERSION } from '../lib/version';
import { getNodePath, searchNodes } from '../lib/vfs';
import { useOS } from '../store/useOS';
import type { AppId, FSNode, SettingsSection, WallpaperId } from '../types';
import { AppIcon } from './AppIcon';
import { BrandMark } from './BrandMark';

const APP_KEYWORDS: Record<AppId, string> = {
  files: 'explorer folder file manager browse documents storage trash',
  terminal: 'shell console command line foundysh cli',
  editor: 'text notes write markdown document notepad',
  calculator: 'math arithmetic numbers calculate sum',
  monitor: 'memory storage performance activity task manager metrics diagnostics',
  settings: 'preferences theme wallpaper accent accessibility display appearance backup',
  snake: 'game arcade play high score fun classic',
  tasks: 'todo to-do list plan due date priority category tasks',
};

const WALLPAPER_CYCLE: WallpaperId[] = ['aurora', 'sunset', 'ocean', 'forest'];

const SETTINGS_COMMANDS: Array<{ section: SettingsSection; label: string; keywords: string; icon: LucideIcon }> = [
  { section: 'appearance', label: 'Appearance', keywords: 'theme dark light accent colour wallpaper', icon: Palette },
  { section: 'desktop', label: 'Desktop & dock', keywords: 'dock size session restore layout windows', icon: LayoutGrid },
  { section: 'display', label: 'Display', keywords: 'scale zoom interface size text', icon: SunMoon },
  { section: 'accessibility', label: 'Accessibility', keywords: 'reduce motion contrast transparency large text', icon: Accessibility },
  { section: 'notifications', label: 'Notifications', keywords: 'do not disturb dnd history alerts', icon: BellRing },
  { section: 'storage', label: 'Storage', keywords: 'usage trash bytes local data', icon: HardDrive },
  { section: 'backup', label: 'Backup & recovery', keywords: 'export import restore backup json', icon: Database },
  { section: 'about', label: 'About & system', keywords: 'version shortcuts keyboard privacy clear data', icon: ShieldCheck },
];

const ACTIONS: Array<{ id: string; label: string; description: string; keywords: string; icon: LucideIcon; run: () => void }> = [
  {
    id: 'toggle-theme',
    label: 'Toggle light and dark theme',
    description: 'Switch appearance instantly',
    keywords: 'theme dark light mode appearance',
    icon: MoonStar,
    run: () => {
      const state = useOS.getState();
      const resolved = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
      state.updateSettings({ theme: resolved === 'dark' ? 'light' : 'dark' });
    },
  },
  {
    id: 'cycle-wallpaper',
    label: 'Next wallpaper',
    description: 'Cycle the built-in animated wallpapers',
    keywords: 'wallpaper background cycle change appearance',
    icon: Palette,
    run: () => {
      const state = useOS.getState();
      const current = WALLPAPER_CYCLE.indexOf(state.settings.wallpaper);
      const next = WALLPAPER_CYCLE[(current + 1) % WALLPAPER_CYCLE.length];
      state.updateSettings({ wallpaper: next });
    },
  },
  {
    id: 'toggle-dnd',
    label: 'Toggle Do Not Disturb',
    description: 'Pause or resume new notifications',
    keywords: 'do not disturb dnd quiet notifications mute',
    icon: BellRing,
    run: () => {
      const state = useOS.getState();
      state.updateSettings({ doNotDisturb: !state.settings.doNotDisturb });
    },
  },
  {
    id: 'minimize-all',
    label: 'Minimize all windows',
    description: 'Reveal the desktop',
    keywords: 'minimize hide windows desktop',
    icon: Minimize2,
    run: () => useOS.getState().minimizeAll(),
  },
  {
    id: 'keyboard-shortcuts',
    label: 'Keyboard shortcuts',
    description: 'Open the shortcut reference in Settings',
    keywords: 'keyboard shortcuts keys help',
    icon: Keyboard,
    run: () => useOS.getState().openSettings('about'),
  },
];

type StartItem =
  | { kind: 'app'; key: string; appId: AppId }
  | { kind: 'file'; key: string; node: FSNode }
  | { kind: 'settings'; key: string; item: (typeof SETTINGS_COMMANDS)[number] }
  | { kind: 'action'; key: string; item: (typeof ACTIONS)[number] };

interface StartMenuProps {
  onClose: () => void;
}

export function StartMenu({ onClose }: StartMenuProps) {
  const fs = useOS((state) => state.fs);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => window.clearTimeout(timer);
  }, []);

  const needle = query.trim().toLowerCase();

  const appResults = useMemo(() => {
    if (!needle) return [];
    return APP_ORDER.filter((appId) => {
      const app = APPS[appId];
      return `${app.name} ${app.description} ${APP_KEYWORDS[appId]}`.toLowerCase().includes(needle);
    });
  }, [needle]);

  const fileResults = useMemo(
    () => (needle ? searchNodes(fs, needle, 5) : []),
    [fs, needle],
  );

  const settingResults = useMemo(
    () => (needle ? SETTINGS_COMMANDS.filter((item) => `${item.label} ${item.keywords}`.toLowerCase().includes(needle)) : []),
    [needle],
  );

  const actionResults = useMemo(
    () => (needle ? ACTIONS.filter((item) => `${item.label} ${item.description} ${item.keywords}`.toLowerCase().includes(needle)) : []),
    [needle],
  );

  const recentFiles = useMemo(
    () =>
      Object.values(fs.nodes)
        .filter((node) => node.type === 'file' && node.trashedAt === undefined)
        .filter((node) => !node.parentId || fs.nodes[node.parentId]?.trashedAt === undefined)
        .sort((a, b) => b.updatedAt - a.updatedAt || a.name.localeCompare(b.name))
        .slice(0, 3),
    [fs],
  );

  const flatItems = useMemo<StartItem[]>(() => {
    if (needle) {
      return [
        ...appResults.map((appId) => ({ kind: 'app' as const, key: `app-${appId}`, appId })),
        ...fileResults.map((node) => ({ kind: 'file' as const, key: `file-${node.id}`, node })),
        ...settingResults.map((item) => ({ kind: 'settings' as const, key: `settings-${item.section}`, item })),
        ...actionResults.map((item) => ({ kind: 'action' as const, key: `action-${item.id}`, item })),
      ];
    }
    return [
      ...APP_ORDER.map((appId) => ({ kind: 'app' as const, key: `app-${appId}`, appId })),
      ...recentFiles.map((node) => ({ kind: 'file' as const, key: `file-${node.id}`, node })),
    ];
  }, [needle, appResults, fileResults, settingResults, actionResults, recentFiles]);

  useEffect(() => {
    setActiveIndex(0);
  }, [needle]);

  const openApp = (appId: AppId) => {
    useOS.getState().openApp(appId, { area: getWorkArea() });
    onClose();
  };

  const openFileNode = (node: FSNode) => {
    if (node.type === 'folder') useOS.getState().openFolderInFiles(node.id);
    else useOS.getState().openFileInEditor(node.id);
    onClose();
  };

  const openSettingsSection = (section: SettingsSection) => {
    useOS.getState().openSettings(section);
    onClose();
  };

  const openItem = (item: StartItem | undefined) => {
    if (!item) return;
    if (item.kind === 'app') openApp(item.appId);
    else if (item.kind === 'file') openFileNode(item.node);
    else if (item.kind === 'settings') openSettingsSection(item.item.section);
    else {
      item.item.run();
      onClose();
    }
  };

  const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (flatItems.length > 0) setActiveIndex((index) => (index + 1) % flatItems.length);
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (flatItems.length > 0) {
        setActiveIndex((index) => (index - 1 + flatItems.length) % flatItems.length);
      }
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      openItem(flatItems[activeIndex] ?? flatItems[0]);
    }
  };

  const hasResults = flatItems.length > 0;
  const indexOfKey = (key: string) => flatItems.findIndex((item) => item.key === key);

  return (
    <div className="start-menu" role="dialog" aria-label="Start menu and command center" data-testid="start-menu">
      <div className="start__top">
        <div className="start__greeting">
          <BrandMark size={34} />
          <div>
            <strong>Command center</strong>
            <span>Apps, files, settings and actions in one search</span>
          </div>
        </div>
        <label className="start__search">
          <Search size={18} aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder="Search apps, files, settings and actions…"
            aria-label="Search apps, files, settings and actions"
            autoComplete="off"
            spellCheck={false}
            data-testid="start-search"
          />
          {query && (
            <button
              type="button"
              className="start__search-clear"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              aria-label="Clear search"
            >
              <X size={14} />
            </button>
          )}
          <kbd className="start__search-kbd">Esc</kbd>
        </label>
      </div>

      <div className="start__body">
        {needle ? (
          hasResults ? (
            <>
              {appResults.length > 0 && (
                <section className="start__section" aria-label="App results">
                  <div className="start__section-head">
                    <span>Apps</span>
                    <small>{appResults.length} found</small>
                  </div>
                  <div className="start__result-list">
                    {appResults.map((appId) => {
                      const app = APPS[appId];
                      const active = activeIndex === indexOfKey(`app-${appId}`);
                      return (
                        <button
                          key={appId}
                          type="button"
                          className={`start-result ${active ? 'is-active' : ''}`}
                          onClick={() => openApp(appId)}
                          onMouseEnter={() => setActiveIndex(indexOfKey(`app-${appId}`))}
                          data-testid={`start-app-${appId}`}
                        >
                          <AppIcon appId={appId} size={38} />
                          <span className="start-result__text">
                            <strong>{app.name}</strong>
                            <small>{app.description}</small>
                          </span>
                          {active && <CornerDownLeft size={15} className="start-result__enter" aria-hidden="true" />}
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}
              {fileResults.length > 0 && (
                <section className="start__section" aria-label="File results">
                  <div className="start__section-head">
                    <span>Files</span>
                    <small>{fileResults.length} found</small>
                  </div>
                  <div className="start__result-list">
                    {fileResults.map((node) => {
                      const active = activeIndex === indexOfKey(`file-${node.id}`);
                      return (
                        <button
                          key={node.id}
                          type="button"
                          className={`start-result start-result--file ${active ? 'is-active' : ''}`}
                          onClick={() => openFileNode(node)}
                          onMouseEnter={() => setActiveIndex(indexOfKey(`file-${node.id}`))}
                          data-testid={`start-file-${node.id}`}
                        >
                          <span className={`start__file-tile start__file-tile--${node.type}`} aria-hidden="true">
                            {node.type === 'folder' ? <Folder size={18} /> : <FileText size={18} />}
                          </span>
                          <span className="start-result__text">
                            <strong>{node.name}</strong>
                            <small>{getNodePath(fs, node.id)}</small>
                          </span>
                          {active && <CornerDownLeft size={15} className="start-result__enter" aria-hidden="true" />}
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}
              {settingResults.length > 0 && (
                <section className="start__section" aria-label="Settings results">
                  <div className="start__section-head">
                    <span>Settings</span>
                    <small>{settingResults.length} found</small>
                  </div>
                  <div className="start__result-list">
                    {settingResults.map((item) => {
                      const Icon = item.icon;
                      const key = `settings-${item.section}`;
                      const active = activeIndex === indexOfKey(key);
                      return (
                        <button
                          key={item.section}
                          type="button"
                          className={`start-result start-result--compact ${active ? 'is-active' : ''}`}
                          onClick={() => openSettingsSection(item.section)}
                          onMouseEnter={() => setActiveIndex(indexOfKey(key))}
                          data-testid={`start-settings-${item.section}`}
                        >
                          <span className="start__file-tile start__file-tile--settings" aria-hidden="true">
                            <Icon size={17} />
                          </span>
                          <span className="start-result__text">
                            <strong>{item.label}</strong>
                            <small>Open in Settings</small>
                          </span>
                          {active && <CornerDownLeft size={15} className="start-result__enter" aria-hidden="true" />}
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}
              {actionResults.length > 0 && (
                <section className="start__section" aria-label="Action results">
                  <div className="start__section-head">
                    <span>Actions</span>
                    <small>{actionResults.length} found</small>
                  </div>
                  <div className="start__result-list">
                    {actionResults.map((item) => {
                      const Icon = item.icon;
                      const key = `action-${item.id}`;
                      const active = activeIndex === indexOfKey(key);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          className={`start-result start-result--compact ${active ? 'is-active' : ''}`}
                          onClick={() => openItem({ kind: 'action', key, item })}
                          onMouseEnter={() => setActiveIndex(indexOfKey(key))}
                          data-testid={`start-action-${item.id}`}
                        >
                          <span className="start__file-tile start__file-tile--action" aria-hidden="true">
                            <Icon size={17} />
                          </span>
                          <span className="start-result__text">
                            <strong>{item.label}</strong>
                            <small>{item.description}</small>
                          </span>
                          {active && <CornerDownLeft size={15} className="start-result__enter" aria-hidden="true" />}
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}
            </>
          ) : (
            <div className="start__empty" data-testid="start-empty">
              <span className="start__empty-icon" aria-hidden="true">
                <Search size={26} />
              </span>
              <h3>No matches for “{query.trim()}”</h3>
              <p>Search for an app like Files, Terminal or Snake, a file or folder, a settings page or an action.</p>
              <button type="button" className="soft-button" onClick={() => setQuery('')}>
                Show pinned apps
              </button>
            </div>
          )
        ) : (
          <>
            <section className="start__section" aria-label="Pinned apps">
              <div className="start__section-head">
                <span>Pinned</span>
                <small>{APP_ORDER.length} apps</small>
              </div>
              <div className="start__pinned">
                {APP_ORDER.map((appId) => {
                  const app = APPS[appId];
                  const active = activeIndex === indexOfKey(`app-${appId}`);
                  return (
                    <button
                      key={appId}
                      type="button"
                      className={`start-card ${active ? 'is-active' : ''}`}
                      onClick={() => openApp(appId)}
                      onMouseEnter={() => setActiveIndex(indexOfKey(`app-${appId}`))}
                      data-testid={`start-app-${appId}`}
                    >
                      <AppIcon appId={appId} size={42} />
                      <span className="start-card__name">{app.name}</span>
                      <span className="start-card__desc">{app.description}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            {recentFiles.length > 0 && (
              <section className="start__section" aria-label="Recent files">
                <div className="start__section-head">
                  <span>Recent files</span>
                  <small>Updated in FoundyOS</small>
                </div>
                <div className="start__recent">
                  {recentFiles.map((node) => {
                    const key = `file-${node.id}`;
                    const active = activeIndex === indexOfKey(key);
                    return (
                      <button
                        key={node.id}
                        type="button"
                        className={`start-recent ${active ? 'is-active' : ''}`}
                        onClick={() => openFileNode(node)}
                        onMouseEnter={() => setActiveIndex(indexOfKey(key))}
                        data-testid={`start-file-${node.id}`}
                      >
                        <span className="start__file-tile start__file-tile--file" aria-hidden="true">
                          <FileText size={17} />
                        </span>
                        <span className="start-recent__text">
                          <strong>{node.name}</strong>
                          <small>{getNodePath(fs, node.id)}</small>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}
          </>
        )}
      </div>

      <footer className="start__footer">
        <span className="start__footer-user">
          <BrandMark size={22} />
          <span>FoundyOS {FOUNDYOS_VERSION}</span>
          <span className="start__footer-dot" aria-hidden="true">
            ·
          </span>
          <span className="start__footer-muted">Local workspace</span>
        </span>
        <span className="start__footer-hint">
          <kbd>Ctrl</kbd>
          <kbd>K</kbd>
          <span>to toggle</span>
        </span>
      </footer>
    </div>
  );
}
