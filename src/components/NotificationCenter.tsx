import { Bell, BellOff, CheckCheck, Trash2 } from 'lucide-react';
import { getWorkArea } from '../config/layout';
import { useOS } from '../store/useOS';
import type { AppId, OSNotification } from '../types';
import { AppIcon } from './AppIcon';

interface NotificationCenterProps {
  onClose: () => void;
}

function timeAgo(timestamp: number, now = Date.now()): string {
  const seconds = Math.max(0, Math.round((now - timestamp) / 1000));
  if (seconds < 45) return 'Just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hr${hours === 1 ? '' : 's'} ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days} day${days === 1 ? '' : 's'} ago`;
  try {
    return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(new Date(timestamp));
  } catch {
    return 'Earlier';
  }
}

export function NotificationCenter({ onClose }: NotificationCenterProps) {
  const notifications = useOS((state) => state.notifications);
  const markNotificationRead = useOS((state) => state.markNotificationRead);
  const markAllNotificationsRead = useOS((state) => state.markAllNotificationsRead);
  const clearNotifications = useOS((state) => state.clearNotifications);
  const doNotDisturb = useOS((state) => state.settings.doNotDisturb === true);

  const unreadCount = notifications.filter((note) => !note.read).length;

  const openNotification = (note: OSNotification) => {
    markNotificationRead(note.id);
    if (note.appId) {
      useOS.getState().openApp(note.appId as AppId, { area: getWorkArea() });
      onClose();
    }
  };

  return (
    <aside className="notification-center" role="dialog" aria-label="Notification centre" data-testid="notification-center">
      <header className="notification-center__head">
        <div>
          <h2>Notifications</h2>
          <span data-testid="notifications-summary">
            {unreadCount > 0 ? `${unreadCount} unread` : notifications.length > 0 ? 'All caught up' : 'No notifications'}
          </span>
        </div>
        <div className="notification-center__actions">
          <button
            type="button"
            className="icon-button"
            onClick={markAllNotificationsRead}
            disabled={unreadCount === 0}
            aria-label="Mark all notifications as read"
            title="Mark all as read"
            data-testid="notifications-mark-all"
          >
            <CheckCheck size={17} />
          </button>
          <button
            type="button"
            className="icon-button"
            onClick={clearNotifications}
            disabled={notifications.length === 0}
            aria-label="Clear all notifications"
            title="Clear all"
            data-testid="notifications-clear"
          >
            <Trash2 size={16} />
          </button>
        </div>
      </header>

      {doNotDisturb && (
        <div className="notification-center__dnd" role="status" data-testid="notifications-dnd">
          <BellOff size={15} aria-hidden="true" />
          <span>Do Not Disturb is on. New notifications are paused.</span>
        </div>
      )}

      <div className="notification-center__list" data-testid="notifications-list">
        {notifications.length === 0 ? (
          <div className="notification-center__empty" data-testid="notifications-empty">
            <span className="notification-center__empty-icon" aria-hidden="true">
              <BellOff size={28} />
            </span>
            <h3>You&apos;re all caught up</h3>
            <p>New alerts from Files, Text Editor, Settings and Snake will appear here.</p>
          </div>
        ) : (
          notifications.map((note) => (
            <button
              key={note.id}
              type="button"
              className={`notification ${note.read ? '' : 'is-unread'}`}
              onClick={() => openNotification(note)}
              data-testid={`notification-${note.id}`}
              aria-label={`${note.read ? '' : 'Unread: '}${note.title}. ${note.body}`}
            >
              {note.appId ? (
                <AppIcon appId={note.appId} size={34} />
              ) : (
                <span className="notification__bell" aria-hidden="true">
                  <Bell size={17} />
                </span>
              )}
              <span className="notification__text">
                <span className="notification__title-row">
                  <strong>{note.title}</strong>
                  <time dateTime={new Date(note.createdAt).toISOString()}>{timeAgo(note.createdAt)}</time>
                </span>
                <span className="notification__body">{note.body}</span>
              </span>
              {!note.read && <span className="notification__dot" aria-hidden="true" />}
            </button>
          ))
        )}
      </div>

      <footer className="notification-center__foot">
        <span>Stored locally in this browser</span>
        {notifications.length > 0 && <span>{notifications.length} total</span>}
      </footer>
    </aside>
  );
}
