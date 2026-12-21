import { Columns2, LayoutGrid, Maximize2, Minus, PanelsTopLeft, X } from 'lucide-react';
import { Suspense, useEffect, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react';
import { AppErrorBoundary } from '../apps/AppErrorBoundary';
import { getAppComponent } from '../apps/registry';
import { APPS } from '../config/apps';
import { TOPBAR_HEIGHT } from '../config/layout';
import { WORKSPACES } from '../lib/workspaces';
import { useOS } from '../store/useOS';
import type { Size, SnapZone, WindowState, WorkspaceId } from '../types';
import { AppIcon } from './AppIcon';

const RESIZE_DIRECTIONS = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'] as const;
type ResizeDirection = (typeof RESIZE_DIRECTIONS)[number];

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max));

interface DragSession {
  pointerId: number;
  startX: number;
  startY: number;
  originX: number;
  originY: number;
}

interface ResizeSession extends DragSession {
  direction: ResizeDirection;
  originWidth: number;
  originHeight: number;
}

/** Snap target for a pointer position, using the same thresholds as the preview overlay. */
function snapZoneAt(clientX: number, clientY: number, top: number, area: Size): SnapZone | null {
  const edge = 14;
  const nearTop = clientY - top <= edge;
  const nearBottom = clientY - top >= area.height - edge;
  const nearLeft = clientX <= edge;
  const nearRight = clientX >= area.width - edge;
  const third = area.height / 3;
  const row = clientY - top < third ? 'top' : clientY - top > third * 2 ? 'bottom' : 'mid';
  if (nearTop && nearLeft) return 'top-left';
  if (nearTop && nearRight) return 'top-right';
  if (nearBottom && nearLeft) return 'bottom-left';
  if (nearBottom && nearRight) return 'bottom-right';
  if (nearTop) return 'top';
  if (nearBottom) return 'bottom';
  if (nearLeft) return row === 'top' ? 'top-left' : row === 'bottom' ? 'bottom-left' : 'left';
  if (nearRight) return row === 'top' ? 'top-right' : row === 'bottom' ? 'bottom-right' : 'right';
  return null;
}

interface WindowFrameProps {
  win: WindowState;
  area: Size;
  active: boolean;
  onSnapPreview?: (zone: SnapZone | null) => void;
}

export function WindowFrame({ win, area, active, onSnapPreview }: WindowFrameProps) {
  const app = APPS[win.appId];
  const focusWindow = useOS((state) => state.focusWindow);
  const closeWindow = useOS((state) => state.closeWindow);
  const minimizeWindow = useOS((state) => state.minimizeWindow);
  const toggleMaximize = useOS((state) => state.toggleMaximize);
  const moveWindow = useOS((state) => state.moveWindow);
  const resizeWindow = useOS((state) => state.resizeWindow);
  const snapWindow = useOS((state) => state.snapWindow);
  const unsnapWindow = useOS((state) => state.unsnapWindow);
  const moveWindowToWorkspace = useOS((state) => state.moveWindowToWorkspace);
  const activeWorkspace = useOS((state) => state.activeWorkspace);
  const [layoutOpen, setLayoutOpen] = useState(false);
  const frameRef = useRef<HTMLElement>(null);
  const AppComponent = getAppComponent(win.appId);

  useEffect(() => {
    if (!layoutOpen) return;
    const close = (event: PointerEvent) => {
      if (!frameRef.current?.querySelector('.window__layout-menu')?.contains(event.target as Node)) setLayoutOpen(false);
    };
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [layoutOpen]);

  const applySnap = (zone: SnapZone) => {
    snapWindow(win.appId, zone, area);
    setLayoutOpen(false);
  };

  const moveToWorkspace = (workspaceId: WorkspaceId) => {
    moveWindowToWorkspace(win.appId, workspaceId);
    useOS.getState().setActiveWorkspace(workspaceId);
    setLayoutOpen(false);
  };

  const dragRef = useRef<DragSession | null>(null);
  const resizeRef = useRef<ResizeSession | null>(null);

  const handleTitlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    if ((event.target as HTMLElement).closest('button')) return;
    focusWindow(win.appId);
    if (win.maximized) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: win.x,
      originY: win.y,
    };
    event.preventDefault();
  };

  const handleTitlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    moveWindow(
      win.appId,
      drag.originX + (event.clientX - drag.startX),
      drag.originY + (event.clientY - drag.startY),
      area,
    );
    onSnapPreview?.(snapZoneAt(event.clientX, event.clientY, TOPBAR_HEIGHT, area));
  };

  const endTitleDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    const zone = snapZoneAt(event.clientX, event.clientY, TOPBAR_HEIGHT, area);
    onSnapPreview?.(null);
    if (zone) snapWindow(win.appId, zone, area);
  };

  const handleTitleDoubleClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest('button')) return;
    toggleMaximize(win.appId, area);
  };

  const startResize = (event: ReactPointerEvent<HTMLDivElement>, direction: ResizeDirection) => {
    if (event.button !== 0 || win.maximized) return;
    event.stopPropagation();
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    focusWindow(win.appId);
    resizeRef.current = {
      pointerId: event.pointerId,
      direction,
      startX: event.clientX,
      startY: event.clientY,
      originX: win.x,
      originY: win.y,
      originWidth: win.width,
      originHeight: win.height,
    };
  };

  const handleResizeMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const session = resizeRef.current;
    if (!session || session.pointerId !== event.pointerId) return;
    const dx = event.clientX - session.startX;
    const dy = event.clientY - session.startY;
    const minWidth = Math.min(app.minSize.width, area.width);
    const minHeight = Math.min(app.minSize.height, area.height);
    let left = session.originX;
    let top = session.originY;
    let right = session.originX + session.originWidth;
    let bottom = session.originY + session.originHeight;

    if (session.direction.includes('e')) {
      right = clamp(session.originX + session.originWidth + dx, left + minWidth, area.width);
    }
    if (session.direction.includes('s')) {
      bottom = clamp(session.originY + session.originHeight + dy, top + minHeight, area.height);
    }
    if (session.direction.includes('w')) {
      left = clamp(session.originX + dx, 0, right - minWidth);
    }
    if (session.direction.includes('n')) {
      top = clamp(session.originY + dy, 0, bottom - minHeight);
    }
    resizeWindow(
      win.appId,
      { x: left, y: top, width: right - left, height: bottom - top },
      area,
    );
  };

  const endResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (resizeRef.current?.pointerId !== event.pointerId) return;
    resizeRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  return (
    <section
      ref={frameRef}
      className={`window ${active ? 'is-active' : 'is-inactive'} ${win.maximized ? 'is-maximized' : ''} ${
        win.minimized ? 'is-minimized' : ''
      } ${win.snap ? 'is-snapped' : ''}`}
      style={{ left: win.x, top: win.y, width: win.width, height: win.height, zIndex: win.z }}
      role="dialog"
      aria-label={`${app.name} window`}
      aria-modal={false}
      data-testid={`window-${win.appId}`}
      data-app={win.appId}
      data-maximized={win.maximized ? 'true' : 'false'}
      data-minimized={win.minimized ? 'true' : 'false'}
      data-active={active ? 'true' : 'false'}
      data-snap={win.snap ?? 'none'}
      data-workspace={win.workspaceId ?? 'workspace-1'}
      onPointerDown={() => focusWindow(win.appId)}
    >
      <div
        className="window__titlebar"
        onPointerDown={handleTitlePointerDown}
        onPointerMove={handleTitlePointerMove}
        onPointerUp={endTitleDrag}
        onPointerCancel={endTitleDrag}
        onDoubleClick={handleTitleDoubleClick}
        data-testid={`titlebar-${win.appId}`}
      >
        <div className="window__traffic" role="group" aria-label="Window controls">
          <button
            type="button"
            className="traffic traffic--close"
            onClick={() => closeWindow(win.appId)}
            aria-label={`Close ${app.name}`}
            title="Close"
            data-testid={`window-close-${win.appId}`}
          >
            <X size={9} strokeWidth={3} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="traffic traffic--minimize"
            onClick={() => minimizeWindow(win.appId)}
            aria-label={`Minimize ${app.name}`}
            title="Minimize"
            data-testid={`window-minimize-${win.appId}`}
          >
            <Minus size={9} strokeWidth={3} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="traffic traffic--maximize"
            onClick={() => toggleMaximize(win.appId, area)}
            aria-label={win.maximized ? `Restore ${app.name}` : `Maximize ${app.name}`}
            title={win.maximized ? 'Restore' : 'Maximize'}
            data-testid={`window-maximize-${win.appId}`}
          >
            <Maximize2 size={8} strokeWidth={3} aria-hidden="true" />
          </button>
        </div>
        <div className="window__title">
          <AppIcon appId={win.appId} size={20} />
          <span>{app.name}</span>
        </div>
        <div className="window__title-spacer" aria-hidden="true" />
        <div className="window__layout">
          <button
            type="button"
            className={`window__layout-button ${win.snap ? 'is-active' : ''}`}
            onClick={() => setLayoutOpen((open) => !open)}
            aria-label={`Arrange ${app.name} window`}
            aria-haspopup="menu"
            aria-expanded={layoutOpen}
            title="Snap, layout and workspaces"
            data-testid={`window-layout-${win.appId}`}
          >
            <LayoutGrid size={14} aria-hidden="true" />
          </button>
          {layoutOpen && (
            <div className="context-menu window__layout-menu" role="menu" aria-label={`Arrange ${app.name}`}>
              <button type="button" role="menuitem" onClick={() => applySnap('left')} data-testid="window-snap-left">
                <PanelsTopLeft size={15} /> Snap left half
              </button>
              <button type="button" role="menuitem" onClick={() => applySnap('right')} data-testid="window-snap-right">
                <PanelsTopLeft size={15} style={{ transform: 'scaleX(-1)' }} /> Snap right half
              </button>
              <button type="button" role="menuitem" onClick={() => applySnap('top-left')} data-testid="window-snap-top-left">
                <LayoutGrid size={15} /> Snap top-left quarter
              </button>
              <button type="button" role="menuitem" onClick={() => applySnap('bottom-right')} data-testid="window-snap-bottom-right">
                <LayoutGrid size={15} /> Snap bottom-right quarter
              </button>
              {win.snap && (
                <button type="button" role="menuitem" onClick={() => { unsnapWindow(win.appId, area); setLayoutOpen(false); }} data-testid="window-unsnap">
                  <Columns2 size={15} /> Restore previous size
                </button>
              )}
              <div className="context-menu__divider" />
              {WORKSPACES.map((workspace) => {
                const current = (win.workspaceId ?? 'workspace-1') === workspace.id;
                return (
                  <button
                    key={workspace.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={current}
                    disabled={current}
                    onClick={() => moveToWorkspace(workspace.id)}
                    data-testid={`window-move-${workspace.id}`}
                  >
                    <span className="workspace-dot" aria-hidden="true">{workspace.index}</span>
                    {current ? `On ${workspace.name}` : `Move to ${workspace.name}`}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className="window__body" data-testid={`window-body-${win.appId}`}>
        <AppErrorBoundary appName={app.name} key={`${win.appId}-${win.launchData?.requestId ?? 0}-${win.workspaceId ?? 'workspace-1'}`}>
          <Suspense fallback={<div className="app-loading" role="status" data-testid={`app-loading-${win.appId}`}>Opening {app.name}…</div>}>
            <AppComponent />
          </Suspense>
        </AppErrorBoundary>
      </div>

      {!win.maximized &&
        RESIZE_DIRECTIONS.map((direction) => (
          <div
            key={direction}
            className={`window__resize window__resize--${direction}`}
            data-testid={`resize-${win.appId}-${direction}`}
            onPointerDown={(event) => startResize(event, direction)}
            onPointerMove={handleResizeMove}
            onPointerUp={endResize}
            onPointerCancel={endResize}
            aria-hidden="true"
          />
        ))}
    </section>
  );
}
