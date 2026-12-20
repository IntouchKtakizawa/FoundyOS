import { Maximize2, Minus, X } from 'lucide-react';
import { useRef } from 'react';
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react';
import { Calculator } from '../apps/Calculator';
import { FileManager } from '../apps/FileManager';
import { Settings } from '../apps/Settings';
import { Snake } from '../apps/Snake';
import { SystemMonitor } from '../apps/SystemMonitor';
import { Terminal } from '../apps/Terminal';
import { TextEditor } from '../apps/TextEditor';
import { APPS } from '../config/apps';
import { useOS } from '../store/useOS';
import type { AppId, Size, WindowState } from '../types';
import { AppIcon } from './AppIcon';

const RESIZE_DIRECTIONS = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'] as const;
type ResizeDirection = (typeof RESIZE_DIRECTIONS)[number];

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max));

function renderApp(appId: AppId) {
  switch (appId) {
    case 'files':
      return <FileManager />;
    case 'terminal':
      return <Terminal />;
    case 'editor':
      return <TextEditor />;
    case 'calculator':
      return <Calculator />;
    case 'monitor':
      return <SystemMonitor />;
    case 'settings':
      return <Settings />;
    case 'snake':
      return <Snake />;
    default:
      return null;
  }
}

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

interface WindowFrameProps {
  win: WindowState;
  area: Size;
  active: boolean;
}

export function WindowFrame({ win, area, active }: WindowFrameProps) {
  const app = APPS[win.appId];
  const focusWindow = useOS((state) => state.focusWindow);
  const closeWindow = useOS((state) => state.closeWindow);
  const minimizeWindow = useOS((state) => state.minimizeWindow);
  const toggleMaximize = useOS((state) => state.toggleMaximize);
  const moveWindow = useOS((state) => state.moveWindow);
  const resizeWindow = useOS((state) => state.resizeWindow);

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
  };

  const endTitleDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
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
      className={`window ${active ? 'is-active' : 'is-inactive'} ${win.maximized ? 'is-maximized' : ''} ${
        win.minimized ? 'is-minimized' : ''
      }`}
      style={{ left: win.x, top: win.y, width: win.width, height: win.height, zIndex: win.z }}
      role="dialog"
      aria-label={`${app.name} window`}
      aria-modal={false}
      data-testid={`window-${win.appId}`}
      data-app={win.appId}
      data-maximized={win.maximized ? 'true' : 'false'}
      data-minimized={win.minimized ? 'true' : 'false'}
      data-active={active ? 'true' : 'false'}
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
      </div>

      <div className="window__body" data-testid={`window-body-${win.appId}`}>
        {renderApp(win.appId)}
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
