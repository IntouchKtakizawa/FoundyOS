import type { CSSProperties } from 'react';
import { APPS } from '../config/apps';
import type { AppId } from '../types';

interface AppIconProps {
  appId: AppId;
  size?: number;
  className?: string;
}

/** Original gradient app tile used consistently in the dock, Start menu and notifications. */
export function AppIcon({ appId, size = 44, className = '' }: AppIconProps) {
  const app = APPS[appId];
  const Icon = app.icon;
  const style = {
    width: size,
    height: size,
    borderRadius: Math.round(size * 0.28),
    background: app.tile,
    '--icon-glow': app.glow,
  } as CSSProperties;
  return (
    <span className={`app-icon ${className}`} style={style} aria-hidden="true">
      <Icon size={Math.round(size * 0.52)} strokeWidth={1.9} />
    </span>
  );
}
