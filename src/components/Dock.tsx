import { APP_ORDER, APPS } from '../config/apps';
import { useOS } from '../store/useOS';
import type { AppId } from '../types';
import { AppIcon } from './AppIcon';
import { BrandMark } from './BrandMark';

interface DockProps {
  startOpen: boolean;
  onLaunch: (appId: AppId) => void;
  onToggleStart: () => void;
}

export function Dock({ startOpen, onLaunch, onToggleStart }: DockProps) {
  const windows = useOS((state) => state.windows);
  const activeWindowId = useOS((state) => state.activeWindowId);

  return (
    <nav className="dock" aria-label="Application dock" data-testid="dock">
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
      <div className="dock__apps">
        {APP_ORDER.map((appId) => {
          const app = APPS[appId];
          const window = windows.find((item) => item.appId === appId);
          const isOpen = Boolean(window);
          const isActive = activeWindowId === appId && !window?.minimized;
          const isMinimized = Boolean(window?.minimized);
          return (
            <button
              key={appId}
              type="button"
              className={`dock__item ${isOpen ? 'is-open' : ''} ${isActive ? 'is-active' : ''} ${
                isMinimized ? 'is-minimized' : ''
              }`}
              onClick={() => onLaunch(appId)}
              aria-label={`${app.name}${isMinimized ? ' (minimized)' : isOpen ? ' (open)' : ''}`}
              aria-pressed={isActive}
              data-testid={`dock-${appId}`}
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
  );
}
