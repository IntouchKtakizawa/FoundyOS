import { Check, Download, Search, ShoppingBag, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { APP_ORDER, APPS } from '../config/apps';
import type { AppCategory } from '../config/apps';
import { useOS } from '../store/useOS';
import type { AppId } from '../types';
import { AppIcon } from '../components/AppIcon';

const CATEGORIES: Array<'All' | AppCategory> = ['All', 'System', 'Productivity', 'Creative', 'Media', 'Utilities', 'Games'];

export function Store() {
  const removedApps = useOS((state) => state.preferences.removedApps);
  const installApp = useOS((state) => state.installApp);
  const removeApp = useOS((state) => state.removeApp);
  const notify = useOS((state) => state.notify);
  const [category, setCategory] = useState<'All' | AppCategory>('All');
  const [query, setQuery] = useState('');

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return APP_ORDER.map((id) => APPS[id]).filter((app) => category === 'All' || app.category === category).filter((app) => {
      return !needle || `${app.name} ${app.description} ${app.keywords}`.toLowerCase().includes(needle);
    });
  }, [category, query]);

  const install = (id: AppId) => {
    installApp(id);
    notify({ title: `${APPS[id].name} installed`, body: `${APPS[id].name} is ready on your dock and in the Start menu.`, appId: 'store' });
  };

  const remove = (id: AppId) => {
    removeApp(id);
    notify({ title: `${APPS[id].name} removed`, body: `${APPS[id].name} was removed from the dock and Start menu. Your files are untouched.`, appId: 'store' });
  };

  const installedCount = APP_ORDER.filter((id) => !removedApps.includes(id)).length;

  return (
    <div className="store-app app-surface" data-testid="store-app">
      <header className="store__hero">
        <div>
          <span className="store__eyebrow"><ShoppingBag size={14} /> Foundy Store</span>
          <h2>Apps that already live on your device</h2>
          <p>{installedCount} of {APP_ORDER.length} built-in apps installed. No accounts, no payments and no downloads required — installing simply restores an app to your dock and Start menu.</p>
        </div>
        <label className="app-search store__search">
          <Search size={15} aria-hidden="true" />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search the catalogue" aria-label="Search apps" data-testid="store-search" />
        </label>
      </header>

      <div className="store__categories" role="group" aria-label="Filter by category">
        {CATEGORIES.map((item) => (
          <button key={item} type="button" className={`chip ${category === item ? 'is-active' : ''}`} onClick={() => setCategory(item)} data-testid={`store-category-${item.toLowerCase()}`}>{item}</button>
        ))}
      </div>

      <div className="store__grid">
        {visible.length === 0 && (
          <div className="app-empty app-empty--center">
            <Search size={28} />
            <h3>No apps match “{query.trim()}”</h3>
            <p>Try a category or a shorter search.</p>
          </div>
        )}
        {visible.map((app) => {
          const removed = removedApps.includes(app.id);
          const status = app.core ? 'Core app' : removed ? 'Not installed' : 'Installed';
          return (
            <article className={`store__card ${removed ? 'is-removed' : ''}`} key={app.id} data-testid={`store-card-${app.id}`}>
              <AppIcon appId={app.id} size={52} />
              <div className="store__card-text">
                <div className="store__card-title">
                  <h3>{app.name}</h3>
                  <span className={`badge ${app.core ? 'badge--core' : removed ? 'badge--muted' : 'badge--ok'}`}>{status}</span>
                </div>
                <p>{app.description}</p>
                <small>{app.category} · Built-in · Works offline</small>
              </div>
              <div className="store__card-actions">
                {removed && (
                  <button type="button" className="primary-button" onClick={() => install(app.id)} data-testid={`store-install-${app.id}`}><Download size={14} /> Install</button>
                )}
                {!removed && !app.core && (
                  <button type="button" className="soft-button" onClick={() => remove(app.id)} data-testid={`store-remove-${app.id}`}><Trash2 size={14} /> Remove</button>
                )}
                {!removed && app.core && (
                  <button type="button" className="soft-button" onClick={() => useOS.getState().openApp(app.id)} data-testid={`store-open-${app.id}`}><Check size={14} /> Open</button>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
