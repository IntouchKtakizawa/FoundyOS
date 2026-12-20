import { BatteryMedium, Bell, Moon, Search, Sun, Volume2, Wifi } from 'lucide-react';
import { useEffect, useState } from 'react';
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

function useClock(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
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
  const dateLabel = now.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  const timeLabel = now.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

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
        <span className="topbar__workspace">Desktop</span>
      </div>

      <div className="topbar__center">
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
        <div className="topbar__status" aria-label="Network, sound and battery indicators" title="Network, sound and battery">
          <Wifi size={16} aria-hidden="true" />
          <Volume2 size={16} aria-hidden="true" />
          <BatteryMedium size={18} aria-hidden="true" />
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
