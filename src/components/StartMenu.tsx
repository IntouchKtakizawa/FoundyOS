import { CornerDownLeft, FileText, Folder, Search, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { APP_ORDER, APPS } from '../config/apps';
import { getWorkArea } from '../config/layout';
import { getNodePath, searchNodes } from '../lib/vfs';
import { useOS } from '../store/useOS';
import type { AppId, FSNode } from '../types';
import { AppIcon } from './AppIcon';
import { BrandMark } from './BrandMark';

const APP_KEYWORDS: Record<AppId, string> = {
  files: 'explorer folder file manager browse documents storage',
  terminal: 'shell console command line foundysh cli',
  editor: 'text notes write markdown document notepad',
  calculator: 'math arithmetic numbers calculate sum',
  monitor: 'cpu ram memory performance activity task manager simulated',
  settings: 'preferences theme wallpaper accent accessibility display appearance',
  snake: 'game arcade play high score fun classic',
};

type StartItem =
  | { kind: 'app'; key: string; appId: AppId }
  | { kind: 'file'; key: string; node: FSNode };

interface StartMenuProps {
  onClose: () => void;
}

export function StartMenu({ onClose }: StartMenuProps) {
  const fs = useOS((state) => state.fs);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => window.clearTimeout(timer);
  }, []);

  const needle = query.trim().toLowerCase();

  const appResults = useMemo(() => {
    if (!needle) return [];
    return APP_ORDER.filter((appId) => {
      const app = APPS[appId];
      return `${app.name} ${app.description} ${APP_KEYWORDS[appId]}`.toLowerCase().includes(needle);
    });
  }, [needle]);

  const fileResults = useMemo(
    () => (needle ? searchNodes(fs, needle, 5) : []),
    [fs, needle],
  );

  const recentFiles = useMemo(
    () =>
      Object.values(fs.nodes)
        .filter((node) => node.type === 'file')
        .sort((a, b) => b.updatedAt - a.updatedAt || a.name.localeCompare(b.name))
        .slice(0, 3),
    [fs],
  );

  const flatItems = useMemo<StartItem[]>(() => {
    if (needle) {
      return [
        ...appResults.map((appId) => ({ kind: 'app' as const, key: `app-${appId}`, appId })),
        ...fileResults.map((node) => ({ kind: 'file' as const, key: `file-${node.id}`, node })),
      ];
    }
    return [
      ...APP_ORDER.map((appId) => ({ kind: 'app' as const, key: `app-${appId}`, appId })),
      ...recentFiles.map((node) => ({ kind: 'file' as const, key: `file-${node.id}`, node })),
    ];
  }, [needle, appResults, fileResults, recentFiles]);

  useEffect(() => {
    setActiveIndex(0);
  }, [needle]);

  const openApp = (appId: AppId) => {
    useOS.getState().openApp(appId, { area: getWorkArea() });
    onClose();
  };

  const openFileNode = (node: FSNode) => {
    if (node.type === 'folder') useOS.getState().openFolderInFiles(node.id);
    else useOS.getState().openFileInEditor(node.id);
    onClose();
  };

  const openItem = (item: StartItem | undefined) => {
    if (!item) return;
    if (item.kind === 'app') openApp(item.appId);
    else openFileNode(item.node);
  };

  const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (flatItems.length > 0) setActiveIndex((index) => (index + 1) % flatItems.length);
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (flatItems.length > 0) {
        setActiveIndex((index) => (index - 1 + flatItems.length) % flatItems.length);
      }
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      openItem(flatItems[activeIndex] ?? flatItems[0]);
    }
  };

  const hasResults = flatItems.length > 0;

  return (
    <div className="start-menu" role="dialog" aria-label="Start menu" data-testid="start-menu">
      <div className="start__top">
        <div className="start__greeting">
          <BrandMark size={34} />
          <div>
            <strong>Welcome back, Foundy</strong>
            <span>Your desktop, one search away</span>
          </div>
        </div>
        <label className="start__search">
          <Search size={18} aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder="Search apps and files…"
            aria-label="Search apps and files"
            autoComplete="off"
            spellCheck={false}
            data-testid="start-search"
          />
          {query && (
            <button
              type="button"
              className="start__search-clear"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              aria-label="Clear search"
            >
              <X size={14} />
            </button>
          )}
          <kbd className="start__search-kbd">Esc</kbd>
        </label>
      </div>

      <div className="start__body">
        {needle ? (
          hasResults ? (
            <>
              {appResults.length > 0 && (
                <section className="start__section" aria-label="App results">
                  <div className="start__section-head">
                    <span>Apps</span>
                    <small>{appResults.length} found</small>
                  </div>
                  <div className="start__result-list">
                    {appResults.map((appId, index) => {
                      const app = APPS[appId];
                      const active = activeIndex === index;
                      return (
                        <button
                          key={appId}
                          type="button"
                          className={`start-result ${active ? 'is-active' : ''}`}
                          onClick={() => openApp(appId)}
                          onMouseEnter={() => setActiveIndex(index)}
                          data-testid={`start-app-${appId}`}
                        >
                          <AppIcon appId={appId} size={38} />
                          <span className="start-result__text">
                            <strong>{app.name}</strong>
                            <small>{app.description}</small>
                          </span>
                          {active && <CornerDownLeft size={15} className="start-result__enter" aria-hidden="true" />}
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}
              {fileResults.length > 0 && (
                <section className="start__section" aria-label="File results">
                  <div className="start__section-head">
                    <span>Files</span>
                    <small>{fileResults.length} found</small>
                  </div>
                  <div className="start__result-list">
                    {fileResults.map((node, fileIndex) => {
                      const index = appResults.length + fileIndex;
                      const active = activeIndex === index;
                      return (
                        <button
                          key={node.id}
                          type="button"
                          className={`start-result start-result--file ${active ? 'is-active' : ''}`}
                          onClick={() => openFileNode(node)}
                          onMouseEnter={() => setActiveIndex(index)}
                          data-testid={`start-file-${node.id}`}
                        >
                          <span className={`start__file-tile start__file-tile--${node.type}`} aria-hidden="true">
                            {node.type === 'folder' ? <Folder size={18} /> : <FileText size={18} />}
                          </span>
                          <span className="start-result__text">
                            <strong>{node.name}</strong>
                            <small>{getNodePath(fs, node.id)}</small>
                          </span>
                          {active && <CornerDownLeft size={15} className="start-result__enter" aria-hidden="true" />}
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}
            </>
          ) : (
            <div className="start__empty" data-testid="start-empty">
              <span className="start__empty-icon" aria-hidden="true">
                <Search size={26} />
              </span>
              <h3>No matches for “{query.trim()}”</h3>
              <p>Search for an app like Files, Terminal or Snake, or look for a file or folder by name.</p>
              <button type="button" className="soft-button" onClick={() => setQuery('')}>
                Show pinned apps
              </button>
            </div>
          )
        ) : (
          <>
            <section className="start__section" aria-label="Pinned apps">
              <div className="start__section-head">
                <span>Pinned</span>
                <small>{APP_ORDER.length} apps</small>
              </div>
              <div className="start__pinned">
                {APP_ORDER.map((appId, index) => {
                  const app = APPS[appId];
                  const active = activeIndex === index;
                  return (
                    <button
                      key={appId}
                      type="button"
                      className={`start-card ${active ? 'is-active' : ''}`}
                      onClick={() => openApp(appId)}
                      onMouseEnter={() => setActiveIndex(index)}
                      data-testid={`start-app-${appId}`}
                    >
                      <AppIcon appId={appId} size={42} />
                      <span className="start-card__name">{app.name}</span>
                      <span className="start-card__desc">{app.description}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            {recentFiles.length > 0 && (
              <section className="start__section" aria-label="Recent files">
                <div className="start__section-head">
                  <span>Recent files</span>
                  <small>Updated in FoundyOS</small>
                </div>
                <div className="start__recent">
                  {recentFiles.map((node, fileIndex) => {
                    const index = APP_ORDER.length + fileIndex;
                    const active = activeIndex === index;
                    return (
                      <button
                        key={node.id}
                        type="button"
                        className={`start-recent ${active ? 'is-active' : ''}`}
                        onClick={() => openFileNode(node)}
                        onMouseEnter={() => setActiveIndex(index)}
                        data-testid={`start-file-${node.id}`}
                      >
                        <span className="start__file-tile start__file-tile--file" aria-hidden="true">
                          <FileText size={17} />
                        </span>
                        <span className="start-recent__text">
                          <strong>{node.name}</strong>
                          <small>{getNodePath(fs, node.id)}</small>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}
          </>
        )}
      </div>

      <footer className="start__footer">
        <span className="start__footer-user">
          <BrandMark size={22} />
          <span>FoundyOS 1.0</span>
          <span className="start__footer-dot" aria-hidden="true">
            ·
          </span>
          <span className="start__footer-muted">Local workspace</span>
        </span>
        <span className="start__footer-hint">
          <kbd>Ctrl</kbd>
          <kbd>K</kbd>
          <span>to toggle</span>
        </span>
      </footer>
    </div>
  );
}
