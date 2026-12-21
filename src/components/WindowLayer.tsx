import { RELATIVE_SNAP_ZONES } from '../lib/snap';
import { useOS } from '../store/useOS';
import type { Size, SnapZone } from '../types';
import { WindowFrame } from './WindowFrame';
import { useState } from 'react';

interface WindowLayerProps {
  area: Size;
}

/** Hosts every open window. Windows stay mounted while minimized or on another workspace so app state is preserved. */
export function WindowLayer({ area }: WindowLayerProps) {
  const windows = useOS((state) => state.windows);
  const activeWindowId = useOS((state) => state.activeWindowId);
  const activeWorkspace = useOS((state) => state.activeWorkspace);
  const [preview, setPreview] = useState<SnapZone | null>(null);

  const styleFor = (zone: SnapZone) => {
    const rect = RELATIVE_SNAP_ZONES[zone];
    return {
      left: `${rect.x * 100}%`,
      top: `${rect.y * 100}%`,
      width: `${rect.width * 100}%`,
      height: `${rect.height * 100}%`,
    };
  };

  return (
    <>
      <div
        className="window-layer"
        style={{ height: area.height }}
        data-testid="window-layer"
        aria-label="Open windows"
      >
        {windows.map((win) => {
          const onWorkspace = (win.workspaceId ?? 'workspace-1') === activeWorkspace;
          return (
            <div
              key={win.id}
              className={`window-host ${onWorkspace ? '' : 'is-elsewhere'}`}
              data-testid={`window-host-${win.appId}`}
              data-workspace={win.workspaceId ?? 'workspace-1'}
              aria-hidden={onWorkspace ? undefined : true}
            >
              <WindowFrame
                win={win}
                area={area}
                active={onWorkspace && activeWindowId === win.appId && !win.minimized}
                onSnapPreview={setPreview}
              />
            </div>
          );
        })}
      </div>
      {preview && (
        <div
          className={`snap-preview snap-preview--${preview}`}
          style={styleFor(preview)}
          data-testid="snap-preview"
          data-zone={preview}
          aria-hidden="true"
        />
      )}
    </>
  );
}
