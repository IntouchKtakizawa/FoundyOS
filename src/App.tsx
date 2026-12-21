import {
  FolderOpen,
  Minimize2,
  Moon,
  Palette,
  RefreshCw,
  Settings as SettingsIcon,
  SquareTerminal,
  Sun,
  TriangleAlert,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent } from 'react';
import { DesktopIcons } from './components/DesktopIcons';
import { Dock } from './components/Dock';
import { NotificationCenter } from './components/NotificationCenter';
import { StartMenu } from './components/StartMenu';
import { TopBar } from './components/TopBar';
import { WindowLayer } from './components/WindowLayer';
import { ACCENTS, accentFromHex } from './lib/color';
import { getWorkArea } from './config/layout';
import { DEFAULT_DOCK_SIZE, DEFAULT_INTERFACE_SCALE } from './lib/defaultData';
import { applyUpdate, UPDATE_READY_EVENT } from './lib/pwa';
import { useResolvedTheme } from './hooks/useResolvedTheme';
import { useOS } from './store/useOS';
import type { AppId, Size } from './types';

interface DesktopMenuState {
  x: number;
  y: number;
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max));
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export default function App() {
  const settings = useOS((state) => state.settings);
  const notifications = useOS((state) => state.notifications);
  const persistenceError = useOS((state) => state.persistenceError);
  const updateSettings = useOS((state) => state.updateSettings);
  const resolvedTheme = useResolvedTheme(settings.theme);

  const [area, setArea] = useState<Size>(() => getWorkArea());
  const [startOpen, setStartOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [desktopMenu, setDesktopMenu] = useState<DesktopMenuState | null>(null);
  const [online, setOnline] = useState<boolean>(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  const [updateReady, setUpdateReady] = useState(false);
  const startTriggerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (startOpen) {
      startTriggerRef.current = document.activeElement as HTMLElement | null;
    } else if (startTriggerRef.current) {
      startTriggerRef.current.focus?.({ preventScroll: true });
      startTriggerRef.current = null;
    }
  }, [startOpen]);

  // Apply persistent appearance settings to the document root.
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = resolvedTheme;
    root.dataset.wallpaper = settings.wallpaper === 'custom' && settings.customWallpaper ? 'custom' : settings.wallpaper;
    root.dataset.accent = settings.accent;
    root.dataset.reduceMotion = String(settings.reduceMotion);
    root.dataset.highContrast = String(settings.highContrast);
    root.dataset.largeText = String(settings.largeText);
    root.dataset.reduceTransparency = String(settings.reduceTransparency);
    root.dataset.dockSize = settings.dockSize ?? DEFAULT_DOCK_SIZE;
    root.dataset.dnd = String(settings.doNotDisturb === true);
    const scale = settings.interfaceScale ?? DEFAULT_INTERFACE_SCALE;
    root.dataset.interfaceScale = String(scale);
    if (scale === 100) {
      root.style.removeProperty('font-size');
    } else {
      const base = settings.largeText ? 18 : 16;
      root.style.fontSize = `${((base * scale) / 100).toFixed(2)}px`;
    }

    const customAccent = settings.customAccent && HEX_COLOR.test(settings.customAccent) ? settings.customAccent : null;
    const accent = customAccent ? accentFromHex(customAccent) : ACCENTS[settings.accent];
    root.dataset.customAccent = customAccent ? 'true' : 'false';
    root.style.setProperty('--accent', accent.hex);
    root.style.setProperty('--accent-rgb', accent.rgb);
    root.style.setProperty('--accent-hover', accent.hover);
    root.style.setProperty('--accent-soft', accent.soft);

    if (settings.customWallpaper && settings.wallpaper === 'custom') {
      root.style.setProperty('--custom-wallpaper', `url("${settings.customWallpaper}")`);
    } else {
      root.style.removeProperty('--custom-wallpaper');
    }

    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', resolvedTheme === 'dark' ? '#080b1c' : '#dbeafe');
  }, [resolvedTheme, settings]);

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

  // Honest online/offline indicator and service-worker update notice.
  useEffect(() => {
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    const onUpdate = () => setUpdateReady(true);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    window.addEventListener(UPDATE_READY_EVENT, onUpdate);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
      window.removeEventListener(UPDATE_READY_EVENT, onUpdate);
    };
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

  // Global shell shortcuts (command center, window management, app switching).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const modifier = event.metaKey || event.ctrlKey;
      if (modifier && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setStartOpen((open) => !open);
        setNotificationsOpen(false);
        setDesktopMenu(null);
        return;
      }
      if (modifier && event.altKey && !event.shiftKey) {
        const state = useOS.getState();
        const active = state.activeWindowId;
        const workArea = getWorkArea();
        switch (event.key) {
          case 'ArrowLeft':
            if (active) {
              event.preventDefault();
              state.snapWindow(active, 'left', workArea);
            }
            return;
          case 'ArrowRight':
            if (active) {
              event.preventDefault();
              state.snapWindow(active, 'right', workArea);
            }
            return;
          case 'ArrowUp':
            if (active) {
              event.preventDefault();
              const win = state.windows.find((entry) => entry.id === active);
              if (win && !win.maximized) state.toggleMaximize(active, workArea);
            }
            return;
          case 'ArrowDown':
            if (active) {
              event.preventDefault();
              const win = state.windows.find((entry) => entry.id === active);
              if (win?.maximized) state.toggleMaximize(active, workArea);
              else state.minimizeWindow(active);
            }
            return;
          case 'Tab':
            event.preventDefault();
            state.cycleWindows();
            return;
          default:
            break;
        }
      }
      if (event.key === 'Escape') {
        setStartOpen(false);
        setNotificationsOpen(false);
        setDesktopMenu(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const openDesktopMenu = (event: ReactMouseEvent<HTMLElement>) => {
    const target = event.target as HTMLElement;
    if (target.closest('.desktop-icon, .window-layer')) return;
    event.preventDefault();
    setStartOpen(false);
    setNotificationsOpen(false);
    const width = 232;
    const height = 248;
    setDesktopMenu({
      x: clamp(event.clientX, 8, Math.max(8, window.innerWidth - width - 8)),
      y: clamp(event.clientY, 8, Math.max(8, window.innerHeight - height - 8)),
    });
  };

  const unreadCount = notifications.filter((note) => !note.read).length;
  const backdropVisible = startOpen || notificationsOpen || desktopMenu !== null;

  return (
    <div className="os" data-testid="os-root">
      <div className="wallpaper" aria-hidden="true">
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
          <small>Glasswave · 2.0</small>
        </div>
        <WindowLayer area={area} />
      </main>

      <TopBar
        startOpen={startOpen}
        notificationsOpen={notificationsOpen}
        unreadCount={unreadCount}
        resolvedTheme={resolvedTheme}
        online={online}
        doNotDisturb={settings.doNotDisturb === true}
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

      {persistenceError && (
        <div className="shell-banner shell-banner--danger" role="alert" data-testid="persistence-banner">
          <TriangleAlert size={16} aria-hidden="true" />
          <span>{persistenceError}</span>
        </div>
      )}

      {updateReady && (
        <div className="shell-banner shell-banner--info" role="status" data-testid="update-banner">
          <RefreshCw size={15} aria-hidden="true" />
          <span>A new version of FoundyOS is ready.</span>
          <button type="button" className="soft-button" onClick={applyUpdate} data-testid="update-reload">
            Reload to update
          </button>
        </div>
      )}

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

      {startOpen && <StartMenu onClose={() => setStartOpen(false)} />}

      {notificationsOpen && <NotificationCenter onClose={() => setNotificationsOpen(false)} />}

      {desktopMenu && (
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
    </div>
  );
}
