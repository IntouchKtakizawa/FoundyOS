import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronRight,
  Download,
  File,
  FileCode,
  FileImage,
  FilePlus,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Home,
  Image as ImageIcon,
  LayoutGrid,
  List,
  Music2,
  Pencil,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent, MouseEvent as ReactMouseEvent } from 'react';
import { useOS } from '../store/useOS';
import type { FSNode } from '../types';
import {
  FileSystemError,
  HOME_PATH,
  findChild,
  getChildren,
  getNodeByPath,
  getNodePath,
} from '../lib/vfs';

type ViewMode = 'grid' | 'list';

type DialogState =
  | { kind: 'new-folder'; parentId: string }
  | { kind: 'new-file'; parentId: string }
  | { kind: 'rename'; nodeId: string }
  | { kind: 'delete'; nodeId: string }
  | null;

interface Place {
  label: string;
  path: string;
  icon: LucideIcon;
}

const PLACES: Place[] = [
  { label: 'Home', path: HOME_PATH, icon: Home },
  { label: 'Desktop', path: `${HOME_PATH}/Desktop`, icon: FolderOpen },
  { label: 'Documents', path: `${HOME_PATH}/Documents`, icon: FileText },
  { label: 'Downloads', path: `${HOME_PATH}/Downloads`, icon: Download },
  { label: 'Pictures', path: `${HOME_PATH}/Pictures`, icon: ImageIcon },
  { label: 'Projects', path: `${HOME_PATH}/Projects`, icon: FileCode },
  { label: 'Music', path: `${HOME_PATH}/Music`, icon: Music2 },
];

const CODE_EXTENSIONS = new Set(['js', 'jsx', 'ts', 'tsx', 'json', 'html', 'css', 'py', 'sh', 'md']);
const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp']);

function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
}

function visualFor(node: FSNode): { icon: LucideIcon; tone: string } {
  if (node.type === 'folder') return { icon: Folder, tone: 'folder' };
  const ext = extensionOf(node.name);
  if (ext === 'md' || ext === 'txt' || ext === 'rtf') return { icon: FileText, tone: 'text' };
  if (CODE_EXTENSIONS.has(ext)) return { icon: FileCode, tone: 'code' };
  if (IMAGE_EXTENSIONS.has(ext)) return { icon: FileImage, tone: 'image' };
  return { icon: File, tone: 'generic' };
}

function kindLabel(node: FSNode): string {
  if (node.type === 'folder') return 'Folder';
  const ext = extensionOf(node.name);
  if (!ext) return 'File';
  if (ext === 'md') return 'Markdown';
  if (ext === 'txt') return 'Text document';
  return `${ext.toUpperCase()} file`;
}

const dateFormatter = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});

function formatModified(time: number): string {
  try {
    return dateFormatter.format(new Date(time));
  } catch {
    return 'Unknown';
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong.';
}

export function FileManager() {
  const fs = useOS((state) => state.fs);
  const launchData = useOS(
    (state) => state.windows.find((window) => window.appId === 'files')?.launchData ?? null,
  );
  const launchRequestId = launchData?.kind === 'files' ? launchData.requestId : null;
  const launchFolderId = launchData?.kind === 'files' ? launchData.folderId : undefined;

  const resolveInitialFolder = useCallback((): string => {
    const currentFs = useOS.getState().fs;
    if (launchFolderId) {
      const node = currentFs.nodes[launchFolderId];
      if (node?.type === 'folder') return node.id;
      if (node?.type === 'file' && node.parentId) return node.parentId;
    }
    const home = getNodeByPath(currentFs, HOME_PATH);
    return home?.type === 'folder' ? home.id : currentFs.rootId;
  }, [launchFolderId]);

  const [currentId, setCurrentId] = useState(resolveInitialFolder);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [history, setHistory] = useState<string[]>(() => [resolveInitialFolder()]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const [view, setView] = useState<ViewMode>('grid');
  const [search, setSearch] = useState('');
  const [dialog, setDialog] = useState<DialogState>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; nodeId: string } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const lastLaunchRequest = useRef<number | null>(launchRequestId);
  const rootRef = useRef<HTMLDivElement>(null);
  const toastTimer = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2400);
  }, []);

  useEffect(
    () => () => {
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    },
    [],
  );

  const navigateTo = useCallback(
    (folderId: string, options: { record?: boolean } = {}) => {
      const nextFs = useOS.getState().fs;
      const target = nextFs.nodes[folderId];
      if (!target || target.type !== 'folder') return;
      setCurrentId(folderId);
      setSelectedId(null);
      setSearch('');
      setContextMenu(null);
      if (options.record !== false) {
        setHistory((previous) => {
          const base = previous.slice(0, historyIndex + 1);
          if (base[base.length - 1] === folderId) return base;
          return [...base, folderId];
        });
        setHistoryIndex((index) => {
          const base = history.slice(0, index + 1);
          if (base[base.length - 1] === folderId) return index;
          return index + 1;
        });
      }
    },
    [history, historyIndex],
  );

  // If the current folder disappears (for example, removed from Terminal), recover gracefully.
  useEffect(() => {
    const node = fs.nodes[currentId];
    if (node && node.type === 'folder') return;
    const home = getNodeByPath(fs, HOME_PATH);
    const fallback = home?.type === 'folder' ? home.id : fs.rootId;
    setCurrentId(fallback);
    setSelectedId(null);
    setHistory([fallback]);
    setHistoryIndex(0);
  }, [fs, currentId]);

  // React to "Open" requests from the desktop, Start menu, or another app.
  useEffect(() => {
    if (launchRequestId === null || launchRequestId === lastLaunchRequest.current) return;
    lastLaunchRequest.current = launchRequestId;
    if (!launchFolderId) return;
    const node = useOS.getState().fs.nodes[launchFolderId];
    if (!node) return;
    if (node.type === 'folder') {
      navigateTo(node.id);
    } else if (node.parentId) {
      navigateTo(node.parentId);
      setSelectedId(node.id);
    }
  }, [launchRequestId, launchFolderId, navigateTo]);

  const currentNode = fs.nodes[currentId]?.type === 'folder' ? fs.nodes[currentId] : fs.nodes[fs.rootId];
  const selectedNode = selectedId ? fs.nodes[selectedId] : undefined;

  const allChildren = useMemo(() => getChildren(fs, currentNode.id), [fs, currentNode.id]);
  const visibleChildren = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return allChildren;
    return allChildren.filter((node) => node.name.toLowerCase().includes(query));
  }, [allChildren, search]);

  const breadcrumbs = useMemo(() => {
    const crumbs: FSNode[] = [];
    let cursor: FSNode | undefined = currentNode;
    while (cursor) {
      crumbs.unshift(cursor);
      cursor = cursor.parentId ? fs.nodes[cursor.parentId] : undefined;
    }
    return crumbs;
  }, [fs, currentNode]);

  const places = useMemo(
    () =>
      PLACES.map((place) => {
        const node = getNodeByPath(fs, place.path);
        return { ...place, node: node?.type === 'folder' ? node : undefined };
      }),
    [fs],
  );

  const stats = useMemo(() => {
    const nodes = Object.values(fs.nodes);
    return {
      files: nodes.filter((node) => node.type === 'file').length,
      folders: nodes.filter((node) => node.type === 'folder').length - 1,
    };
  }, [fs]);

  const canGoBack = historyIndex > 0;
  const canGoForward = historyIndex < history.length - 1;
  const parentNode = currentNode.parentId ? fs.nodes[currentNode.parentId] : undefined;
  const canGoUp = Boolean(parentNode);

  const goBack = () => {
    if (!canGoBack) return;
    const index = historyIndex - 1;
    const id = history[index];
    if (!fs.nodes[id]) {
      setHistoryIndex(index);
      return;
    }
    setHistoryIndex(index);
    setCurrentId(id);
    setSelectedId(null);
    setSearch('');
    setContextMenu(null);
  };

  const goForward = () => {
    if (!canGoForward) return;
    const index = historyIndex + 1;
    const id = history[index];
    if (!fs.nodes[id]) {
      setHistoryIndex(index);
      return;
    }
    setHistoryIndex(index);
    setCurrentId(id);
    setSelectedId(null);
    setSearch('');
    setContextMenu(null);
  };

  const goUp = () => {
    if (parentNode?.type === 'folder') navigateTo(parentNode.id);
  };

  const openNode = useCallback(
    (node: FSNode) => {
      setContextMenu(null);
      if (node.type === 'folder') {
        navigateTo(node.id);
      } else {
        useOS.getState().openFileInEditor(node.id);
      }
    },
    [navigateTo],
  );

  const openDialog = (next: DialogState) => {
    setDialogError(null);
    setContextMenu(null);
    setDialog(next);
  };

  const submitNameDialog = (rawName: string) => {
    if (!dialog) return;
    const name = rawName.trim();
    try {
      if (dialog.kind === 'new-folder') {
        const node = useOS.getState().fsCreateFolder(dialog.parentId, name);
        setSelectedId(node.id);
        setDialog(null);
        showToast(`Created folder "${node.name}"`);
        useOS.getState().notify({
          title: 'Folder created',
          body: `"${node.name}" was created in ${getNodePath(useOS.getState().fs, node.parentId ?? fs.rootId)}.`,
          appId: 'files',
        });
      } else if (dialog.kind === 'new-file') {
        const node = useOS.getState().fsCreateFile(dialog.parentId, name, '');
        setSelectedId(node.id);
        setDialog(null);
        showToast(`Created "${node.name}"`);
        useOS.getState().notify({
          title: 'File created',
          body: `"${node.name}" is ready to edit.`,
          appId: 'files',
        });
        useOS.getState().openFileInEditor(node.id);
      } else if (dialog.kind === 'rename') {
        const node = useOS.getState().fs.nodes[dialog.nodeId];
        if (!node) throw new FileSystemError('That item no longer exists.');
        useOS.getState().fsRenameNode(dialog.nodeId, name);
        const updated = useOS.getState().fs.nodes[dialog.nodeId];
        setDialog(null);
        showToast(`Renamed to "${updated?.name ?? name}"`);
        useOS.getState().notify({
          title: 'Item renamed',
          body: `"${node.name}" is now called "${updated?.name ?? name}".`,
          appId: 'files',
        });
      }
    } catch (error) {
      setDialogError(errorMessage(error));
    }
  };

  const confirmDelete = () => {
    if (!dialog || dialog.kind !== 'delete') return;
    const node = useOS.getState().fs.nodes[dialog.nodeId];
    if (!node) {
      setDialog(null);
      showToast('That item was already removed.');
      return;
    }
    try {
      useOS.getState().fsDeleteNode(dialog.nodeId);
      if (selectedId === dialog.nodeId) setSelectedId(null);
      setDialog(null);
      showToast(`Deleted "${node.name}"`);
      useOS.getState().notify({
        title: 'Item deleted',
        body: `"${node.name}" was removed from the virtual filesystem.`,
        appId: 'files',
      });
    } catch (error) {
      setDialogError(errorMessage(error));
    }
  };

  const openContextMenu = (event: ReactMouseEvent, nodeId: string) => {
    event.preventDefault();
    event.stopPropagation();
    setSelectedId(nodeId);
    const bounds = rootRef.current?.getBoundingClientRect();
    const menuWidth = 190;
    const menuHeight = 196;
    const x = bounds ? Math.min(event.clientX - bounds.left, bounds.width - menuWidth - 8) : 12;
    const y = bounds ? Math.min(event.clientY - bounds.top, bounds.height - menuHeight - 8) : 12;
    setContextMenu({ x: Math.max(8, x), y: Math.max(8, y), nodeId });
  };

  const handleCardKeyDown = (event: KeyboardEvent<HTMLButtonElement>, node: FSNode) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      openNode(node);
    }
  };

  const clearSearch = () => setSearch('');

  return (
    <div
      className="files"
      data-testid="files-app"
      ref={rootRef}
      onClick={() => setContextMenu(null)}
      onContextMenu={(event) => {
        if (!(event.target as HTMLElement).closest('.file-card, .file-row')) {
          event.preventDefault();
          setContextMenu(null);
        }
      }}
    >
      <div className="files__sidebar">
        <div className="files__sidebar-title">Places</div>
        <nav className="files__places" aria-label="Quick places">
          {places.map((place) => {
            const Icon = place.icon;
            const active = place.node?.id === currentNode.id;
            return (
              <button
                key={place.label}
                type="button"
                className={`files__place ${active ? 'is-active' : ''}`}
                disabled={!place.node}
                aria-current={active ? 'page' : undefined}
                onClick={() => place.node && navigateTo(place.node.id)}
                data-testid={`files-place-${place.label.toLowerCase()}`}
              >
                <Icon size={17} strokeWidth={1.9} />
                <span>{place.label}</span>
              </button>
            );
          })}
        </nav>
        <div className="files__sidebar-divider" />
        <button
          type="button"
          className={`files__place ${currentNode.id === fs.rootId ? 'is-active' : ''}`}
          onClick={() => navigateTo(fs.rootId)}
        >
          <HardDrive size={17} strokeWidth={1.9} />
          <span>System</span>
        </button>
        <div className="files__storage-card">
          <div className="files__storage-title">Local storage</div>
          <div className="files__storage-stats">
            {stats.files} file{stats.files === 1 ? '' : 's'} · {stats.folders} folder{stats.folders === 1 ? '' : 's'}
          </div>
          <p>Everything stays in this browser.</p>
        </div>
      </div>

      <div className="files__main">
        <div className="files__toolbar">
          <div className="files__nav-buttons">
            <button
              type="button"
              className="icon-button"
              onClick={goBack}
              disabled={!canGoBack}
              aria-label="Back"
              title="Back"
              data-testid="files-back"
            >
              <ArrowLeft size={18} />
            </button>
            <button
              type="button"
              className="icon-button"
              onClick={goForward}
              disabled={!canGoForward}
              aria-label="Forward"
              title="Forward"
              data-testid="files-forward"
            >
              <ArrowRight size={18} />
            </button>
            <button
              type="button"
              className="icon-button"
              onClick={goUp}
              disabled={!canGoUp}
              aria-label="Up one folder"
              title="Up one folder"
              data-testid="files-up"
            >
              <ArrowUp size={18} />
            </button>
          </div>

          <nav className="files__breadcrumbs" aria-label="Current folder">
            {breadcrumbs.map((crumb, index) => {
              const isLast = index === breadcrumbs.length - 1;
              return (
                <span className="files__crumb-wrap" key={crumb.id}>
                  {index > 0 && <ChevronRight size={14} className="files__crumb-sep" aria-hidden="true" />}
                  <button
                    type="button"
                    className={`files__crumb ${isLast ? 'is-current' : ''}`}
                    onClick={() => navigateTo(crumb.id)}
                    aria-current={isLast ? 'location' : undefined}
                    aria-label={index === 0 ? 'FoundyOS drive' : undefined}
                    title={index === 0 ? 'FoundyOS drive' : crumb.name}
                    disabled={isLast}
                  >
                    {index === 0 ? (
                      <HardDrive size={14} aria-hidden="true" />
                    ) : (
                      crumb.name
                    )}
                  </button>
                </span>
              );
            })}
          </nav>

          <div className="files__toolbar-actions">
            <label className="files__search">
              <Search size={15} aria-hidden="true" />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search this folder"
                aria-label="Search this folder"
                data-testid="files-search"
              />
              {search && (
                <button type="button" className="files__search-clear" onClick={clearSearch} aria-label="Clear search">
                  <X size={13} />
                </button>
              )}
            </label>
            <button
              type="button"
              className="soft-button"
              onClick={() => openDialog({ kind: 'new-folder', parentId: currentNode.id })}
              data-testid="files-new-folder"
            >
              <FolderPlus size={16} aria-hidden="true" />
              <span>New folder</span>
            </button>
            <button
              type="button"
              className="soft-button"
              onClick={() => openDialog({ kind: 'new-file', parentId: currentNode.id })}
              data-testid="files-new-file"
            >
              <FilePlus size={16} aria-hidden="true" />
              <span>New file</span>
            </button>
            <div className="files__view-toggle" role="group" aria-label="View mode">
              <button
                type="button"
                className={view === 'grid' ? 'is-active' : ''}
                onClick={() => setView('grid')}
                aria-label="Grid view"
                aria-pressed={view === 'grid'}
                title="Grid view"
              >
                <LayoutGrid size={16} />
              </button>
              <button
                type="button"
                className={view === 'list' ? 'is-active' : ''}
                onClick={() => setView('list')}
                aria-label="List view"
                aria-pressed={view === 'list'}
                title="List view"
              >
                <List size={17} />
              </button>
            </div>
          </div>
        </div>

        {selectedNode && (
          <div className="files__selection-bar" data-testid="files-selection-bar">
            <span className="files__selection-name" title={selectedNode.name}>
              Selected: <strong>{selectedNode.name}</strong>
            </span>
            <div className="files__selection-actions">
              <button
                type="button"
                className="soft-button soft-button--accent"
                onClick={() => openNode(selectedNode)}
                data-testid="files-action-open"
              >
                {selectedNode.type === 'folder' ? <FolderOpen size={15} /> : <FileText size={15} />}
                <span>Open</span>
              </button>
              <button
                type="button"
                className="soft-button"
                onClick={() => openDialog({ kind: 'rename', nodeId: selectedNode.id })}
                data-testid="files-action-rename"
              >
                <Pencil size={15} />
                <span>Rename</span>
              </button>
              <button
                type="button"
                className="soft-button soft-button--danger"
                onClick={() => openDialog({ kind: 'delete', nodeId: selectedNode.id })}
                data-testid="files-action-delete"
              >
                <Trash2 size={15} />
                <span>Delete</span>
              </button>
            </div>
          </div>
        )}

        <div
          className={`files__content ${view === 'grid' ? 'is-grid' : 'is-list'}`}
          role="listbox"
          aria-label={`Contents of ${currentNode.name === '/' ? 'FoundyOS' : currentNode.name}`}
          data-testid="files-content"
        >
          {visibleChildren.length === 0 ? (
            <div className="files__empty">
              <div className="files__empty-art" aria-hidden="true">
                {search ? <Search size={34} /> : <FolderOpen size={38} />}
              </div>
              <h3>{search ? `No matches for "${search}"` : 'This folder is empty'}</h3>
              <p>
                {search
                  ? 'Try a different name, or clear the search to see everything here.'
                  : 'Create a folder or a text file to start organizing your workspace.'}
              </p>
              {search ? (
                <button type="button" className="soft-button" onClick={clearSearch}>
                  Clear search
                </button>
              ) : (
                <button
                  type="button"
                  className="soft-button soft-button--accent"
                  onClick={() => openDialog({ kind: 'new-folder', parentId: currentNode.id })}
                >
                  <FolderPlus size={16} />
                  New folder
                </button>
              )}
            </div>
          ) : view === 'grid' ? (
            <div className="files__grid">
              {visibleChildren.map((node) => {
                const visual = visualFor(node);
                const Icon = visual.icon;
                const selected = selectedId === node.id;
                return (
                  <button
                    key={node.id}
                    type="button"
                    className={`file-card ${selected ? 'is-selected' : ''}`}
                    role="option"
                    aria-selected={selected}
                    onClick={(event) => {
                      event.stopPropagation();
                      setSelectedId(node.id);
                      setContextMenu(null);
                    }}
                    onDoubleClick={() => openNode(node)}
                    onKeyDown={(event) => handleCardKeyDown(event, node)}
                    onContextMenu={(event) => openContextMenu(event, node.id)}
                    data-testid={`file-item-${node.name}`}
                    title="Double-click to open"
                  >
                    <span className={`file-card__icon file-card__icon--${visual.tone}`} aria-hidden="true">
                      <Icon size={34} strokeWidth={1.7} />
                    </span>
                    <span className="file-card__name">{node.name}</span>
                    <span className="file-card__meta">{kindLabel(node)}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="files__list">
              <div className="file-row file-row--header" aria-hidden="true">
                <span>Name</span>
                <span>Type</span>
                <span>Modified</span>
              </div>
              {visibleChildren.map((node) => {
                const visual = visualFor(node);
                const Icon = visual.icon;
                const selected = selectedId === node.id;
                return (
                  <div
                    key={node.id}
                    className={`file-row ${selected ? 'is-selected' : ''}`}
                    role="option"
                    aria-selected={selected}
                    onClick={(event) => {
                      event.stopPropagation();
                      setSelectedId(node.id);
                      setContextMenu(null);
                    }}
                    onContextMenu={(event) => openContextMenu(event, node.id)}
                    data-testid={`file-row-${node.name}`}
                  >
                    <button
                      type="button"
                      className="file-row__main"
                      onDoubleClick={() => openNode(node)}
                      onKeyDown={(event) => handleCardKeyDown(event as KeyboardEvent<HTMLButtonElement>, node)}
                      title="Double-click to open"
                    >
                      <span className={`file-row__icon file-card__icon--${visual.tone}`} aria-hidden="true">
                        <Icon size={19} strokeWidth={1.8} />
                      </span>
                      <span className="file-row__name">{node.name}</span>
                    </button>
                    <span className="file-row__type">{kindLabel(node)}</span>
                    <span className="file-row__date">{formatModified(node.updatedAt)}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="files__status">
          <span>
            {visibleChildren.length} item{visibleChildren.length === 1 ? '' : 's'}
            {search && ` · filtered from ${allChildren.length}`}
          </span>
          <span className="files__status-path" title={getNodePath(fs, currentNode.id)}>
            {getNodePath(fs, currentNode.id)}
          </span>
        </div>
      </div>

      {contextMenu && fs.nodes[contextMenu.nodeId] && (
        <div
          className="context-menu files__context-menu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          role="menu"
          onClick={(event) => event.stopPropagation()}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => openNode(fs.nodes[contextMenu.nodeId])}
          >
            <FolderOpen size={15} /> Open
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => openDialog({ kind: 'rename', nodeId: contextMenu.nodeId })}
          >
            <Pencil size={15} /> Rename
          </button>
          <div className="context-menu__divider" />
          <button
            type="button"
            role="menuitem"
            className="is-danger"
            onClick={() => openDialog({ kind: 'delete', nodeId: contextMenu.nodeId })}
          >
            <Trash2 size={15} /> Delete
          </button>
        </div>
      )}

      {toast && (
        <div className="files__toast" role="status">
          {toast}
        </div>
      )}

      {dialog && (
        <div
          className="dialog-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setDialog(null);
              setDialogError(null);
            }
          }}
        >
          {dialog.kind === 'delete' ? (
            <div className="dialog" role="alertdialog" aria-modal="true" aria-labelledby="files-delete-title">
              <div className="dialog__icon dialog__icon--danger">
                <Trash2 size={22} />
              </div>
              <h3 id="files-delete-title">Delete “{fs.nodes[dialog.nodeId]?.name ?? 'item'}”?</h3>
              <p>
                {fs.nodes[dialog.nodeId]?.type === 'folder'
                  ? 'This folder and everything inside it will be permanently removed from FoundyOS.'
                  : 'This file will be permanently removed from FoundyOS.'}{' '}
                You cannot undo this action from the app.
              </p>
              {dialogError && <div className="dialog__error">{dialogError}</div>}
              <div className="dialog__actions">
                <button
                  type="button"
                  className="soft-button"
                  onClick={() => {
                    setDialog(null);
                    setDialogError(null);
                  }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="primary-button primary-button--danger"
                  onClick={confirmDelete}
                  data-testid="files-delete-confirm"
                >
                  Delete
                </button>
              </div>
            </div>
          ) : (
            <NameDialog
              key={`${dialog.kind}-${'nodeId' in dialog ? dialog.nodeId : dialog.parentId}`}
              title={
                dialog.kind === 'new-folder'
                  ? 'New folder'
                  : dialog.kind === 'new-file'
                    ? 'New text file'
                    : 'Rename item'
              }
              description={
                dialog.kind === 'new-folder'
                  ? 'Give your folder a clear name.'
                  : dialog.kind === 'new-file'
                    ? 'The new file opens in Text Editor so you can start writing.'
                    : 'Choose a new name for this item.'
              }
              initialValue={
                dialog.kind === 'rename' ? (fs.nodes[dialog.nodeId]?.name ?? '') : ''
              }
              placeholder={dialog.kind === 'new-folder' ? 'e.g. Project notes' : 'e.g. notes.txt'}
              submitLabel={
                dialog.kind === 'new-folder' ? 'Create folder' : dialog.kind === 'new-file' ? 'Create & open' : 'Rename'
              }
              error={dialogError}
              onCancel={() => {
                setDialog(null);
                setDialogError(null);
              }}
              onSubmit={submitNameDialog}
            />
          )}
        </div>
      )}
    </div>
  );
}

interface NameDialogProps {
  title: string;
  description: string;
  initialValue: string;
  placeholder: string;
  submitLabel: string;
  error: string | null;
  onCancel: () => void;
  onSubmit: (value: string) => void;
}

function NameDialog({
  title,
  description,
  initialValue,
  placeholder,
  submitLabel,
  error,
  onCancel,
  onSubmit,
}: NameDialogProps) {
  const [value, setValue] = useState(initialValue);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 30);
    return () => window.clearTimeout(timer);
  }, []);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit(value);
  };

  return (
    <form className="dialog" role="dialog" aria-modal="true" aria-labelledby="files-name-title" onSubmit={submit}>
      <div className="dialog__icon">
        {title === 'Rename item' ? <Pencil size={21} /> : <FolderPlus size={21} />}
      </div>
      <h3 id="files-name-title">{title}</h3>
      <p>{description}</p>
      <label className="dialog__field">
        <span>Name</span>
        <input
          ref={inputRef}
          type="text"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder={placeholder}
          maxLength={80}
          autoComplete="off"
          spellCheck={false}
          aria-invalid={Boolean(error)}
          data-testid="files-dialog-input"
        />
      </label>
      {error && (
        <div className="dialog__error" role="alert">
          {error}
        </div>
      )}
      <div className="dialog__actions">
        <button type="button" className="soft-button" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="primary-button" data-testid="files-dialog-submit">
          {submitLabel}
        </button>
      </div>
    </form>
  );
}

// Keep the imported helper referenced for tree-shaking clarity in tests that import FileManager.
export { findChild };
