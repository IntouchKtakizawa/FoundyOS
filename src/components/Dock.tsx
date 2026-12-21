import { ChevronLeft, ChevronRight, EyeOff, SlidersHorizontal } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { DragEvent as ReactDragEvent, MouseEvent as ReactMouseEvent } from 'react';
import { APPS } from '../config/apps';
import { useOS } from '../store/useOS';
import type { AppId } from '../types';
import { AppIcon } from './AppIcon';
import { BrandMark } from './BrandMark';

interface DockProps {
  startOpen: boolean;
  onLaunch: (appId: AppId) => void;
  onToggleStart: () => void;
}

interface DockMenuState {
  appId: AppId;
  x: number;
  y: number;
}

/** Apps that shipped with FoundyOS 1.0 — always shown on narrow screens. */
const COMPACT_APPS = new Set<AppId>(['files', 'terminal', 'editor', 'calculator', 'monitor', 'settings', 'snake']);

export function Dock({ startOpen, onLaunch, onToggleStart }: DockProps) {
  const windows = useOS((state) => state.windows);
  const activeWindowId = useOS((state) => state.activeWindowId);
  const activeWorkspace = useOS((state) => state.activeWorkspace);
  const preferences = useOS((state) => state.preferences);
  const reorderDock = useOS((state) => state.reorderDock);
  const updatePreferences = useOS((state) => state.updatePreferences);
  const [menu, setMenu] = useState<DockMenuState | null>(null);
  const [dragId, setDragId] = useState<AppId | null>(null);
  const [dropId, setDropId] = useState<AppId | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menu) return;
    const close = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenu(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenu(null);
    };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [menu]);

  const dockApps = preferences.dockApps.filter(
    (appId) => APPS[appId] && !preferences.dockHidden.includes(appId) && !preferences.removedApps.includes(appId),
  );

  const openMenu = (event: ReactMouseEvent, appId: AppId) => {
    event.preventDefault();
    event.stopPropagation();
    setMenu({
      appId,
      x: Math.min(event.clientX, Math.max(8, window.innerWidth - 232)),
      y: Math.max(8, event.clientY - 204),
    });
  };

  const handleDragStart = (event: ReactDragEvent<HTMLButtonElement>, appId: AppId) => {
    setDragId(appId);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', appId);
  };

  const handleDrop = (event: ReactDragEvent<HTMLButtonElement>, targetId: AppId) => {
    event.preventDefault();
    const sourceId = dragId ?? (event.dataTransfer.getData('text/plain') as AppId);
    setDropId(null);
    setDragId(null);
    if (!sourceId || sourceId === targetId) return;
    const from = preferences.dockApps.indexOf(sourceId);
    const to = preferences.dockApps.indexOf(targetId);
    reorderDock(from, to);
  };

  const menuIndex = menu ? preferences.dockApps.indexOf(menu.appId) : -1;

  return (
    <>
      <nav className={`dock ${preferences.dockMagnify ? 'dock--magnify' : ''}`} aria-label="Application dock" data-testid="dock">
        <button
          type="button"
          className={`dock__start ${startOpen ? 'is-active' : ''}`}
          onClick={onToggleStart}
          aria-label="Open Start menu"
          aria-expanded={startOpen}
          data-testid="dock-start"
        >
          <BrandMark size={30} />
          <span className="dock__tooltip" role="tooltip">
            Start
          </span>
        </button>
        <span className="dock__divider" aria-hidden="true" />
        <div className="dock__apps" data-testid="dock-apps">
          {dockApps.map((appId) => {
            const app = APPS[appId];
            const window = windows.find((item) => item.appId === appId && (item.workspaceId ?? 'workspace-1') === activeWorkspace);
            const isOpen = Boolean(window);
            const isActive = activeWindowId === appId && !window?.minimized;
            const isMinimized = Boolean(window?.minimized);
            const width = Math.round(((window?.width ?? 0) / Math.max(1, preferences.dockApps.length)) * 1.5);
            return (
              <button
                key={appId}
                type="button"
                draggable
                className={`dock__item ${COMPACT_APPS.has(appId) ? '' : 'dock__item--extra'} ${isOpen ? 'is-open' : ''} ${
                  isActive ? 'is-active' : ''
                } ${isMinimized ? 'is-minimized' : ''} ${dragId === appId ? 'is-dragging' : ''} ${
                  dropId === appId ? 'is-drop-target' : ''
                }`}
                onClick={() => {
                  setMenu(null);
                  onLaunch(appId);
                }}
                onContextMenu={(event) => openMenu(event, appId)}
                onDragStart={(event) => handleDragStart(event, appId)}
                onDragOver={(event) => {
                  event.preventDefault();
                  event.dataTransfer.dropEffect = 'move';
                  if (dropId !== appId) setDropId(appId);
                }}
                onDragLeave={() => setDropId((current) => (current === appId ? null : current))}
                onDrop={(event) => handleDrop(event, appId)}
                onDragEnd={() => {
                  setDragId(null);
                  setDropId(null);
                }}
                aria-label={`${app.name}${isMinimized ? ' (minimized)' : isOpen ? ' (open)' : ''}`}
                aria-pressed={isActive}
                data-testid={`dock-${appId}`}
                data-open-width={width || undefined}
              >
                <AppIcon appId={appId} size={48} />
                <span className="dock__tooltip" role="tooltip">
                  {app.name}
                </span>
                <span className="dock__dot" aria-hidden="true" />
              </button>
            );
          })}
        </div>
      </nav>

      {menu && (
        <div
          ref={menuRef}
          className="context-menu dock-menu"
          style={{ left: menu.x, top: menu.y }}
          role="menu"
          aria-label={`${APPS[menu.appId].name} dock options`}
          data-testid="dock-menu"
        >
          <div className="context-menu__label">{APPS[menu.appId].name}</div>
          <button
            type="button"
            role="menuitem"
            disabled={menuIndex <= 0}
            onClick={() => {
              reorderDock(menuIndex, menuIndex - 1);
              setMenu(null);
            }}
          >
            <ChevronLeft size={15} /> Move left in dock
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={menuIndex < 0 || menuIndex >= preferences.dockApps.length - 1}
            onClick={() => {
              reorderDock(menuIndex, menuIndex + 1);
              setMenu(null);
            }}
          >
            <ChevronRight size={15} /> Move right in dock
          </button>
          {!COMPACT_APPS.has(menu.appId) && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const hidden = [...preferences.dockHidden, menu.appId];
                updatePreferences({ dockHidden: hidden });
                setMenu(null);
              }}
            >
              <EyeOff size={15} /> Remove from dock
            </button>
          )}
          <div className="context-menu__divider" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              useOS.getState().openApp('settings', { area: { width: window.innerWidth, height: window.innerHeight - 136 }, launch: { kind: 'settings', section: 'personalization', requestId: Date.now() } });
              setMenu(null);
            }}
          >
            <SlidersHorizontal size={15} /> Dock settings…
          </button>
        </div>
      )}
    </>
  );
}
