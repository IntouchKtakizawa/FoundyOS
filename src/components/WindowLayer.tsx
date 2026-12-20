import { useOS } from '../store/useOS';
import type { Size } from '../types';
import { WindowFrame } from './WindowFrame';

interface WindowLayerProps {
  area: Size;
}

/** Hosts every open window. Windows stay mounted while minimized so app state is preserved. */
export function WindowLayer({ area }: WindowLayerProps) {
  const windows = useOS((state) => state.windows);
  const activeWindowId = useOS((state) => state.activeWindowId);

  return (
    <div
      className="window-layer"
      style={{ height: area.height }}
      data-testid="window-layer"
      aria-label="Open windows"
    >
      {windows.map((win) => (
        <WindowFrame key={win.id} win={win} area={area} active={activeWindowId === win.appId && !win.minimized} />
      ))}
    </div>
  );
}
