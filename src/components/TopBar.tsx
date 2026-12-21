import { BatteryCharging, BatteryFull, BatteryLow, BatteryMedium, Bell, Moon, Search, Sun, Wifi, WifiOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import { WORKSPACES, workspaceById } from '../lib/workspaces';
import { useOS } from '../store/useOS';
import type { ResolvedTheme } from '../types';
import { BrandMark } from './BrandMark';

interface TopBarProps {
  startOpen: boolean;
  notificationsOpen: boolean;
  unreadCount: number;
  resolvedTheme: ResolvedTheme;
  onToggleStart: () => void;
  onOpenSearch: () => void;
  onToggleNotifications: () => void;
  onToggleTheme: () => void;
}

interface BatteryState {
  level: number;
  charging: boolean;
}

interface NetworkInformationLike {
  effectiveType?: string;
  downlink?: number;
}

function useClock(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

/** Real browser connectivity: navigator.onLine plus the Network Information API when exposed. */
function useOnlineStatus(): boolean {
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  return online;
}

/** Real battery reading where the browser exposes the Battery Status API; otherwise null. */
function useBattery(): BatteryState | null {
  const [battery, setBattery] = useState<BatteryState | null>(null);
  useEffect(() => {
    type BatteryManager = EventTarget & { level: number; charging: boolean };
    const nav = navigator as Navigator & { getBattery?: () => Promise<BatteryManager> };
    if (typeof nav.getBattery !== 'function') return;
    let manager: BatteryManager | null = null;
    let cancelled = false;
    const update = () => {
      if (manager && !cancelled) setBattery({ level: manager.level, charging: manager.charging });
    };
    nav
      .getBattery()
      .then((result) => {
        if (cancelled) return;
        manager = result;
        update();
        result.addEventListener('levelchange', update);
        result.addEventListener('chargingchange', update);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      if (manager) {
        manager.removeEventListener('levelchange', update);
        manager.removeEventListener('chargingchange', update);
      }
    };
  }, []);
  return battery;
}

export function TopBar({
  startOpen,
  notificationsOpen,
  unreadCount,
  resolvedTheme,
  onToggleStart,
  onOpenSearch,
  onToggleNotifications,
  onToggleTheme,
}: TopBarProps) {
  const now = useClock();
  const online = useOnlineStatus();
  const battery = useBattery();
  const activeWorkspace = useOS((state) => state.activeWorkspace);
  const setActiveWorkspace = useOS((state) => state.setActiveWorkspace);
  const workspace = workspaceById(activeWorkspace);
  const dateLabel = now.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  const timeLabel = now.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const BatteryIcon = battery ? (battery.charging ? BatteryCharging : battery.level > 0.6 ? BatteryFull : battery.level > 0.25 ? BatteryMedium : BatteryLow) : BatteryMedium;
  const batteryLabel = battery ? `Battery ${Math.round(battery.level * 100)}%${battery.charging ? ', charging' : ''}` : 'Battery status is not available in this browser';
  const network = typeof navigator !== 'undefined' ? (navigator as Navigator & { connection?: NetworkInformationLike }).connection : undefined;
  const networkTitle = online
    ? `Online${network?.effectiveType ? ` · ${network.effectiveType.toUpperCase()}` : ''}`
    : 'Offline — local apps and files still work';

  return (
    <header className="topbar" data-testid="topbar">
      <div className="topbar__left">
        <button
          type="button"
          className={`topbar__brand ${startOpen ? 'is-active' : ''}`}
          onClick={onToggleStart}
          aria-label="Open Start menu"
          aria-haspopup="dialog"
          aria-expanded={startOpen}
          data-testid="start-button"
        >
          <BrandMark size={26} />
          <span className="topbar__brand-name">FoundyOS</span>
        </button>
        <span className="topbar__workspace" data-testid="workspace-label" title={`${workspace.name} · Ctrl/Cmd + Alt + 1…4 to switch`}>
          <span className="topbar__workspace-dot" aria-hidden="true" />
          {workspace.name}
        </span>
      </div>

      <div className="topbar__center">
        <div className="topbar__workspaces" role="group" aria-label="Workspaces" data-testid="workspace-switcher">
          {WORKSPACES.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`topbar__workspace-button ${item.id === activeWorkspace ? 'is-active' : ''}`}
              onClick={() => setActiveWorkspace(item.id)}
              aria-label={item.name}
              aria-pressed={item.id === activeWorkspace}
              title={`${item.name} (Ctrl/Cmd + Alt + ${item.index})`}
              data-testid={`workspace-button-${item.index}`}
            >
              {item.index}
            </button>
          ))}
        </div>
        <time dateTime={now.toISOString()} data-testid="clock">
          <span className="topbar__date">{dateLabel}</span>
          <span className="topbar__time">{timeLabel}</span>
        </time>
      </div>

      <div className="topbar__right">
        <button
          type="button"
          className="topbar__icon-button topbar__search-button"
          onClick={onOpenSearch}
          aria-label="Search apps and files"
          title="Search apps and files (Ctrl/Cmd + K)"
          data-testid="topbar-search"
        >
          <Search size={17} aria-hidden="true" />
        </button>
        <div className="topbar__status" aria-label="Network and battery indicators" title="Network and battery">
          <span className={`topbar__status-item ${online ? 'is-online' : 'is-offline'}`} title={networkTitle} data-testid="network-status" data-online={online ? 'true' : 'false'}>
            {online ? <Wifi size={16} aria-hidden="true" /> : <WifiOff size={16} aria-hidden="true" />}
          </span>
          <span className="topbar__status-item" title={batteryLabel} data-testid="battery-status" data-available={battery ? 'true' : 'false'} aria-label={batteryLabel}>
            <BatteryIcon size={18} aria-hidden="true" />
            {battery && <small>{Math.round(battery.level * 100)}%</small>}
          </span>
        </div>
        <button
          type="button"
          className="topbar__icon-button"
          onClick={onToggleTheme}
          aria-label={`Switch to ${resolvedTheme === 'dark' ? 'light' : 'dark'} theme`}
          title={`Switch to ${resolvedTheme === 'dark' ? 'light' : 'dark'} theme`}
          data-testid="theme-toggle"
        >
          {resolvedTheme === 'dark' ? <Sun size={17} aria-hidden="true" /> : <Moon size={17} aria-hidden="true" />}
        </button>
        <button
          type="button"
          className={`topbar__icon-button topbar__bell ${notificationsOpen ? 'is-active' : ''}`}
          onClick={onToggleNotifications}
          aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
          aria-haspopup="dialog"
          aria-expanded={notificationsOpen}
          title="Notifications"
          data-testid="notifications-button"
        >
          <Bell size={17} aria-hidden="true" />
          {unreadCount > 0 && (
            <span className="topbar__badge" data-testid="notifications-badge">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>
      </div>
    </header>
  );
}
