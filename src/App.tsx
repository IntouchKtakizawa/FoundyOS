import {
  FolderOpen,
  Fullscreen,
  Lock,
  Minimize2,
  Moon,
  Palette,
  Settings as SettingsIcon,
  SquareTerminal,
  Sun,
  Wallpaper,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent } from 'react';
import { AppIcon } from './components/AppIcon';
import { DesktopIcons } from './components/DesktopIcons';
import { Dock } from './components/Dock';
import { NotificationCenter } from './components/NotificationCenter';
import { StartMenu } from './components/StartMenu';
import { TopBar } from './components/TopBar';
import { UpdateBanner } from './components/UpdateBanner';
import { WindowLayer } from './components/WindowLayer';
import { ACCENTS } from './lib/color';
import { getWorkArea } from './config/layout';
import { APPS, isAppId } from './config/apps';
import { useBlobUrl } from './hooks/useBlobUrl';
import { useResolvedTheme } from './hooks/useResolvedTheme';
import { useOS } from './store/useOS';
import type { AppId, Size, WallpaperId } from './types';

interface DesktopMenuState {
  x: number;
  y: number;
}

const WALLPAPER_ORDER: WallpaperId[] = ['aurora', 'sunset', 'ocean', 'forest'];
const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max));

function nextWallpaper(current: WallpaperId): WallpaperId {
  return WALLPAPER_ORDER[(WALLPAPER_ORDER.indexOf(current) + 1) % WALLPAPER_ORDER.length];
}

export default function App() {
  const settings = useOS((state) => state.settings);
  const notifications = useOS((state) => state.notifications);
  const windows = useOS((state) => state.windows);
  const activeWindowId = useOS((state) => state.activeWindowId);
  const activeWorkspace = useOS((state) => state.activeWorkspace);
  const preferences = useOS((state) => state.preferences);
  const updateSettings = useOS((state) => state.updateSettings);
  const updatePreferences = useOS((state) => state.updatePreferences);
  const resolvedTheme = useResolvedTheme(settings.theme);
  const customWallpaperUrl = useBlobUrl('custom-wallpaper', preferences.customWallpaper);

  const [area, setArea] = useState<Size>(() => getWorkArea());
  const [startOpen, setStartOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [desktopMenu, setDesktopMenu] = useState<DesktopMenuState | null>(null);
  const [booting, setBooting] = useState(true);
  const [locked, setLocked] = useState(() => preferences.lockOnStart);
  const [fullscreen, setFullscreen] = useState(false);
  const [switcher, setSwitcher] = useState<{ selected: AppId; items: AppId[] } | null>(null);
  const startTriggerRef = useRef<HTMLElement | null>(null);
  const switcherRef = useRef<{ selected: AppId; items: AppId[] } | null>(null);
  switcherRef.current = switcher;

  // Boot splash: purely visual, never intercepts input and announces completion for assistive tech.
  useEffect(() => {
    const timer = window.setTimeout(() => setBooting(false), 1100);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!booting) useOS.getState().syncWorkArea(getWorkArea());
  }, [booting]);

  // PWA manifest shortcuts open FoundyOS with ?app=<id>. Open that app once at startup, then drop
  // the parameter so a later reload does not force it open again.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const requested = params.get('app');
    if (!requested || !isAppId(requested)) return;
    const state = useOS.getState();
    if (!state.preferences.removedApps.includes(requested)) {
      state.openApp(requested, { area: getWorkArea() });
    }
    params.delete('app');
    const query = params.toString();
    window.history.replaceState(null, '', `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`);
  }, []);

  useEffect(() => {
    if (startOpen) {
      startTriggerRef.current = document.activeElement as HTMLElement | null;
    } else if (startTriggerRef.current) {
      startTriggerRef.current.focus?.({ preventScroll: true });
      startTriggerRef.current = null;
    }
  }, [startOpen]);

  useEffect(() => {
    const onChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  // Apply persistent appearance settings to the document root.
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = resolvedTheme;
    root.dataset.wallpaper = settings.wallpaper;
    root.dataset.accent = settings.accent;
    root.dataset.reduceMotion = String(settings.reduceMotion);
    root.dataset.highContrast = String(settings.highContrast);
    root.dataset.largeText = String(settings.largeText);
    root.dataset.reduceTransparency = String(settings.reduceTransparency);
    root.dataset.iconSize = preferences.iconSize;
    root.dataset.customWallpaper = String(Boolean(customWallpaperUrl));
    const accent = ACCENTS[settings.accent];
    root.style.setProperty('--accent', accent.hex);
    root.style.setProperty('--accent-rgb', accent.rgb);
    root.style.setProperty('--accent-hover', accent.hover);
    root.style.setProperty('--accent-soft', accent.soft);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', resolvedTheme === 'dark' ? '#080b1c' : '#dbeafe');
  }, [resolvedTheme, settings, preferences.iconSize, customWallpaperUrl]);

  // Keep the window work area in sync with the viewport (including mobile browser chrome).
  useEffect(() => {
    const onResize = () => {
      const next = getWorkArea();
      setArea(next);
      useOS.getState().syncWorkArea(next);
    };
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const closeMenus = useCallback(() => {
    setStartOpen(false);
    setNotificationsOpen(false);
    setDesktopMenu(null);
  }, []);

  const toggleStart = useCallback(() => {
    setStartOpen((open) => !open);
    setNotificationsOpen(false);
    setDesktopMenu(null);
  }, []);

  const toggleNotifications = useCallback(() => {
    setNotificationsOpen((open) => !open);
    setStartOpen(false);
    setDesktopMenu(null);
  }, []);

  const toggleTheme = useCallback(() => {
    const current = useOS.getState().settings.theme;
    const nextResolved =
      current === 'system'
        ? document.documentElement.dataset.theme === 'light'
          ? 'dark'
          : 'light'
        : current === 'dark'
          ? 'light'
          : 'dark';
    updateSettings({ theme: nextResolved });
  }, [updateSettings]);

  const launchApp = useCallback((appId: AppId) => {
    useOS.getState().openApp(appId, { area: getWorkArea() });
    setStartOpen(false);
    setNotificationsOpen(false);
    setDesktopMenu(null);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Fullscreen can be denied (iframe policy, automation). The shell keeps working without it.
    }
    setDesktopMenu(null);
  }, []);

  const lockDesktop = useCallback(() => {
    closeMenus();
    setLocked(true);
    setBooting(false);
  }, [closeMenus]);

  // Global shell shortcuts: search, workspaces, Alt+Tab switcher, lock, fullscreen, Escape.
  useEffect(() => {
    const commitSwitcher = () => {
      const current = switcherRef.current;
      if (!current) return;
      useOS.getState().focusWindow(current.selected);
      setSwitcher(null);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        // Search stays closed behind the lock screen (it would otherwise pop open after unlocking).
        if (locked) return;
        setStartOpen((open) => !open);
        setNotificationsOpen(false);
        setDesktopMenu(null);
        return;
      }
      if ((event.metaKey || event.ctrlKey) && event.altKey && /^[1-4]$/.test(event.key)) {
        event.preventDefault();
        useOS.getState().setActiveWorkspace(`workspace-${event.key}` as 'workspace-1');
        closeMenus();
        return;
      }
      // Window snapping: Ctrl/Cmd + Alt + arrows act on the active window in the current workspace.
      if ((event.metaKey || event.ctrlKey) && event.altKey && /^Arrow(Left|Right|Up|Down)$/.test(event.key)) {
        const state = useOS.getState();
        const active = state.windows.find(
          (win) => win.id === state.activeWindowId && !win.minimized && (win.workspaceId ?? 'workspace-1') === state.activeWorkspace,
        );
        if (active) {
          event.preventDefault();
          const zone = event.key === 'ArrowLeft' ? 'left' : event.key === 'ArrowRight' ? 'right' : event.key === 'ArrowUp' ? 'top' : 'bottom';
          state.snapWindow(active.id, zone, getWorkArea());
        }
        return;
      }
      if ((event.metaKey || event.ctrlKey) && event.altKey && event.key.toLowerCase() === 'f') {
        event.preventDefault();
        void toggleFullscreen();
        return;
      }
      if ((event.metaKey || event.ctrlKey) && event.shiftKey && !event.altKey && event.key.toLowerCase() === 'l') {
        event.preventDefault();
        lockDesktop();
        return;
      }
      if (event.altKey && event.key === 'Tab') {
        event.preventDefault();
        if (locked) return;
        const visible = useOS
          .getState()
          .windows.filter((win) => !win.minimized && (win.workspaceId ?? 'workspace-1') === useOS.getState().activeWorkspace)
          .sort((a, b) => b.z - a.z)
          .map((win) => win.appId);
        if (visible.length < 2) return;
        const current = switcherRef.current;
        const items = current && current.items.join() === visible.join() ? current.items : visible;
        const position = current ? items.indexOf(current.selected) : -1;
        const step = event.shiftKey ? -1 : 1;
        const next = items[(position + step + items.length) % items.length];
        setSwitcher({ selected: next, items });
        return;
      }
      if (event.key === 'F11') {
        event.preventDefault();
        void toggleFullscreen();
        return;
      }
      if ((event.metaKey || event.ctrlKey) && event.altKey && event.key.toLowerCase() === 'l') {
        event.preventDefault();
        lockDesktop();
        return;
      }
      if (event.key === 'Escape') {
        setStartOpen(false);
        setNotificationsOpen(false);
        setDesktopMenu(null);
        setSwitcher(null);
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === 'Alt' && switcherRef.current) commitSwitcher();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [closeMenus, lockDesktop, locked, toggleFullscreen]);

  const openDesktopMenu = (event: ReactMouseEvent<HTMLElement>) => {
    const target = event.target as HTMLElement;
    if (target.closest('.desktop-icon, .window-layer')) return;
    event.preventDefault();
    setStartOpen(false);
    setNotificationsOpen(false);
    const width = 244;
    const height = 384;
    setDesktopMenu({
      x: clamp(event.clientX, 8, Math.max(8, window.innerWidth - width - 8)),
      y: clamp(event.clientY - 140, 8, Math.max(8, window.innerHeight - height - 8)),
    });
  };

  const unreadCount = notifications.filter((note) => !note.read).length;
  const backdropVisible = !locked && (startOpen || notificationsOpen || desktopMenu !== null);
  const switchItems = useMemo(() => (switcher ? switcher.items.map((id) => APPS[id]) : []), [switcher]);
  const workspaceWindows = windows.filter((win) => (win.workspaceId ?? 'workspace-1') === activeWorkspace && !win.minimized);

  return (
    <div className={`os ${locked ? 'is-locked' : ''}`} data-testid="os-root" data-fullscreen={fullscreen ? 'true' : 'false'}>
      {customWallpaperUrl && (
        <div className="wallpaper wallpaper--custom" aria-hidden="true" data-testid="custom-wallpaper">
          <img src={customWallpaperUrl} alt="" style={{ objectFit: preferences.wallpaperFit }} />
        </div>
      )}
      <div className="wallpaper" aria-hidden="true" style={customWallpaperUrl ? { opacity: 0 } : undefined}>
        <div className="wallpaper__orb wallpaper__orb--1" />
        <div className="wallpaper__orb wallpaper__orb--2" />
        <div className="wallpaper__orb wallpaper__orb--3" />
        <div className="wallpaper__orb wallpaper__orb--4" />
        <div className="wallpaper__beam wallpaper__beam--1" />
        <div className="wallpaper__beam wallpaper__beam--2" />
        <div className="wallpaper__grid" />
        <div className="wallpaper__vignette" />
      </div>

      <main
        className="desktop"
        aria-label="FoundyOS desktop"
        onContextMenu={openDesktopMenu}
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            setStartOpen(false);
            setNotificationsOpen(false);
            setDesktopMenu(null);
          }
        }}
      >
        <DesktopIcons onLaunch={launchApp} />
        <div className="desktop__brand" aria-hidden="true">
          <span>FoundyOS</span>
          <small>Wavecrest · 1.1</small>
        </div>
        <WindowLayer area={area} />
      </main>

      <TopBar
        startOpen={startOpen}
        notificationsOpen={notificationsOpen}
        unreadCount={unreadCount}
        resolvedTheme={resolvedTheme}
        onToggleStart={toggleStart}
        onOpenSearch={() => {
          setStartOpen(true);
          setNotificationsOpen(false);
          setDesktopMenu(null);
        }}
        onToggleNotifications={toggleNotifications}
        onToggleTheme={toggleTheme}
      />

      <Dock startOpen={startOpen} onLaunch={launchApp} onToggleStart={toggleStart} />

      {backdropVisible && (
        <div
          className="shell-backdrop"
          data-testid="shell-backdrop"
          onPointerDown={closeMenus}
          onContextMenu={(event) => {
            event.preventDefault();
            closeMenus();
          }}
        />
      )}

      {startOpen && !locked && <StartMenu onClose={() => setStartOpen(false)} />}

      {notificationsOpen && !locked && <NotificationCenter onClose={() => setNotificationsOpen(false)} />}

      {desktopMenu && !locked && (
        <div
          className="context-menu desktop-menu"
          style={{ left: desktopMenu.x, top: desktopMenu.y }}
          role="menu"
          aria-label="Desktop menu"
          data-testid="desktop-menu"
        >
          <button type="button" role="menuitem" onClick={() => launchApp('files')}>
            <FolderOpen size={16} /> Open Files
          </button>
          <button type="button" role="menuitem" onClick={() => launchApp('terminal')}>
            <SquareTerminal size={16} /> Open Terminal
          </button>
          <button type="button" role="menuitem" onClick={() => launchApp('settings')}>
            <SettingsIcon size={16} /> Open Settings
          </button>
          <div className="context-menu__divider" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              toggleTheme();
              setDesktopMenu(null);
            }}
          >
            {resolvedTheme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            Switch to {resolvedTheme === 'dark' ? 'light' : 'dark'} theme
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              launchApp('settings');
            }}
          >
            <Palette size={16} /> Change wallpaper
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              updatePreferences({ customWallpaper: false });
              updateSettings({ wallpaper: nextWallpaper(settings.wallpaper) });
              setDesktopMenu(null);
            }}
            data-testid="desktop-menu-next-wallpaper"
          >
            <Wallpaper size={16} /> Next built-in wallpaper
          </button>
          <div className="context-menu__divider" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              useOS.getState().openApp('settings', { area: getWorkArea(), launch: { kind: 'settings', section: 'personalization', requestId: Date.now() } });
              setDesktopMenu(null);
            }}
          >
            <SettingsIcon size={16} /> Personalize desktop…
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              useOS.getState().openApp('settings', { area: getWorkArea(), launch: { kind: 'settings', section: 'display', requestId: Date.now() } });
              setDesktopMenu(null);
            }}
            data-testid="desktop-menu-display"
          >
            <Palette size={16} /> Display &amp; appearance…
          </button>
          <button type="button" role="menuitem" onClick={() => void toggleFullscreen()} data-testid="desktop-menu-fullscreen">
            <Fullscreen size={16} /> {fullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
          </button>
          <button type="button" role="menuitem" onClick={lockDesktop} data-testid="desktop-menu-lock">
            <Lock size={16} /> Lock desktop
          </button>
          <div className="context-menu__divider" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              useOS.getState().minimizeAll();
              setDesktopMenu(null);
            }}
          >
            <Minimize2 size={16} /> Minimize all windows
          </button>
        </div>
      )}

      {switcher && !locked && (
        <div className="app-switcher" role="dialog" aria-label="Switch apps" data-testid="app-switcher">
          <div className="app-switcher__list">
            {switchItems.map((app) => (
              <div
                key={app.id}
                className={`app-switcher__item ${switcher.selected === app.id ? 'is-selected' : ''}`}
                data-testid={`switcher-${app.id}`}
              >
                <AppIcon appId={app.id} size={44} />
                <span>{app.name}</span>
              </div>
            ))}
          </div>
          <small>Hold Alt and press Tab to cycle · release Alt to switch</small>
        </div>
      )}

      <UpdateBanner suspended={booting || locked} />

      {booting && (
        <div className="boot" data-testid="boot-screen" aria-hidden="true">
          <div className="boot__mark">
            <svg viewBox="0 0 64 64" width="76" height="76" aria-hidden="true">
              <defs>
                <linearGradient id="boot-gradient" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#8b5cf6" />
                  <stop offset="55%" stopColor="#6366f1" />
                  <stop offset="100%" stopColor="#22d3ee" />
                </linearGradient>
              </defs>
              <rect x="4" y="4" width="56" height="56" rx="17" fill="url(#boot-gradient)" />
              <path d="M21 45V19h15.5c6.4 0 10.5 3.6 10.5 9.1 0 3.6-1.9 6.3-5 7.6l5.8 9.3H39l-4.6-8H29v8h-8Zm8-14.4h6.7c2.3 0 3.8-1.2 3.8-3.2s-1.5-3.2-3.8-3.2H29v6.4Z" fill="#fff" />
            </svg>
          </div>
          <h1>FoundyOS</h1>
          <p>Wavecrest 1.1</p>
          <div className="boot__bar"><span /></div>
        </div>
      )}

      {locked && (
        <div className="lock-screen" role="dialog" aria-modal="true" aria-label="FoundyOS is locked" data-testid="lock-screen">
          <div className="lock-screen__clock" data-testid="lock-clock">
            {new Date().toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
          </div>
          <div className="lock-screen__date">
            {new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}
          </div>
          <div className="lock-screen__card">
            <div className="lock-screen__avatar" aria-hidden="true">
              <BrandAvatar />
            </div>
            <h2>Foundy</h2>
            <p>Your desktop and files are waiting. FoundyOS runs entirely on this device — no password is stored or sent anywhere.</p>
            <button
              type="button"
              className="primary-button lock-screen__unlock"
              autoFocus
              onClick={() => setLocked(false)}
              data-testid="lock-unlock"
            >
              Unlock desktop
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function BrandAvatar() {
  return (
    <svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true">
      <defs>
        <linearGradient id="lock-gradient" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#8b5cf6" />
          <stop offset="55%" stopColor="#6366f1" />
          <stop offset="100%" stopColor="#22d3ee" />
        </linearGradient>
      </defs>
      <rect x="4" y="4" width="56" height="56" rx="17" fill="url(#lock-gradient)" />
      <path d="M21 45V19h15.5c6.4 0 10.5 3.6 10.5 9.1 0 3.6-1.9 6.3-5 7.6l5.8 9.3H39l-4.6-8H29v8h-8Zm8-14.4h6.7c2.3 0 3.8-1.2 3.8-3.2s-1.5-3.2-3.8-3.2H29v6.4Z" fill="#fff" />
    </svg>
  );
}
