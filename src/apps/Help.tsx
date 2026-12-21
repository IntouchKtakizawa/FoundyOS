import { BookOpen, ExternalLink, LifeBuoy, Search, Sparkles } from 'lucide-react';
import { useMemo, useState } from 'react';
import { APP_ORDER, APPS } from '../config/apps';
import { SHORTCUTS } from '../lib/shortcuts';
import { useOS } from '../store/useOS';
import { AppIcon } from '../components/AppIcon';
import type { AppId } from '../types';

interface Topic {
  id: string;
  title: string;
  summary: string;
  icon: typeof BookOpen;
  paragraphs: string[];
  steps?: string[];
  action?: { label: string; appId?: AppId; section?: string };
}

const TOPICS: Topic[] = [
  {
    id: 'getting-started',
    title: 'Getting started',
    summary: 'Open apps, move windows and find your way around.',
    icon: Sparkles,
    paragraphs: [
      'FoundyOS is a complete desktop that runs in your browser. Nothing is uploaded: your files, notes, drawings and settings stay in this browser profile on this device.',
      'Open the Start menu from the FoundyOS mark in the top bar or with Ctrl/Cmd + K. Search for apps, files and folders from the same box.',
    ],
    steps: [
      'Double-click a desktop icon to open it, or drag icons onto each other to rearrange them.',
      'Drag a window by its title bar. Snap it to the left, right or corners by dropping it near the edge of the workspace.',
      'Right-click the desktop for quick actions, or right-click a dock icon to show, hide or reorder it.',
    ],
  },
  {
    id: 'keyboard',
    title: 'Keyboard shortcuts',
    summary: 'Drive the shell without a mouse.',
    icon: LifeBuoy,
    paragraphs: ['These shortcuts work anywhere in the desktop unless an app captures the key first.'],
  },
  {
    id: 'files',
    title: 'Files, storage and the Recycle Bin',
    summary: 'Large uploads, previews, backups and safe deletion.',
    icon: BookOpen,
    paragraphs: [
      'Files shows your folders on the left. Use the toolbar to upload files or whole folders, create items, sort and filter, and switch between grid and list views.',
      'Deleted items go to the Recycle Bin instead of disappearing. Restore them to their original folder or delete them permanently from there.',
      'Small text files are stored with your filesystem in localStorage. Images, audio, video and other binary or large files keep their bytes in IndexedDB.',
    ],
    steps: [
      'Select several items with Ctrl/Cmd-click or Shift-click, then copy, cut, duplicate or delete them together.',
      'Drag files onto folders to move them, or use the right-click menu for Open with, Rename, Properties and more.',
      'Settings → Backup & recovery exports everything — including binary files — as one JSON file.',
    ],
    action: { label: 'Open Files', appId: 'files' },
  },
  {
    id: 'terminal',
    title: 'Using the Terminal',
    summary: 'foundysh supports pipes, variables, aliases and more.',
    icon: BookOpen,
    paragraphs: [
      'Terminal works on the same virtual filesystem as Files. Try help to see every command.',
      'New in 1.1: cp, mv, find, grep, head, tail, wc, history, alias, unalias, export and env. Press Tab to complete commands and file names.',
    ],
    steps: [
      'echo "hello world" > note.txt',
      'cat note.txt | grep hello | wc -w',
      'alias ll="ls -la" then run ll',
      'export PROJECT=FoundyOS then echo $PROJECT',
    ],
    action: { label: 'Open Terminal', appId: 'terminal' },
  },
  {
    id: 'apps',
    title: 'Built-in apps',
    summary: 'Ten new native apps join the original seven.',
    icon: BookOpen,
    paragraphs: [
      'Foundy Notes keeps rich-text notes with folders and autosave. Foundy Code edits project files with tabs and syntax highlighting. Foundy Paint draws on layered canvases and saves PNGs straight into Pictures.',
      'Foundy Media plays local audio and video. Foundy Photos browses images and can set one as your wallpaper. Foundy Calendar, Tasks and Clock keep you organised with local reminders.',
      'Foundy Store restores apps you removed from your dock, and Foundy Help is this guide. All apps work offline.',
    ],
  },
  {
    id: 'install',
    title: 'Install as an app & work offline',
    summary: 'Add FoundyOS to your desktop or home screen.',
    icon: ExternalLink,
    paragraphs: [
      'FoundyOS is a Progressive Web App. A service worker caches the interface so it opens without a connection after the first successful visit.',
      'Your files and settings are not stored inside the cache: they live in browser storage and survive app updates.',
    ],
    steps: [
      'Chrome or Edge on desktop: click the install icon in the address bar, or open the browser menu and choose “Install FoundyOS…”.',
      'Safari on macOS: choose File → Add to Dock. On iPhone or iPad: Share → Add to Home Screen.',
      'Firefox on desktop: FoundyOS works offline in the tab; install support depends on your Firefox version and platform.',
      'After updates, reload once when the “Update ready” prompt appears. Your data is kept.',
    ],
  },
  {
    id: 'privacy',
    title: 'Privacy and accessibility',
    summary: 'Local-first data and inclusive controls.',
    icon: LifeBuoy,
    paragraphs: [
      'No analytics, accounts or third-party network requests are used. Privacy settings describe exactly what is stored in this browser.',
      'Accessibility settings cover reduced motion, high contrast, larger text and reduced transparency. Every menu, dialog and window control is reachable by keyboard.',
      'Settings → Storage lets you inspect usage and clear FoundyOS data. Clearing is permanent, so export a backup first.',
    ],
    action: { label: 'Open Settings', appId: 'settings', section: 'accessibility' },
  },
];

export function Help() {
  const [query, setQuery] = useState('');
  const [activeId, setActiveId] = useState('getting-started');
  const needle = query.trim().toLowerCase();

  const topics = useMemo(
    () => TOPICS.filter((topic) => !needle || `${topic.title} ${topic.summary} ${topic.paragraphs.join(' ')} ${(topic.steps ?? []).join(' ')}`.toLowerCase().includes(needle)),
    [needle],
  );
  const active = TOPICS.find((topic) => topic.id === activeId) ?? TOPICS[0];

  const runAction = (action: NonNullable<Topic['action']>) => {
    const os = useOS.getState();
    if (action.appId && action.section) {
      os.openApp(action.appId, { launch: { kind: 'settings', section: action.section, requestId: Date.now() } });
    } else if (action.appId) {
      os.openApp(action.appId);
    }
  };

  return (
    <div className="help-app app-surface" data-testid="help-app">
      <aside className="help__sidebar">
        <div className="help__brand"><BookOpen size={18} /><div><strong>Foundy Help</strong><small>FoundyOS 1.1 guide</small></div></div>
        <label className="app-search">
          <Search size={14} aria-hidden="true" />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search help" aria-label="Search help" data-testid="help-search" />
        </label>
        <nav className="help__topics" aria-label="Help topics">
          {topics.length === 0 && <p className="app-empty">No topics match. Try “files”, “backup” or “keyboard”.</p>}
          {topics.map((topic) => {
            const Icon = topic.icon;
            return (
              <button key={topic.id} type="button" className={`help__topic ${active.id === topic.id ? 'is-active' : ''}`} onClick={() => setActiveId(topic.id)} data-testid={`help-topic-${topic.id}`}>
                <Icon size={16} />
                <span><strong>{topic.title}</strong><small>{topic.summary}</small></span>
              </button>
            );
          })}
        </nav>
        <div className="help__apps">
          <h4>Apps in this build</h4>
          <div className="help__app-grid">
            {APP_ORDER.map((id) => (
              <button key={id} type="button" className="help__app-link" onClick={() => useOS.getState().openApp(id)} title={`Open ${APPS[id].name}`}>
                <AppIcon appId={id} size={24} />
                <span className="sr-only">{APPS[id].name}</span>
              </button>
            ))}
          </div>
        </div>
      </aside>

      <article className="help__content" data-testid="help-content">
        {topics.length === 0 ? (
          <div className="app-empty app-empty--center"><Search size={32} /><h3>Nothing found</h3><p>Clear the search to browse all help topics.</p></div>
        ) : (
          <>
            <header>
              <span className="help__kicker">FoundyOS Guide</span>
              <h2>{active.title}</h2>
              <p>{active.summary}</p>
            </header>
            {active.paragraphs.map((paragraph) => <p key={paragraph.slice(0, 32)}>{paragraph}</p>)}
            {active.id === 'keyboard' ? (
              <table className="help__shortcuts" data-testid="help-shortcuts">
                <thead><tr><th>Shortcut</th><th>Action</th></tr></thead>
                <tbody>
                  {SHORTCUTS.map((item) => (
                    <tr key={item.action}><td><kbd>{item.keys}</kbd></td><td>{item.action}</td></tr>
                  ))}
                </tbody>
              </table>
            ) : active.steps ? (
              <ol className="help__steps">
                {active.steps.map((step) => <li key={step}>{step}</li>)}
              </ol>
            ) : null}
            {active.action && (
              <button type="button" className="primary-button" onClick={() => runAction(active.action!)} data-testid="help-action">
                {active.action.label}
              </button>
            )}
            <footer className="help__footer">
              <span>Everything here is local to your browser. No account required.</span>
            </footer>
          </>
        )}
      </article>
    </div>
  );
}
