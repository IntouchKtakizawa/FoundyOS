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
  Info,
  LayoutGrid,
  List,
  Menu,
  Music2,
  Pencil,
  RotateCcw,
  Search,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent, MouseEvent as ReactMouseEvent } from 'react';
import { formatBytesSafe } from '../lib/format';
import { useOS } from '../store/useOS';
import type { FSNode } from '../types';
import {
  FileSystemError,
  HOME_PATH,
  findChild,
  getChildren,
  getNodeByPath,
  getNodePath,
  getTrashedNodes,
  isNodeTrashed,
  nodeByteSize,
  uniqueName,
} from '../lib/vfs';

type ViewMode = 'grid' | 'list';
type SortMode = 'name-asc' | 'name-desc' | 'modified-desc' | 'modified-asc' | 'size-desc';

type DialogState =
  | { kind: 'new-folder'; parentId: string }
  | { kind: 'new-file'; parentId: string }
  | { kind: 'rename'; nodeId: string }
  | { kind: 'delete'; nodeId: string }
  | { kind: 'properties'; nodeId: string }
  | { kind: 'empty-trash' }
  | { kind: 'delete-forever'; nodeId: string }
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
const IMAGE_MIME = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
const MAX_UPLOAD_BYTES = 1_200_000;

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

function isImageFile(node: FSNode): boolean {
  return node.type === 'file' && node.content.startsWith('data:image/');
}

const dateFormatter = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});

const dateTimeFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});

function formatModified(time: number): string {
  try {
    return dateFormatter.format(new Date(time));
  } catch {
    return 'Unknown';
  }
}

function formatDateTime(time: number): string {
  try {
    return dateTimeFormatter.format(new Date(time));
  } catch {
    return 'Unknown';
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong.';
}

function sortNodes(nodes: FSNode[], sort: SortMode): FSNode[] {
  const byName = (a: FSNode, b: FSNode) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true });
  return [...nodes].sort((a, b) => {
    if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
    switch (sort) {
      case 'name-desc':
        return byName(b, a);
      case 'modified-desc':
        return b.updatedAt - a.updatedAt || byName(a, b);
      case 'modified-asc':
        return a.updatedAt - b.updatedAt || byName(a, b);
      case 'size-desc':
        return nodeByteSize(b) - nodeByteSize(a) || byName(a, b);
      default:
        return byName(a, b);
    }
  });
}

function countDescendants(fs: ReturnType<typeof useOS.getState>['fs'], folderId: string): number {
  let count = 0;
  for (const node of Object.values(fs.nodes)) {
    if (node.parentId === folderId) {
      count += 1;
      if (node.type === 'folder') count += countDescendants(fs, node.id);
    }
  }
  return count;
}

function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.readAsText(file);
  });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.readAsDataURL(file);
  });
}

export function FileManager() {
  const fs = useOS((state) => state.fs);
  const favorites = useOS((state) => state.favorites);
  const launchData = useOS(
    (state) => state.windows.find((window) => window.appId === 'files')?.launchData ?? null,
  );
  const launchRequestId = launchData?.kind === 'files' ? launchData.requestId : null;
  const launchFolderId = launchData?.kind === 'files' ? launchData.folderId : undefined;

  const resolveInitialFolder = useCallback((): string => {
    const currentFs = useOS.getState().fs;
    if (launchFolderId) {
      const node = currentFs.nodes[launchFolderId];
      if (node?.type === 'folder' && !isNodeTrashed(currentFs, node.id)) return node.id;
      if (node?.type === 'file' && node.parentId) return node.parentId;
    }
    const home = getNodeByPath(currentFs, HOME_PATH);
    return home?.type === 'folder' ? home.id : currentFs.rootId;
  }, [launchFolderId]);

  const [currentId, setCurrentId] = useState(resolveInitialFolder);
  const [mode, setMode] = useState<'folder' | 'trash'>('folder');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [history, setHistory] = useState<string[]>(() => [resolveInitialFolder()]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const [view, setView] = useState<ViewMode>('grid');
  const [sort, setSort] = useState<SortMode>('name-asc');
  const [search, setSearch] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [previewNodeId, setPreviewNodeId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; nodeId: string } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const lastLaunchRequest = useRef<number | null>(launchRequestId);
  const rootRef = useRef<HTMLDivElement>(null);
  const toastTimer = useRef<number | null>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2600);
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
      if (!target || target.type !== 'folder' || isNodeTrashed(nextFs, folderId)) return;
      setMode('folder');
      setCurrentId(folderId);
      setSelectedId(null);
      setSearch('');
      setContextMenu(null);
      setSidebarOpen(false);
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

  const openTrash = useCallback(() => {
    setMode('trash');
    setSelectedId(null);
    setSearch('');
    setContextMenu(null);
    setSidebarOpen(false);
  }, []);

  // If the current folder disappears (for example, removed from Terminal), recover gracefully.
  useEffect(() => {
    const node = fs.nodes[currentId];
    if (node && node.type === 'folder' && !isNodeTrashed(fs, currentId)) return;
    const home = getNodeByPath(fs, HOME_PATH);
    const fallback = home?.type === 'folder' ? home.id : fs.rootId;
    setCurrentId(fallback);
    setSelectedId(null);
    setHistory([fallback]);
    setHistoryIndex(0);
  }, [fs, currentId]);

  // React to "Open" requests from the desktop, Command Center, or another app.
  useEffect(() => {
    if (launchRequestId === null || launchRequestId === lastLaunchRequest.current) return;
    lastLaunchRequest.current = launchRequestId;
    if (!launchFolderId) return;
    const node = useOS.getState().fs.nodes[launchFolderId];
    if (!node || isNodeTrashed(useOS.getState().fs, node.id)) return;
    if (node.type === 'folder') {
      navigateTo(node.id);
    } else if (node.parentId) {
      navigateTo(node.parentId);
      setSelectedId(node.id);
    }
  }, [launchRequestId, launchFolderId, navigateTo]);

  const currentNode =
    fs.nodes[currentId]?.type === 'folder' && !isNodeTrashed(fs, currentId) ? fs.nodes[currentId] : fs.nodes[fs.rootId];
  const selectedNode = mode === 'folder' && selectedId ? fs.nodes[selectedId] : undefined;
  const trashNodes = useMemo(() => getTrashedNodes(fs), [fs]);

  const allChildren = useMemo(() => getChildren(fs, currentNode.id), [fs, currentNode.id]);
  const visibleChildren = useMemo(() => {
    const query = search.trim().toLowerCase();
    const filtered = query ? allChildren.filter((node) => node.name.toLowerCase().includes(query)) : allChildren;
    return sortNodes(filtered, sort);
  }, [allChildren, search, sort]);

  const visibleTrash = useMemo(() => {
    const query = search.trim().toLowerCase();
    return query ? trashNodes.filter((node) => node.name.toLowerCase().includes(query)) : trashNodes;
  }, [trashNodes, search]);

  const favoriteNodes = useMemo(
    () =>
      favorites
        .map((id) => fs.nodes[id])
        .filter((node): node is FSNode => Boolean(node) && node.id !== fs.rootId && !isNodeTrashed(fs, node.id)),
    [favorites, fs],
  );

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
    const active = nodes.filter((node) => !isNodeTrashed(fs, node.id));
    return {
      files: active.filter((node) => node.type === 'file').length,
      folders: active.filter((node) => node.type === 'folder').length - 1,
      trash: trashNodes.length,
    };
  }, [fs, trashNodes]);

  const canGoBack = historyIndex > 0;
  const canGoForward = historyIndex < history.length - 1;
  const parentNode = currentNode.parentId ? fs.nodes[currentNode.parentId] : undefined;
  const canGoUp = Boolean(parentNode) && mode === 'folder';

  const goBack = () => {
    if (!canGoBack) return;
    const index = historyIndex - 1;
    const id = history[index];
    if (!fs.nodes[id]) {
      setHistoryIndex(index);
      return;
    }
    setMode('folder');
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
    setMode('folder');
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
      } else if (isImageFile(node)) {
        setPreviewNodeId(node.id);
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

  const notifyFiles = (title: string, body: string) => {
    useOS.getState().notify({ title, body, appId: 'files' });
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
        notifyFiles('Folder created', `"${node.name}" was created in ${getNodePath(useOS.getState().fs, node.parentId ?? fs.rootId)}.`);
      } else if (dialog.kind === 'new-file') {
        const node = useOS.getState().fsCreateFile(dialog.parentId, name, '');
        setSelectedId(node.id);
        setDialog(null);
        showToast(`Created "${node.name}"`);
        notifyFiles('File created', `"${node.name}" is ready to edit.`);
        useOS.getState().openFileInEditor(node.id);
      } else if (dialog.kind === 'rename') {
        const node = useOS.getState().fs.nodes[dialog.nodeId];
        if (!node) throw new FileSystemError('That item no longer exists.');
        useOS.getState().fsRenameNode(dialog.nodeId, name);
        const updated = useOS.getState().fs.nodes[dialog.nodeId];
        setDialog(null);
        showToast(`Renamed to "${updated?.name ?? name}"`);
        notifyFiles('Item renamed', `"${node.name}" is now called "${updated?.name ?? name}".`);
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
      useOS.getState().fsTrashNode(dialog.nodeId);
      if (selectedId === dialog.nodeId) setSelectedId(null);
      setDialog(null);
      showToast(`Moved "${node.name}" to Trash`);
      notifyFiles('Item deleted', `"${node.name}" was moved to the Trash. You can restore it from Trash.`);
    } catch (error) {
      setDialogError(errorMessage(error));
    }
  };

  const restoreNode = (nodeId: string) => {
    try {
      const restored = useOS.getState().fsRestoreFromTrash(nodeId);
      setContextMenu(null);
      setSelectedId(null);
      showToast(
        restored.name !== fs.nodes[nodeId]?.name
          ? `Restored as "${restored.name}" because the original name was taken`
          : `Restored "${restored.name}"`,
      );
    } catch (error) {
      showToast(errorMessage(error));
    }
  };

  const confirmDeleteForever = () => {
    if (!dialog || dialog.kind !== 'delete-forever') return;
    const node = useOS.getState().fs.nodes[dialog.nodeId];
    try {
      useOS.getState().fsDeleteTrashed(dialog.nodeId);
      setDialog(null);
      setSelectedId(null);
      showToast(`Permanently deleted "${node?.name ?? 'item'}"`);
    } catch (error) {
      setDialogError(errorMessage(error));
    }
  };

  const confirmEmptyTrash = () => {
    const removed = useOS.getState().fsEmptyTrash();
    setDialog(null);
    setSelectedId(null);
    showToast(`Trash emptied — ${removed} item${removed === 1 ? '' : 's'} permanently deleted`);
  };

  const duplicateNode = (nodeId: string) => {
    try {
      const copy = useOS.getState().fsDuplicateNode(nodeId);
      setSelectedId(copy.id);
      setContextMenu(null);
      showToast(`Duplicated as "${copy.name}"`);
    } catch (error) {
      setContextMenu(null);
      showToast(errorMessage(error));
    }
  };

  const toggleFavorite = (nodeId: string) => {
    useOS.getState().fsToggleFavorite(nodeId);
    const node = fs.nodes[nodeId];
    const wasFavorite = favorites.includes(nodeId);
    setContextMenu(null);
    showToast(wasFavorite ? `Removed "${node?.name ?? 'item'}" from favorites` : `Added "${node?.name ?? 'item'}" to favorites`);
  };

  const moveNodeInto = (sourceId: string, targetFolderId: string) => {
    if (sourceId === targetFolderId) return;
    try {
      const moved = useOS.getState().fsMoveNode(sourceId, targetFolderId);
      showToast(`Moved "${moved.name}" to "${fs.nodes[targetFolderId]?.name ?? 'folder'}"`);
    } catch (error) {
      showToast(errorMessage(error));
    }
  };

  const handleUpload = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList).slice(0, 12);
    let imported = 0;
    let firstError: string | null = null;
    for (const file of files) {
      try {
        if (file.size > MAX_UPLOAD_BYTES) {
          firstError = `"${file.name}" is larger than ${formatBytesSafe(MAX_UPLOAD_BYTES)}.`;
          continue;
        }
        let content: string;
        if (IMAGE_MIME.has(file.type)) {
          content = await readFileAsDataUrl(file);
        } else {
          content = await readFileAsText(file);
        }
        const currentFs = useOS.getState().fs;
        const safeName = file.name.trim().slice(0, 80) || 'uploaded-file.txt';
        const name = uniqueName(currentFs, currentNode.id, safeName, 'file');
        useOS.getState().fsCreateFile(currentNode.id, name, content);
        imported += 1;
      } catch (error) {
        firstError = errorMessage(error);
      }
    }
    if (imported > 0) {
      showToast(`Imported ${imported} file${imported === 1 ? '' : 's'} into ${currentNode.name === '/' ? 'System' : currentNode.name}`);
      notifyFiles('Files imported', `${imported} file${imported === 1 ? '' : 's'} added to ${getNodePath(useOS.getState().fs, currentNode.id)}.`);
    }
    if (firstError) showToast(firstError);
  };

  const downloadNode = (node: FSNode) => {
    if (node.type !== 'file' || typeof document === 'undefined' || typeof URL === 'undefined') return;
    try {
      if (node.content.startsWith('data:image/')) {
        const link = document.createElement('a');
        link.href = node.content;
        link.download = node.name;
        link.style.display = 'none';
        document.body.appendChild(link);
        link.click();
        link.remove();
        showToast(`Downloaded "${node.name}"`);
        return;
      }
      const blob = new Blob([node.content], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = node.name;
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast(`Downloaded "${node.name}"`);
    } catch {
      showToast('This browser could not start the download.');
    }
  };

  const openContextMenu = (event: ReactMouseEvent, nodeId: string) => {
    event.preventDefault();
    event.stopPropagation();
    setSelectedId(nodeId);
    const bounds = rootRef.current?.getBoundingClientRect();
    const menuWidth = 200;
    const menuHeight = 260;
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

  const menuNode = contextMenu ? fs.nodes[contextMenu.nodeId] : undefined;
  const dialogNode = dialog && 'nodeId' in dialog ? fs.nodes[dialog.nodeId] : undefined;
  const previewNode = previewNodeId ? fs.nodes[previewNodeId] : undefined;

  return (
    <div
      className="files"
      data-testid="files-app"
      data-mode={mode}
      ref={rootRef}
      onClick={() => setContextMenu(null)}
      onContextMenu={(event) => {
        if (!(event.target as HTMLElement).closest('.file-card, .file-row')) {
          event.preventDefault();
          setContextMenu(null);
        }
      }}
    >
      {sidebarOpen && <div className="files__sidebar-scrim" onClick={() => setSidebarOpen(false)} aria-hidden="true" />}
      <div className={`files__sidebar ${sidebarOpen ? 'is-open' : ''}`}>
        <div className="files__sidebar-title">Places</div>
        <nav className="files__places" aria-label="Quick places">
          {places.map((place) => {
            const Icon = place.icon;
            const active = mode === 'folder' && place.node?.id === currentNode.id;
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

        {favoriteNodes.length > 0 && (
          <>
            <div className="files__sidebar-title files__sidebar-title--sub">Favorites</div>
            <nav className="files__places" aria-label="Favorite items" data-testid="files-favorites">
              {favoriteNodes.map((node) => (
                <button
                  key={node.id}
                  type="button"
                  className={`files__place ${selectedId === node.id && mode === 'folder' ? 'is-active' : ''}`}
                  onClick={() => {
                    setSidebarOpen(false);
                    if (node.type === 'folder') navigateTo(node.id);
                    else if (node.parentId) {
                      navigateTo(node.parentId);
                      setSelectedId(node.id);
                    }
                  }}
                  data-testid={`files-favorite-${node.name}`}
                >
                  {node.type === 'folder' ? <FolderOpen size={16} strokeWidth={1.9} /> : <Star size={16} strokeWidth={1.9} />}
                  <span>{node.name}</span>
                </button>
              ))}
            </nav>
          </>
        )}

        <div className="files__sidebar-divider" />
        <button
          type="button"
          className={`files__place ${mode === 'trash' ? 'is-active' : ''}`}
          onClick={openTrash}
          aria-current={mode === 'trash' ? 'page' : undefined}
          data-testid="files-place-trash"
        >
          <Trash2 size={17} strokeWidth={1.9} />
          <span>Trash</span>
          {stats.trash > 0 && (
            <span className="files__place-count" data-testid="files-trash-count">
              {stats.trash}
            </span>
          )}
        </button>
        <button
          type="button"
          className={`files__place ${mode === 'folder' && currentNode.id === fs.rootId ? 'is-active' : ''}`}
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
          <p>{stats.trash > 0 ? `${stats.trash} item${stats.trash === 1 ? '' : 's'} in Trash.` : 'Everything stays in this browser.'}</p>
        </div>
      </div>

      <div className="files__main">
        <div className="files__toolbar">
          <div className="files__nav-buttons">
            <button
              type="button"
              className="icon-button files__places-toggle"
              onClick={() => setSidebarOpen((open) => !open)}
              aria-label="Show places"
              aria-expanded={sidebarOpen}
              data-testid="files-places-toggle"
            >
              <Menu size={18} />
            </button>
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
            {mode === 'trash' ? (
              <span className="files__crumb-wrap">
                <button type="button" className="files__crumb is-current" aria-current="location" disabled>
                  <Trash2 size={14} aria-hidden="true" />
                  Trash
                </button>
              </span>
            ) : (
              breadcrumbs.map((crumb, index) => {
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
                      {index === 0 ? <HardDrive size={14} aria-hidden="true" /> : crumb.name}
                    </button>
                  </span>
                );
              })
            )}
          </nav>

          <div className="files__toolbar-actions">
            <label className="files__search">
              <Search size={15} aria-hidden="true" />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={mode === 'trash' ? 'Search Trash' : 'Search this folder'}
                aria-label="Search this folder"
                data-testid="files-search"
              />
              {search && (
                <button type="button" className="files__search-clear" onClick={clearSearch} aria-label="Clear search">
                  <X size={13} />
                </button>
              )}
            </label>
            {mode === 'folder' ? (
              <>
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
                <input
                  ref={uploadInputRef}
                  type="file"
                  multiple
                  className="sr-only"
                  aria-label="Upload files into this folder"
                  onChange={(event) => {
                    const files = event.target.files;
                    void handleUpload(files).finally(() => {
                      if (uploadInputRef.current) uploadInputRef.current.value = '';
                    });
                  }}
                  data-testid="files-upload-input"
                />
                <button
                  type="button"
                  className="soft-button"
                  onClick={() => uploadInputRef.current?.click()}
                  title="Upload text or image files into this folder"
                  data-testid="files-upload"
                >
                  <Upload size={16} aria-hidden="true" />
                  <span>Upload</span>
                </button>
                <select
                  className="files__sort"
                  value={sort}
                  onChange={(event) => setSort(event.target.value as SortMode)}
                  aria-label="Sort items"
                  data-testid="files-sort"
                >
                  <option value="name-asc">Name (A–Z)</option>
                  <option value="name-desc">Name (Z–A)</option>
                  <option value="modified-desc">Newest first</option>
                  <option value="modified-asc">Oldest first</option>
                  <option value="size-desc">Largest first</option>
                </select>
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
              </>
            ) : (
              <button
                type="button"
                className="soft-button soft-button--danger"
                onClick={() => openDialog({ kind: 'empty-trash' })}
                disabled={trashNodes.length === 0}
                data-testid="files-empty-trash"
              >
                <Trash2 size={16} aria-hidden="true" />
                <span>Empty Trash</span>
              </button>
            )}
          </div>
        </div>

        {mode === 'folder' && selectedNode && (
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
                className="soft-button"
                onClick={() => toggleFavorite(selectedNode.id)}
                aria-label={favorites.includes(selectedNode.id) ? `Remove ${selectedNode.name} from favorites` : `Add ${selectedNode.name} to favorites`}
                aria-pressed={favorites.includes(selectedNode.id)}
                title={favorites.includes(selectedNode.id) ? 'Remove from favorites' : 'Add to favorites'}
                data-testid="files-action-favorite"
              >
                <Star size={15} fill={favorites.includes(selectedNode.id) ? 'currentColor' : 'none'} />
              </button>
              <button
                type="button"
                className="soft-button"
                onClick={() => openDialog({ kind: 'properties', nodeId: selectedNode.id })}
                data-testid="files-action-properties"
              >
                <Info size={15} />
                <span>Properties</span>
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

        {mode === 'trash' ? (
          <div className="files__content is-list" data-testid="files-content">
            {visibleTrash.length === 0 ? (
              <div className="files__empty" data-testid="files-trash-empty">
                <div className="files__empty-art" aria-hidden="true">
                  <Trash2 size={36} />
                </div>
                <h3>{search ? `No matches for "${search}"` : 'Trash is empty'}</h3>
                <p>
                  {search
                    ? 'Try a different name, or clear the search to see everything in the Trash.'
                    : 'Items you delete from Files appear here. You can restore them to their original folder at any time.'}
                </p>
                {search && (
                  <button type="button" className="soft-button" onClick={clearSearch}>
                    Clear search
                  </button>
                )}
              </div>
            ) : (
              <div className="files__list">
                <div className="file-row file-row--header" aria-hidden="true">
                  <span>Name</span>
                  <span>Original folder</span>
                  <span>Actions</span>
                </div>
                {visibleTrash.map((node) => {
                  const visual = visualFor(node);
                  const Icon = visual.icon;
                  return (
                    <div
                      key={node.id}
                      className="file-row trash-row"
                      data-testid={`trash-item-${node.name}`}
                    >
                      <span className="file-row__main">
                        <span className={`file-row__icon file-card__icon--${visual.tone}`} aria-hidden="true">
                          <Icon size={19} strokeWidth={1.8} />
                        </span>
                        <span className="file-row__name">{node.name}</span>
                      </span>
                      <span className="file-row__type">
                        {node.parentId ? getNodePath(fs, node.parentId) : 'Unknown'} · deleted {formatModified(node.trashedAt ?? node.updatedAt)}
                      </span>
                      <span className="trash-row__actions">
                        <button
                          type="button"
                          className="soft-button"
                          onClick={() => restoreNode(node.id)}
                          data-testid={`trash-restore-${node.name}`}
                        >
                          <RotateCcw size={14} aria-hidden="true" />
                          Restore
                        </button>
                        <button
                          type="button"
                          className="soft-button soft-button--danger"
                          onClick={() => openDialog({ kind: 'delete-forever', nodeId: node.id })}
                          data-testid={`trash-delete-${node.name}`}
                        >
                          <Trash2 size={14} aria-hidden="true" />
                          Delete forever
                        </button>
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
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
                    : 'Create a folder or a text file, or upload a file from your device to start organizing your workspace.'}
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
                  const dropTarget = node.type === 'folder' && dragOverId === node.id && draggingId !== node.id;
                  return (
                    <button
                      key={node.id}
                      type="button"
                      className={`file-card ${selected ? 'is-selected' : ''} ${dropTarget ? 'is-drop-target' : ''}`}
                      role="option"
                      aria-selected={selected}
                      draggable
                      onClick={(event) => {
                        event.stopPropagation();
                        setSelectedId(node.id);
                        setContextMenu(null);
                      }}
                      onDoubleClick={() => openNode(node)}
                      onKeyDown={(event) => handleCardKeyDown(event, node)}
                      onContextMenu={(event) => openContextMenu(event, node.id)}
                      onDragStart={(event) => {
                        setDraggingId(node.id);
                        event.dataTransfer.setData('text/plain', node.id);
                        event.dataTransfer.effectAllowed = 'move';
                      }}
                      onDragEnd={() => {
                        setDraggingId(null);
                        setDragOverId(null);
                      }}
                      onDragOver={(event) => {
                        if (node.type !== 'folder' || !draggingId || draggingId === node.id) return;
                        event.preventDefault();
                        event.dataTransfer.dropEffect = 'move';
                        if (dragOverId !== node.id) setDragOverId(node.id);
                      }}
                      onDragLeave={() => {
                        if (dragOverId === node.id) setDragOverId(null);
                      }}
                      onDrop={(event) => {
                        event.preventDefault();
                        const sourceId = draggingId ?? event.dataTransfer.getData('text/plain');
                        setDraggingId(null);
                        setDragOverId(null);
                        if (node.type === 'folder' && sourceId) moveNodeInto(sourceId, node.id);
                      }}
                      data-testid={`file-item-${node.name}`}
                      title="Double-click to open · drag onto a folder to move"
                    >
                      <span className={`file-card__icon file-card__icon--${visual.tone}`} aria-hidden="true">
                        {isImageFile(node) ? (
                          <img src={node.content} alt="" className="file-card__thumb" />
                        ) : (
                          <Icon size={34} strokeWidth={1.7} />
                        )}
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
                  const dropTarget = node.type === 'folder' && dragOverId === node.id && draggingId !== node.id;
                  return (
                    <div
                      key={node.id}
                      className={`file-row ${selected ? 'is-selected' : ''} ${dropTarget ? 'is-drop-target' : ''}`}
                      role="option"
                      aria-selected={selected}
                      draggable
                      onClick={(event) => {
                        event.stopPropagation();
                        setSelectedId(node.id);
                        setContextMenu(null);
                      }}
                      onContextMenu={(event) => openContextMenu(event, node.id)}
                      onDragStart={(event) => {
                        setDraggingId(node.id);
                        event.dataTransfer.setData('text/plain', node.id);
                        event.dataTransfer.effectAllowed = 'move';
                      }}
                      onDragEnd={() => {
                        setDraggingId(null);
                        setDragOverId(null);
                      }}
                      onDragOver={(event) => {
                        if (node.type !== 'folder' || !draggingId || draggingId === node.id) return;
                        event.preventDefault();
                        event.dataTransfer.dropEffect = 'move';
                        if (dragOverId !== node.id) setDragOverId(node.id);
                      }}
                      onDragLeave={() => {
                        if (dragOverId === node.id) setDragOverId(null);
                      }}
                      onDrop={(event) => {
                        event.preventDefault();
                        const sourceId = draggingId ?? event.dataTransfer.getData('text/plain');
                        setDraggingId(null);
                        setDragOverId(null);
                        if (node.type === 'folder' && sourceId) moveNodeInto(sourceId, node.id);
                      }}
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
        )}

        <div className="files__status">
          <span>
            {mode === 'trash'
              ? `${visibleTrash.length} item${visibleTrash.length === 1 ? '' : 's'} in Trash`
              : `${visibleChildren.length} item${visibleChildren.length === 1 ? '' : 's'}${
                  search ? ` · filtered from ${allChildren.length}` : ''
                }`}
          </span>
          <span className="files__status-path" title={mode === 'trash' ? 'Trash' : getNodePath(fs, currentNode.id)}>
            {mode === 'trash' ? 'Trash' : getNodePath(fs, currentNode.id)}
          </span>
        </div>
      </div>

      {contextMenu && menuNode && mode === 'folder' && !isNodeTrashed(fs, menuNode.id) && (
        <div
          className="context-menu files__context-menu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          role="menu"
          onClick={(event) => event.stopPropagation()}
        >
          <button type="button" role="menuitem" onClick={() => openNode(menuNode)}>
            <FolderOpen size={15} /> Open
          </button>
          <button type="button" role="menuitem" onClick={() => openDialog({ kind: 'rename', nodeId: menuNode.id })}>
            <Pencil size={15} /> Rename
          </button>
          <button type="button" role="menuitem" onClick={() => duplicateNode(menuNode.id)}>
            <FilePlus size={15} /> Duplicate
          </button>
          <button type="button" role="menuitem" onClick={() => toggleFavorite(menuNode.id)}>
            <Star size={15} /> {favorites.includes(menuNode.id) ? 'Remove from favorites' : 'Add to favorites'}
          </button>
          <button type="button" role="menuitem" onClick={() => openDialog({ kind: 'properties', nodeId: menuNode.id })}>
            <Info size={15} /> Properties
          </button>
          <div className="context-menu__divider" />
          <button
            type="button"
            role="menuitem"
            className="is-danger"
            onClick={() => openDialog({ kind: 'delete', nodeId: menuNode.id })}
          >
            <Trash2 size={15} /> Delete
          </button>
        </div>
      )}

      {toast && (
        <div className="files__toast" role="status" data-testid="files-toast">
          {toast}
        </div>
      )}

      {previewNode && isImageFile(previewNode) && (
        <div
          className="dialog-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setPreviewNodeId(null);
          }}
        >
          <div
            className="dialog dialog--wide"
            role="dialog"
            aria-modal="true"
            aria-labelledby="files-preview-title"
            onKeyDown={(event) => {
              if (event.key === 'Escape') setPreviewNodeId(null);
            }}
          >
            <h3 id="files-preview-title">{previewNode.name}</h3>
            <div className="files__preview" data-testid="files-preview">
              <img src={previewNode.content} alt={`Preview of ${previewNode.name}`} />
            </div>
            <div className="dialog__actions">
              <button type="button" className="soft-button" onClick={() => downloadNode(previewNode)}>
                <Download size={15} aria-hidden="true" />
                Download
              </button>
              <button
                type="button"
                className="primary-button"
                onClick={() => setPreviewNodeId(null)}
                data-testid="files-preview-close"
              >
                Close
              </button>
            </div>
          </div>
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
            <div
              className="dialog"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="files-delete-title"
              onKeyDown={(event) => {
                if (event.key === 'Escape') setDialog(null);
              }}
            >
              <div className="dialog__icon dialog__icon--danger">
                <Trash2 size={22} />
              </div>
              <h3 id="files-delete-title">Delete “{dialogNode?.name ?? 'item'}”?</h3>
              <p>
                {dialogNode?.type === 'folder'
                  ? 'This folder and everything inside it will move to the Trash. You can restore it later from the Trash.'
                  : 'This file will move to the Trash. You can restore it later from the Trash.'}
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
                  Move to Trash
                </button>
              </div>
            </div>
          ) : dialog.kind === 'delete-forever' ? (
            <div
              className="dialog"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="files-forever-title"
              onKeyDown={(event) => {
                if (event.key === 'Escape') setDialog(null);
              }}
            >
              <div className="dialog__icon dialog__icon--danger">
                <Trash2 size={22} />
              </div>
              <h3 id="files-forever-title">Permanently delete “{dialogNode?.name ?? 'item'}”?</h3>
              <p>
                {dialogNode?.type === 'folder'
                  ? 'This folder and everything inside it will be permanently removed from FoundyOS. This cannot be undone.'
                  : 'This file will be permanently removed from FoundyOS. This cannot be undone.'}
              </p>
              {dialogError && <div className="dialog__error">{dialogError}</div>}
              <div className="dialog__actions">
                <button type="button" className="soft-button" onClick={() => setDialog(null)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="primary-button primary-button--danger"
                  onClick={confirmDeleteForever}
                  data-testid="files-delete-forever-confirm"
                >
                  Delete forever
                </button>
              </div>
            </div>
          ) : dialog.kind === 'empty-trash' ? (
            <div
              className="dialog"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="files-empty-trash-title"
              onKeyDown={(event) => {
                if (event.key === 'Escape') setDialog(null);
              }}
            >
              <div className="dialog__icon dialog__icon--danger">
                <Trash2 size={22} />
              </div>
              <h3 id="files-empty-trash-title">Empty the Trash?</h3>
              <p>
                {trashNodes.length} trashed item{trashNodes.length === 1 ? '' : 's'} and everything inside them will be
                permanently removed. This cannot be undone.
              </p>
              <div className="dialog__actions">
                <button type="button" className="soft-button" onClick={() => setDialog(null)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="primary-button primary-button--danger"
                  onClick={confirmEmptyTrash}
                  data-testid="files-empty-trash-confirm"
                >
                  Empty Trash
                </button>
              </div>
            </div>
          ) : dialog.kind === 'properties' && dialogNode ? (
            <div
              className="dialog dialog--wide"
              role="dialog"
              aria-modal="true"
              aria-labelledby="files-properties-title"
              data-testid="files-properties"
              onKeyDown={(event) => {
                if (event.key === 'Escape') setDialog(null);
              }}
            >
              <div className="dialog__icon">
                <Info size={21} />
              </div>
              <h3 id="files-properties-title">{dialogNode.name}</h3>
              <ul className="settings__kv files__properties-list">
                <li><span>Type</span><strong>{kindLabel(dialogNode)}</strong></li>
                <li><span>Location</span><strong>{getNodePath(fs, dialogNode.id)}</strong></li>
                <li>
                  <span>Size</span>
                  <strong>
                    {dialogNode.type === 'file'
                      ? formatBytesSafe(nodeByteSize(dialogNode))
                      : `${countDescendants(fs, dialogNode.id)} item${countDescendants(fs, dialogNode.id) === 1 ? '' : 's'}`}
                  </strong>
                </li>
                <li><span>Created</span><strong>{formatDateTime(dialogNode.createdAt)}</strong></li>
                <li><span>Modified</span><strong>{formatDateTime(dialogNode.updatedAt)}</strong></li>
                <li><span>ID</span><code>{dialogNode.id}</code></li>
              </ul>
              <div className="dialog__actions">
                {dialogNode.type === 'file' && (
                  <button type="button" className="soft-button" onClick={() => downloadNode(dialogNode)} data-testid="files-properties-download">
                    <Download size={15} aria-hidden="true" />
                    Download
                  </button>
                )}
                <button
                  type="button"
                  className="primary-button"
                  onClick={() => setDialog(null)}
                  data-testid="files-properties-close"
                >
                  Close
                </button>
              </div>
            </div>
          ) : dialog.kind !== 'properties' && dialog.kind !== 'rename' ? (
            <NameDialog
              key={`${dialog.kind}-${dialog.parentId}`}
              title={dialog.kind === 'new-folder' ? 'New folder' : 'New text file'}
              description={
                dialog.kind === 'new-folder'
                  ? 'Give your folder a clear name.'
                  : 'The new file opens in Text Editor so you can start writing.'
              }
              initialValue=""
              placeholder={dialog.kind === 'new-folder' ? 'e.g. Project notes' : 'e.g. notes.txt'}
              submitLabel={dialog.kind === 'new-folder' ? 'Create folder' : 'Create & open'}
              error={dialogError}
              onCancel={() => {
                setDialog(null);
                setDialogError(null);
              }}
              onSubmit={submitNameDialog}
            />
          ) : dialog.kind === 'rename' ? (
            <NameDialog
              key={`rename-${dialog.nodeId}`}
              title="Rename item"
              description="Choose a new name for this item."
              initialValue={dialogNode?.name ?? ''}
              placeholder="New name"
              submitLabel="Rename"
              error={dialogError}
              onCancel={() => {
                setDialog(null);
                setDialogError(null);
              }}
              onSubmit={submitNameDialog}
            />
          ) : null}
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
    <form
      className="dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="files-name-title"
      onSubmit={submit}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onCancel();
      }}
    >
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
