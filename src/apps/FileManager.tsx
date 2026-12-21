import {
  ArrowDownAZ,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpZA,
  Check,
  ChevronRight,
  ClipboardPaste,
  Copy,
  Download,
  ExternalLink,
  Eye,
  File,
  FileCode,
  FileImage,
  FilePlus,
  FileText,
  Film,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Home,
  Image as ImageIcon,
  Info,
  LayoutGrid,
  List,
  Music2,
  Pencil,
  RotateCcw,
  Scissors,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DragEvent as ReactDragEvent, FormEvent, KeyboardEvent, MouseEvent as ReactMouseEvent } from 'react';
import { useFileUrl } from '../hooks/useAppState';
import {
  categoryLabel,
  extensionOf,
  fileCategory,
  formatBytes,
  isAudioNode,
  isImageNode,
  isTextEditable,
  isVideoNode,
} from '../lib/fileKinds';
import { createZip } from '../lib/zip';
import { useOS } from '../store/useOS';
import type { FileSystemState, FSNode, TrashEntry } from '../types';
import {
  FileSystemError,
  HOME_PATH,
  findChild,
  getChildren,
  getNodeByPath,
  getNodePath,
  isDescendant,
} from '../lib/vfs';

type ViewMode = 'grid' | 'list';
type SortBy = 'name' | 'modified' | 'size' | 'kind';
type FilterKind = 'all' | 'folders' | 'text' | 'code' | 'image' | 'audio' | 'video' | 'document' | 'other';

type DialogState =
  | { kind: 'new-folder'; parentId: string }
  | { kind: 'new-file'; parentId: string }
  | { kind: 'rename'; nodeId: string }
  | { kind: 'delete'; nodeIds: string[] }
  | { kind: 'move'; nodeIds: string[] }
  | { kind: 'properties'; nodeId: string }
  | { kind: 'delete-forever'; trashId: string }
  | { kind: 'empty-trash' }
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

const NODE_DRAG_TYPE = 'application/x-foundyos-nodes';

const SORT_OPTIONS: Array<{ value: SortBy; label: string }> = [
  { value: 'name', label: 'Name' },
  { value: 'modified', label: 'Date modified' },
  { value: 'size', label: 'Size' },
  { value: 'kind', label: 'Type' },
];

const FILTER_OPTIONS: Array<{ value: FilterKind; label: string }> = [
  { value: 'all', label: 'All items' },
  { value: 'folders', label: 'Folders' },
  { value: 'text', label: 'Text' },
  { value: 'code', label: 'Code' },
  { value: 'image', label: 'Images' },
  { value: 'audio', label: 'Audio' },
  { value: 'video', label: 'Video' },
  { value: 'document', label: 'Documents' },
  { value: 'other', label: 'Other files' },
];

const dateFormatter = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
const dateTimeFormatter = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });

function formatModified(time: number): string {
  try {
    return dateFormatter.format(new Date(time));
  } catch {
    return 'Unknown';
  }
}

function formatDetailed(time: number): string {
  try {
    return dateTimeFormatter.format(new Date(time));
  } catch {
    return 'Unknown';
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong.';
}

export function nodeSize(node: FSNode): number {
  if (node.type === 'folder') return 0;
  if (typeof node.size === 'number') return node.size;
  return new Blob([node.content ?? '']).size;
}

function visualFor(node: FSNode): { icon: LucideIcon; tone: string } {
  if (node.type === 'folder') return { icon: Folder, tone: 'folder' };
  const category = fileCategory(node);
  if (category === 'image') return { icon: FileImage, tone: 'image' };
  if (category === 'audio') return { icon: Music2, tone: 'audio' };
  if (category === 'video') return { icon: Film, tone: 'video' };
  if (category === 'code') return { icon: FileCode, tone: 'code' };
  if (category === 'text' || category === 'document') {
    return extensionOf(node.name) === 'md' || category === 'document' ? { icon: FileText, tone: 'text' } : { icon: FileText, tone: 'text' };
  }
  return { icon: File, tone: 'generic' };
}

function kindLabel(node: FSNode): string {
  if (node.type === 'folder') return 'Folder';
  return categoryLabel(node);
}

/** Which "open with" targets make sense for a file. */
function openTargets(node: FSNode): Array<{ appId: 'photos' | 'media' | 'code' | 'editor'; label: string }> {
  if (node.type !== 'file') return [];
  const targets: Array<{ appId: 'photos' | 'media' | 'code' | 'editor'; label: string }> = [];
  if (isImageNode(node)) targets.push({ appId: 'photos', label: 'View in Foundy Photos' });
  if (isAudioNode(node) || isVideoNode(node)) targets.push({ appId: 'media', label: 'Play in Foundy Media' });
  if (isTextEditable(node)) {
    targets.push({ appId: 'editor', label: 'Edit in Text Editor' });
    if (fileCategory(node) === 'code' || extensionOf(node.name) === 'md') targets.push({ appId: 'code', label: 'Edit in Foundy Code' });
  }
  return targets;
}

function compareNodes(a: FSNode, b: FSNode, by: SortBy): number {
  if (by === 'modified') return a.updatedAt - b.updatedAt;
  if (by === 'size') return nodeSize(a) - nodeSize(b);
  if (by === 'kind') return kindLabel(a).localeCompare(kindLabel(b)) || a.name.localeCompare(b.name);
  return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
}

function matchesFilter(node: FSNode, filter: FilterKind): boolean {
  if (filter === 'all') return true;
  if (filter === 'folders') return node.type === 'folder';
  if (node.type !== 'file') return false;
  return fileCategory(node) === filter;
}

export function FileManager() {
  const fs = useOS((state) => state.fs);
  const trash = useOS((state) => state.trash);
  const clipboard = useOS((state) => state.clipboard);
  const launchData = useOS((state) => state.windows.find((window) => window.appId === 'files')?.launchData ?? null);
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
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [history, setHistory] = useState<string[]>(() => [resolveInitialFolder()]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const [view, setView] = useState<ViewMode>('grid');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<SortBy>('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [filterKind, setFilterKind] = useState<FilterKind>('all');
  const [trashView, setTrashView] = useState(false);
  const [selectedTrashId, setSelectedTrashId] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; nodeId: string } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const lastLaunchRequest = useRef<number | null>(launchRequestId);
  const rootRef = useRef<HTMLDivElement>(null);
  const toastTimer = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2800);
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
      setSelectedIds([]);
      setSelectedTrashId(null);
      setTrashView(false);
      setPreviewId(null);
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
    setSelectedIds([]);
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
      setSelectedIds([node.id]);
    }
  }, [launchRequestId, launchFolderId, navigateTo]);

  const currentNode = fs.nodes[currentId]?.type === 'folder' ? fs.nodes[currentId] : fs.nodes[fs.rootId];
  const selectedNode = selectedIds.length > 0 ? fs.nodes[selectedIds[selectedIds.length - 1]] : undefined;

  // Drop selections that no longer exist (deleted in Terminal, restored, etc.).
  useEffect(() => {
    setSelectedIds((previous) => {
      const next = previous.filter((id) => fs.nodes[id]);
      return next.length === previous.length ? previous : next;
    });
  }, [fs.nodes]);

  const allChildren = useMemo(() => getChildren(fs, currentNode.id), [fs, currentNode.id]);
  const visibleChildren = useMemo(() => {
    const query = search.trim().toLowerCase();
    const direction = sortDir === 'asc' ? 1 : -1;
    return allChildren
      .filter((node) => matchesFilter(node, filterKind) && (!query || node.name.toLowerCase().includes(query)))
      .sort((a, b) => {
        // Folders stay grouped above files in grid and list views, like a classic file manager.
        if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
        return compareNodes(a, b, sortBy) * direction;
      });
  }, [allChildren, search, filterKind, sortBy, sortDir]);

  const visibleTrash = useMemo(() => {
    const query = search.trim().toLowerCase();
    const direction = sortDir === 'asc' ? 1 : -1;
    return trash
      .filter((entry) => !query || entry.name.toLowerCase().includes(query) || entry.originalPath.toLowerCase().includes(query))
      .sort((a, b) => {
        if (sortBy === 'modified') return (a.deletedAt - b.deletedAt) * direction;
        if (sortBy === 'size') return (trashSize(a) - trashSize(b)) * direction;
        if (sortBy === 'kind') return a.type.localeCompare(b.type) * direction || a.name.localeCompare(b.name);
        return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }) * direction;
      });
  }, [trash, search, sortBy, sortDir]);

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
    const files = nodes.filter((node) => node.type === 'file');
    return {
      files: files.length,
      folders: nodes.filter((node) => node.type === 'folder').length - 1,
      bytes: files.reduce((sum, node) => sum + nodeSize(node), 0),
    };
  }, [fs]);

  const canGoBack = historyIndex > 0;
  const canGoForward = historyIndex < history.length - 1;
  const parentNode = currentNode.parentId ? fs.nodes[currentNode.parentId] : undefined;
  const canGoUp = Boolean(parentNode);
  const previewNode = previewId && !trashView ? fs.nodes[previewId] : undefined;

  const stepHistory = (delta: number) => {
    const index = historyIndex + delta;
    if (index < 0 || index >= history.length) return;
    const id = history[index];
    setHistoryIndex(index);
    setTrashView(false);
    setSelectedTrashId(null);
    if (!fs.nodes[id]) return;
    setCurrentId(id);
    setSelectedIds([]);
    setPreviewId(null);
    setSearch('');
    setContextMenu(null);
  };

  const goBack = () => stepHistory(-1);
  const goForward = () => stepHistory(1);
  const goUp = () => {
    if (parentNode?.type === 'folder') navigateTo(parentNode.id);
  };

  const openNode = useCallback(
    (node: FSNode) => {
      setContextMenu(null);
      if (node.type === 'folder') {
        navigateTo(node.id);
        return;
      }
      // Images and media open in their dedicated viewers; everything else keeps the classic editor flow.
      if (isImageNode(node)) {
        useOS.getState().openFileWith(node.id, 'photos');
      } else if (isAudioNode(node) || isVideoNode(node)) {
        useOS.getState().openFileWith(node.id, 'media');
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

  const selectNode = (node: FSNode, event?: { ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean }) => {
    setTrashView(false);
    setSelectedTrashId(null);
    setContextMenu(null);
    if (event?.shiftKey) {
      const anchorId = selectedIds[selectedIds.length - 1];
      const anchorIndex = visibleChildren.findIndex((item) => item.id === anchorId);
      const targetIndex = visibleChildren.findIndex((item) => item.id === node.id);
      if (anchorIndex >= 0 && targetIndex >= 0) {
        const [from, to] = anchorIndex < targetIndex ? [anchorIndex, targetIndex] : [targetIndex, anchorIndex];
        setSelectedIds(visibleChildren.slice(from, to + 1).map((item) => item.id));
        return;
      }
    }
    if (event?.ctrlKey || event?.metaKey) {
      setSelectedIds((previous) => (previous.includes(node.id) ? previous.filter((id) => id !== node.id) : [...previous, node.id]));
      return;
    }
    setSelectedIds([node.id]);
  };

  const selectAllVisible = () => {
    if (trashView) return;
    setSelectedIds(visibleChildren.map((node) => node.id));
  };

  // ---------------------------------------------------------------- file operations

  const submitNameDialog = (rawName: string) => {
    if (!dialog) return;
    const name = rawName.trim();
    try {
      if (dialog.kind === 'new-folder') {
        const node = useOS.getState().fsCreateFolder(dialog.parentId, name);
        setSelectedIds([node.id]);
        setDialog(null);
        showToast(`Created folder "${node.name}"`);
        useOS.getState().notify({
          title: 'Folder created',
          body: `"${node.name}" was created in ${getNodePath(useOS.getState().fs, node.parentId ?? fs.rootId)}.`,
          appId: 'files',
        });
      } else if (dialog.kind === 'new-file') {
        const node = useOS.getState().fsCreateFile(dialog.parentId, name, '');
        setSelectedIds([node.id]);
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
    const nodes = dialog.nodeIds.map((id) => useOS.getState().fs.nodes[id]).filter((node): node is FSNode => Boolean(node));
    if (nodes.length === 0) {
      setDialog(null);
      showToast('That item was already removed.');
      return;
    }
    try {
      for (const node of nodes) useOS.getState().fsDeleteNode(node.id);
      setSelectedIds((previous) => previous.filter((id) => !dialog.nodeIds.includes(id)));
      if (previewId && dialog.nodeIds.includes(previewId)) setPreviewId(null);
      setDialog(null);
      showToast(nodes.length === 1 ? `Moved "${nodes[0].name}" to the Recycle Bin` : `Moved ${nodes.length} items to the Recycle Bin`);
      useOS.getState().notify({
        title: 'Item deleted',
        body: nodes.length === 1 ? `"${nodes[0].name}" was moved to the Recycle Bin. You can restore it from Files.` : `${nodes.length} items were moved to the Recycle Bin.`,
        appId: 'files',
      });
    } catch (error) {
      setDialogError(errorMessage(error));
    }
  };

  const copySelection = (mode: 'copy' | 'cut') => {
    if (selectedIds.length === 0 || trashView) return;
    useOS.getState().copyToClipboard(selectedIds, mode, currentNode.id);
    showToast(mode === 'copy' ? `Copied ${selectedIds.length} item${selectedIds.length === 1 ? '' : 's'}` : `Cut ${selectedIds.length} item${selectedIds.length === 1 ? '' : 's'} — paste to move`);
  };

  const pasteInto = async (targetParentId: string) => {
    const activeClipboard = useOS.getState().clipboard;
    if (!activeClipboard) return;
    try {
      const results = await useOS.getState().pasteClipboard(targetParentId);
      if (results.length > 0) {
        showToast(activeClipboard.mode === 'cut' ? `Moved ${results.length} item${results.length === 1 ? '' : 's'}` : `Pasted ${results.length} item${results.length === 1 ? '' : 's'}`);
        setSelectedIds(results.map((node) => node.id));
      }
    } catch (error) {
      showToast(errorMessage(error));
    }
  };

  const duplicateNode = async (node: FSNode) => {
    try {
      const copy = await useOS.getState().fsDuplicateNode(node.id);
      setSelectedIds([copy.id]);
      showToast(`Duplicated as "${copy.name}"`);
    } catch (error) {
      showToast(errorMessage(error));
    }
  };

  const moveNodesTo = (nodeIds: string[], targetParentId: string, targetName: string) => {
    try {
      for (const id of nodeIds) useOS.getState().fsMoveNode(id, targetParentId);
      setDialog(null);
      setSelectedIds(nodeIds.filter((id) => fs.nodes[id]?.parentId === targetParentId));
      showToast(`Moved ${nodeIds.length} item${nodeIds.length === 1 ? '' : 's'} to "${targetName}"`);
    } catch (error) {
      setDialogError(errorMessage(error));
    }
  };

  const downloadFile = async (node: FSNode): Promise<Blob | null> => {
    if (node.storage === 'idb') {
      const blob = await useOS.getState().fsReadBlob(node.id);
      return blob ? (blob.type ? blob : new Blob([blob], { type: node.mime ?? 'application/octet-stream' })) : null;
    }
    return new Blob([node.content ?? ''], { type: node.mime ?? 'text/plain' });
  };

  const collectFolderEntries = async (folder: FSNode, prefix: string): Promise<Array<{ path: string; data: Uint8Array }>> => {
    const entries: Array<{ path: string; data: Uint8Array }> = [];
    const encoder = new TextEncoder();
    const children = getChildren(useOS.getState().fs, folder.id);
    if (children.length === 0) entries.push({ path: `${prefix}/`, data: new Uint8Array(0) });
    for (const child of children) {
      if (child.type === 'folder') {
        entries.push(...(await collectFolderEntries(child, `${prefix}/${child.name}`)));
      } else {
        const blob = await downloadFile(child);
        if (!blob) continue;
        entries.push({ path: `${prefix}/${child.name}`, data: new Uint8Array(await blob.arrayBuffer()) });
      }
    }
    return entries;
  };

  const downloadSelection = async () => {
    const nodes = selectedIds.map((id) => useOS.getState().fs.nodes[id]).filter((node): node is FSNode => Boolean(node));
    if (nodes.length === 0) return;
    const { downloadBlob } = await import('../hooks/useAppState');
    setBusy(true);
    try {
      for (const node of nodes) {
        if (node.type === 'folder') {
          const entries = await collectFolderEntries(node, node.name);
          downloadBlob(createZip(entries), `${node.name}.zip`);
        } else {
          const blob = await downloadFile(node);
          if (blob) downloadBlob(blob, node.name);
          else showToast(`"${node.name}" has no stored data to download.`);
        }
      }
      showToast(nodes.length === 1 ? `Downloaded "${nodes[0].name}"` : `Downloaded ${nodes.length} items`);
    } catch (error) {
      showToast(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const ensureFolderPath = (rootFolderId: string, segments: string[]): string => {
    let parentId = rootFolderId;
    for (const segment of segments) {
      if (!segment) continue;
      const current = useOS.getState().fs;
      const existing = findChild(current, parentId, segment);
      if (existing) {
        if (existing.type !== 'folder') throw new Error(`"${segment}" already exists as a file.`);
        parentId = existing.id;
      } else {
        parentId = useOS.getState().fsCreateFolder(parentId, segment).id;
      }
    }
    return parentId;
  };

  const uploadFiles = async (files: File[], parentId: string) => {
    if (files.length === 0) return;
    setBusy(true);
    let uploaded = 0;
    const failures: string[] = [];
    for (const file of files) {
      try {
        const relative = (file as File & { webkitRelativePath?: string }).webkitRelativePath ?? '';
        const parts = relative.split('/').filter(Boolean);
        parts.pop();
        const targetParent = parts.length > 0 ? ensureFolderPath(parentId, parts) : parentId;
        await useOS.getState().fsUploadFile(targetParent, file, file.name);
        uploaded += 1;
      } catch (error) {
        failures.push(`${file.name}: ${errorMessage(error)}`);
      }
    }
    setBusy(false);
    if (uploaded > 0) {
      showToast(`Uploaded ${uploaded} file${uploaded === 1 ? '' : 's'}`);
      useOS.getState().notify({ title: 'Upload complete', body: `${uploaded} file${uploaded === 1 ? '' : 's'} added to ${getNodePath(useOS.getState().fs, parentId)}.`, appId: 'files' });
    }
    if (failures.length > 0) {
      showToast(failures.length === 1 ? failures[0] : `${failures.length} files could not be uploaded — ${failures[0]}`);
      useOS.getState().notify({ title: 'Upload issue', body: failures.join(' · ').slice(0, 300), appId: 'files' });
    }
  };

  // ---------------------------------------------------------------- recycle bin

  const restoreTrashEntry = (trashId: string) => {
    const entry = trash.find((item) => item.id === trashId);
    if (!entry) return;
    try {
      useOS.getState().fsRestoreTrash(trashId);
      setSelectedTrashId(null);
      showToast(`Restored "${entry.name}"`);
    } catch (error) {
      showToast(errorMessage(error));
    }
  };

  const confirmTrashDialog = async () => {
    if (!dialog) return;
    if (dialog.kind === 'delete-forever') {
      const entry = trash.find((item) => item.id === dialog.trashId);
      await useOS.getState().fsDeleteForever(dialog.trashId);
      if (selectedTrashId === dialog.trashId) setSelectedTrashId(null);
      setDialog(null);
      showToast(entry ? `Deleted "${entry.name}" forever` : 'Deleted item forever');
    } else if (dialog.kind === 'empty-trash') {
      const count = trash.length;
      await useOS.getState().fsEmptyTrash();
      setSelectedTrashId(null);
      setDialog(null);
      showToast(`Recycle Bin emptied (${count} item${count === 1 ? '' : 's'})`);
    }
  };

  // ---------------------------------------------------------------- drag & drop

  const draggedIds = (event: ReactDragEvent): string[] => {
    try {
      const raw = event.dataTransfer.getData(NODE_DRAG_TYPE);
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
    } catch {
      return [];
    }
  };

  const dropIntoFolder = (event: ReactDragEvent, folderId: string) => {
    event.preventDefault();
    event.stopPropagation();
    setDropTarget(null);
    setDragging(false);
    const ids = draggedIds(event);
    if (ids.length === 0) return;
    const sourceIds = ids.includes(selectedIds[0]) && selectedIds.length > 1 ? selectedIds : ids;
    if (sourceIds.includes(folderId)) return;
    const target = useOS.getState().fs.nodes[folderId];
    if (!target || target.type !== 'folder') return;
    const moving: string[] = [];
    for (const id of sourceIds) {
      const node = useOS.getState().fs.nodes[id];
      if (!node || node.parentId === folderId || isDescendant(useOS.getState().fs, id, folderId)) continue;
      moving.push(id);
    }
    if (moving.length === 0) return;
    try {
      for (const id of moving) useOS.getState().fsMoveNode(id, folderId);
      showToast(`Moved ${moving.length} item${moving.length === 1 ? '' : 's'} to "${target.name}"`);
    } catch (error) {
      showToast(errorMessage(error));
    }
  };

  const handleExternalDrop = (event: ReactDragEvent) => {
    if (trashView) return;
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    setDropTarget(null);
    const files = Array.from(event.dataTransfer.files ?? []);
    if (files.length > 0) void uploadFiles(files, currentNode.id);
  };

  // ---------------------------------------------------------------- context menu & dialogs

  const openContextMenu = (event: ReactMouseEvent, nodeId: string) => {
    event.preventDefault();
    event.stopPropagation();
    if (!selectedIds.includes(nodeId)) setSelectedIds([nodeId]);
    const bounds = rootRef.current?.getBoundingClientRect();
    const menuWidth = 220;
    const menuHeight = 420;
    const x = bounds ? Math.min(event.clientX - bounds.left, bounds.width - menuWidth - 8) : 12;
    const y = bounds ? Math.min(event.clientY - bounds.top, bounds.height - menuHeight - 8) : 12;
    setContextMenu({ x: Math.max(8, x), y: Math.max(8, y), nodeId });
  };

  const handleCardKeyDown = (event: KeyboardEvent<HTMLButtonElement>, node: FSNode) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      openNode(node);
    }
    if (event.key === ' ') {
      event.preventDefault();
      selectNode(node, event);
    }
  };

  const handleRootKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    const typing = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable;
    if (typing) return;
    const mod = event.metaKey || event.ctrlKey;
    const key = event.key.toLowerCase();
    if (key === 'escape') {
      setContextMenu(null);
      return;
    }
    if (trashView) {
      if (key === 'delete' && selectedTrashId) openDialog({ kind: 'delete-forever', trashId: selectedTrashId });
      return;
    }
    if (mod && key === 'a') {
      event.preventDefault();
      selectAllVisible();
      return;
    }
    if (mod && key === 'c' && selectedIds.length > 0) {
      event.preventDefault();
      copySelection('copy');
      return;
    }
    if (mod && key === 'x' && selectedIds.length > 0) {
      event.preventDefault();
      copySelection('cut');
      return;
    }
    if (mod && key === 'v' && clipboard) {
      event.preventDefault();
      void pasteInto(currentNode.id);
      return;
    }
    if ((key === 'delete' || key === 'backspace') && selectedIds.length > 0) {
      event.preventDefault();
      openDialog({ kind: 'delete', nodeIds: [...selectedIds] });
      return;
    }
    if ((event.key === 'F2' || key === 'f2') && selectedIds.length === 1) {
      event.preventDefault();
      openDialog({ kind: 'rename', nodeId: selectedIds[0] });
    }
  };

  const clearSearch = () => setSearch('');
  const selectionCount = selectedIds.length;
  const selectionLabel = selectionCount === 1 ? selectedNode?.name ?? '' : `${selectionCount} items`;
  const selectedTrash = selectedTrashId ? trash.find((entry) => entry.id === selectedTrashId) : undefined;
  const allFolders = useMemo(
    () =>
      Object.values(fs.nodes)
        .filter((node) => node.type === 'folder')
        .sort((a, b) => getNodePath(fs, a.id).localeCompare(getNodePath(fs, b.id))),
    [fs],
  );

  return (
    <div
      className={`files ${dragging ? 'is-dragging' : ''}`}
      data-testid="files-app"
      ref={rootRef}
      tabIndex={-1}
      onKeyDown={handleRootKeyDown}
      onClick={() => setContextMenu(null)}
      onDragOver={(event) => {
        if (trashView) return;
        if (event.dataTransfer.types.includes('Files')) {
          event.preventDefault();
          event.dataTransfer.dropEffect = 'copy';
        }
      }}
      onDrop={handleExternalDrop}
      onContextMenu={(event) => {
        if (!(event.target as HTMLElement).closest('.file-card, .file-row, .trash-card')) {
          event.preventDefault();
          setContextMenu(null);
        }
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        hidden
        data-testid="files-upload-input"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          if (fileInputRef.current) fileInputRef.current.value = '';
          void uploadFiles(files, currentNode.id);
        }}
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        hidden
        data-testid="files-folder-input"
        // Non-standard attributes supported by Chromium, WebKit and Firefox for folder pickers.
        {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          if (folderInputRef.current) folderInputRef.current.value = '';
          void uploadFiles(files, currentNode.id);
        }}
      />

      <div className="files__sidebar">
        <div className="files__sidebar-title">Places</div>
        <nav className="files__places" aria-label="Quick places">
          {places.map((place) => {
            const Icon = place.icon;
            const active = !trashView && place.node?.id === currentNode.id;
            return (
              <button
                key={place.label}
                type="button"
                className={`files__place ${active ? 'is-active' : ''}`}
                disabled={!place.node}
                aria-current={active ? 'page' : undefined}
                onClick={() => place.node && navigateTo(place.node.id)}
                onDragOver={(event) => {
                  if (!place.node || !event.dataTransfer.types.includes(NODE_DRAG_TYPE)) return;
                  event.preventDefault();
                  setDropTarget(`place-${place.label}`);
                }}
                onDragLeave={() => setDropTarget((current) => (current === `place-${place.label}` ? null : current))}
                onDrop={(event) => {
                  setDropTarget(null);
                  if (place.node) dropIntoFolder(event, place.node.id);
                }}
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
          className={`files__place ${!trashView && currentNode.id === fs.rootId ? 'is-active' : ''}`}
          onClick={() => navigateTo(fs.rootId)}
        >
          <HardDrive size={17} strokeWidth={1.9} />
          <span>System</span>
        </button>
        <button
          type="button"
          className={`files__place files__place--trash ${trashView ? 'is-active' : ''}`}
          onClick={() => {
            setTrashView(true);
            setSelectedIds([]);
            setSelectedTrashId(null);
            setPreviewId(null);
            setSearch('');
            setContextMenu(null);
          }}
          aria-current={trashView ? 'page' : undefined}
          data-testid="files-trash-view"
        >
          <Trash2 size={17} strokeWidth={1.9} />
          <span>Recycle Bin</span>
          {trash.length > 0 && <small className="files__place-count">{trash.length}</small>}
        </button>
        <div className="files__storage-card" data-testid="files-storage-card">
          <div className="files__storage-title">Local storage</div>
          <div className="files__storage-stats">
            {stats.files} file{stats.files === 1 ? '' : 's'} · {stats.folders} folder{stats.folders === 1 ? '' : 's'}
          </div>
          <div className="files__storage-meter" aria-hidden="true">
            <span style={{ width: `${Math.min(100, Math.max(3, (stats.bytes / (25 * 1024 * 1024)) * 100))}%` }} />
          </div>
          <div className="files__storage-bytes" data-testid="files-storage-bytes">{formatBytes(stats.bytes)} in files{trash.length > 0 ? ` · ${trash.length} in Recycle Bin` : ''}</div>
          <p>Everything stays in this browser.</p>
        </div>
      </div>

      <div className="files__main">
        <div className="files__toolbar">
          <div className="files__nav-buttons">
            <button type="button" className="icon-button" onClick={goBack} disabled={!canGoBack} aria-label="Back" title="Back" data-testid="files-back">
              <ArrowLeft size={18} />
            </button>
            <button type="button" className="icon-button" onClick={goForward} disabled={!canGoForward} aria-label="Forward" title="Forward" data-testid="files-forward">
              <ArrowRight size={18} />
            </button>
            <button type="button" className="icon-button" onClick={goUp} disabled={!canGoUp || trashView} aria-label="Up one folder" title="Up one folder" data-testid="files-up">
              <ArrowUp size={18} />
            </button>
          </div>

          {trashView ? (
            <div className="files__breadcrumbs files__breadcrumbs--trash" data-testid="files-trash-crumbs">
              <Trash2 size={15} aria-hidden="true" />
              <span>Recycle Bin</span>
            </div>
          ) : (
            <nav className="files__breadcrumbs" aria-label="Current folder">
              {breadcrumbs.map((crumb, index) => {
                const isLast = index === breadcrumbs.length - 1;
                return (
                  <span className="files__crumb-wrap" key={crumb.id}>
                    {index > 0 && <ChevronRight size={14} className="files__crumb-sep" aria-hidden="true" />}
                    <button
                      type="button"
                      className={`files__crumb ${isLast ? 'is-current' : ''} ${dropTarget === crumb.id ? 'is-drop-target' : ''}`}
                      onClick={() => navigateTo(crumb.id)}
                      onDragOver={(event) => {
                        if (!event.dataTransfer.types.includes(NODE_DRAG_TYPE)) return;
                        event.preventDefault();
                        setDropTarget(crumb.id);
                      }}
                      onDragLeave={() => setDropTarget((current) => (current === crumb.id ? null : current))}
                      onDrop={(event) => dropIntoFolder(event, crumb.id)}
                      aria-current={isLast ? 'location' : undefined}
                      aria-label={index === 0 ? 'FoundyOS drive' : undefined}
                      title={index === 0 ? 'FoundyOS drive' : crumb.name}
                      disabled={isLast}
                    >
                      {index === 0 ? <HardDrive size={14} aria-hidden="true" /> : crumb.name}
                    </button>
                  </span>
                );
              })}
            </nav>
          )}

          <div className="files__toolbar-actions">
            <label className="files__search">
              <Search size={15} aria-hidden="true" />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={trashView ? 'Search Recycle Bin' : 'Search this folder'}
                aria-label={trashView ? 'Search Recycle Bin' : 'Search this folder'}
                data-testid="files-search"
              />
              {search && (
                <button type="button" className="files__search-clear" onClick={clearSearch} aria-label="Clear search">
                  <X size={13} />
                </button>
              )}
            </label>
            {!trashView && (
              <>
                <button type="button" className="soft-button" onClick={() => openDialog({ kind: 'new-folder', parentId: currentNode.id })} data-testid="files-new-folder">
                  <FolderPlus size={16} aria-hidden="true" />
                  <span>New folder</span>
                </button>
                <button type="button" className="soft-button" onClick={() => openDialog({ kind: 'new-file', parentId: currentNode.id })} data-testid="files-new-file">
                  <FilePlus size={16} aria-hidden="true" />
                  <span>New file</span>
                </button>
              </>
            )}
            <div className="files__view-toggle" role="group" aria-label="View mode">
              <button type="button" className={view === 'grid' ? 'is-active' : ''} onClick={() => setView('grid')} aria-label="Grid view" aria-pressed={view === 'grid'} title="Grid view">
                <LayoutGrid size={16} />
              </button>
              <button type="button" className={view === 'list' ? 'is-active' : ''} onClick={() => setView('list')} aria-label="List view" aria-pressed={view === 'list'} title="List view">
                <List size={17} />
              </button>
            </div>
          </div>
        </div>

        <div className="files__controls" data-testid="files-controls">
          {!trashView && (
            <>
              <button type="button" className="soft-button files__control-button" onClick={() => fileInputRef.current?.click()} disabled={busy} data-testid="files-upload" title="Upload files from this device">
                <Upload size={15} /> <span>{busy ? 'Working…' : 'Upload files'}</span>
              </button>
              <button type="button" className="soft-button files__control-button" onClick={() => folderInputRef.current?.click()} disabled={busy} data-testid="files-upload-folder" title="Upload an entire folder, keeping its structure">
                <FolderInput size={15} /> <span>Upload folder</span>
              </button>
              <button
                type="button"
                className="soft-button files__control-button"
                onClick={() => void pasteInto(currentNode.id)}
                disabled={!clipboard}
                data-testid="files-paste"
                title={clipboard ? `Paste ${clipboard.nodeIds.length} item(s) here` : 'Nothing to paste — copy or cut an item first'}
              >
                <ClipboardPaste size={15} /> <span>Paste{clipboard ? ` (${clipboard.nodeIds.length})` : ''}</span>
              </button>
              <span className="files__controls-spacer" />
            </>
          )}
          {trashView && (
            <>
              <span className="files__controls-note">Items stay here until you restore them or delete them forever.</span>
              <span className="files__controls-spacer" />
              <button type="button" className="soft-button soft-button--danger files__control-button" onClick={() => openDialog({ kind: 'empty-trash' })} disabled={trash.length === 0} data-testid="trash-empty">
                <Trash2 size={15} /> <span>Empty Recycle Bin</span>
              </button>
            </>
          )}
          <label className="files__select">
            <span>Sort</span>
            <select value={sortBy} onChange={(event) => setSortBy(event.target.value as SortBy)} aria-label="Sort by" data-testid="files-sort">
              {SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="icon-button files__sort-dir"
            onClick={() => setSortDir((value) => (value === 'asc' ? 'desc' : 'asc'))}
            aria-label={sortDir === 'asc' ? 'Sort descending' : 'Sort ascending'}
            title={sortDir === 'asc' ? 'Ascending — click for descending' : 'Descending — click for ascending'}
            data-testid="files-sort-dir"
            data-direction={sortDir}
          >
            {sortDir === 'asc' ? <ArrowDownAZ size={16} /> : <ArrowUpZA size={16} />}
          </button>
          {!trashView && (
            <label className="files__select">
              <span>Show</span>
              <select value={filterKind} onChange={(event) => setFilterKind(event.target.value as FilterKind)} aria-label="Filter by type" data-testid="files-filter">
                {FILTER_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </label>
          )}
        </div>

        {/* The action slot always reserves its height, so selecting an item never shifts the
            grid under the pointer (which would otherwise break double-click to open). */}
        <div className="files__action-slot" data-empty={trashView ? !selectedTrash : selectionCount === 0}>
          {trashView && !selectedTrash && (
            <span className="files__action-hint">Select something in the Recycle Bin to restore it or delete it forever.</span>
          )}
          {!trashView && selectionCount === 0 && (
            <span className="files__action-hint">Select an item to open, preview, copy, move, rename or delete it. Double-click opens it.</span>
          )}
        {!trashView && selectionCount > 0 && (
          <div className="files__selection-bar" data-testid="files-selection-bar">
            <span className="files__selection-name" title={selectionLabel}>
              Selected: <strong>{selectionLabel}</strong>
            </span>
            <div className="files__selection-actions">
              <button type="button" className="soft-button soft-button--accent" onClick={() => selectionCount === 1 && selectedNode && openNode(selectedNode)} disabled={selectionCount !== 1} data-testid="files-action-open">
                {selectedNode?.type === 'folder' ? <FolderOpen size={15} /> : <FileText size={15} />}
                <span>Open</span>
              </button>
              <button type="button" className="soft-button" onClick={() => selectedNode?.type === 'file' && setPreviewId(previewId === selectedNode.id ? null : selectedNode.id)} disabled={selectionCount !== 1 || selectedNode?.type !== 'file'} data-testid="files-action-preview" aria-pressed={previewId === selectedNode?.id}>
                <Eye size={15} />
                <span>Preview</span>
              </button>
              <button type="button" className="soft-button" onClick={() => selectionCount === 1 && openDialog({ kind: 'rename', nodeId: selectedIds[0] })} disabled={selectionCount !== 1} data-testid="files-action-rename">
                <Pencil size={15} />
                <span>Rename</span>
              </button>
              <button type="button" className="soft-button" onClick={() => copySelection('copy')} data-testid="files-action-copy">
                <Copy size={15} />
                <span>Copy</span>
              </button>
              <button type="button" className="soft-button" onClick={() => copySelection('cut')} data-testid="files-action-cut">
                <Scissors size={15} />
                <span>Cut</span>
              </button>
              <button type="button" className="soft-button" onClick={() => selectedNode && void duplicateNode(selectedNode)} disabled={selectionCount !== 1} data-testid="files-action-duplicate">
                <FilesIcon /> <span>Duplicate</span>
              </button>
              <button type="button" className="soft-button" onClick={() => openDialog({ kind: 'move', nodeIds: [...selectedIds] })} data-testid="files-action-move">
                <FolderInput size={15} />
                <span>Move to…</span>
              </button>
              <button type="button" className="soft-button" onClick={() => void downloadSelection()} disabled={busy} data-testid="files-action-download">
                <Download size={15} />
                <span>Download</span>
              </button>
              <button type="button" className="soft-button" onClick={() => selectionCount === 1 && openDialog({ kind: 'properties', nodeId: selectedIds[0] })} disabled={selectionCount !== 1} data-testid="files-action-properties">
                <Info size={15} />
                <span>Properties</span>
              </button>
              <button type="button" className="soft-button soft-button--danger" onClick={() => openDialog({ kind: 'delete', nodeIds: [...selectedIds] })} data-testid="files-action-delete">
                <Trash2 size={15} />
                <span>Delete</span>
              </button>
            </div>
          </div>
        )}

        {trashView && selectedTrash && (
          <div className="files__selection-bar files__selection-bar--trash" data-testid="trash-selection-bar">
            <span className="files__selection-name" title={selectedTrash.name}>
              Selected: <strong>{selectedTrash.name}</strong>
            </span>
            <div className="files__selection-actions">
              <button type="button" className="soft-button soft-button--accent" onClick={() => restoreTrashEntry(selectedTrash.id)} data-testid="trash-restore">
                <RotateCcw size={15} /> <span>Restore</span>
              </button>
              <button type="button" className="soft-button soft-button--danger" onClick={() => openDialog({ kind: 'delete-forever', trashId: selectedTrash.id })} data-testid="trash-delete-forever">
                <Trash2 size={15} /> <span>Delete forever</span>
              </button>
            </div>
          </div>
        )}
        </div>

        <div
          className={`files__content ${view === 'grid' ? 'is-grid' : 'is-list'} ${trashView ? 'is-trash' : ''} ${dropTarget === currentNode.id ? 'is-drop-target' : ''}`}
          role="listbox"
          aria-label={trashView ? 'Recycle Bin contents' : `Contents of ${currentNode.name === '/' ? 'FoundyOS' : currentNode.name}`}
          aria-multiselectable="true"
          data-testid="files-content"
          onDragOver={(event) => {
            if (trashView) return;
            if (event.dataTransfer.types.includes(NODE_DRAG_TYPE)) {
              event.preventDefault();
              if (dropTarget !== currentNode.id) setDropTarget(currentNode.id);
            }
          }}
          onDragLeave={(event) => {
            if (event.target === event.currentTarget) setDropTarget((current) => (current === currentNode.id ? null : current));
          }}
          onDrop={(event) => dropIntoFolder(event, currentNode.id)}
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setSelectedIds([]);
              setSelectedTrashId(null);
              setPreviewId(null);
            }
          }}
        >
          {trashView ? (
            visibleTrash.length === 0 ? (
              <div className="files__empty" data-testid="trash-empty-state">
                <div className="files__empty-art" aria-hidden="true">
                  <Trash2 size={36} />
                </div>
                <h3>{trash.length === 0 ? 'Recycle Bin is empty' : `No matches for "${search}"`}</h3>
                <p>{trash.length === 0 ? 'Deleted files and folders land here first, so nothing disappears by accident. Select an item to restore it.' : 'Try a different name or path.'}</p>
                {trash.length === 0 ? (
                  <button type="button" className="soft-button" onClick={() => navigateTo(getNodeByPath(fs, HOME_PATH)?.id ?? fs.rootId)}>Back to Files</button>
                ) : (
                  <button type="button" className="soft-button" onClick={clearSearch}>Clear search</button>
                )}
              </div>
            ) : (
              <>
                {view === 'list' && (
                  <div className="file-row file-row--header" aria-hidden="true">
                    <span>Name</span>
                    <span>Original location</span>
                    <span>Deleted</span>
                  </div>
                )}
                {visibleTrash.map((entry) => {
                  const Icon = entry.type === 'folder' ? Folder : File;
                  const selected = selectedTrashId === entry.id;
                  if (view === 'list') {
                    return (
                      <div
                        key={entry.id}
                        className={`file-row trash-row ${selected ? 'is-selected' : ''}`}
                        role="option"
                        aria-selected={selected}
                        onClick={(event) => {
                          event.stopPropagation();
                          setSelectedTrashId(entry.id);
                        }}
                        onDoubleClick={() => restoreTrashEntry(entry.id)}
                        data-testid={`trash-row-${entry.name}`}
                      >
                        <span className="file-row__main">
                          <span className="file-row__icon file-card__icon--trash" aria-hidden="true"><Icon size={19} strokeWidth={1.7} /></span>
                          <span className="file-row__name">{entry.name}</span>
                        </span>
                        <span className="file-row__type" title={entry.originalPath}>{entry.originalPath}</span>
                        <span className="file-row__date">{formatModified(entry.deletedAt)}</span>
                      </div>
                    );
                  }
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      className={`file-card trash-card ${selected ? 'is-selected' : ''}`}
                      role="option"
                      aria-selected={selected}
                      onClick={(event) => {
                        event.stopPropagation();
                        setSelectedTrashId(entry.id);
                      }}
                      onDoubleClick={() => restoreTrashEntry(entry.id)}
                      data-testid={`trash-item-${entry.name}`}
                      title="Double-click to restore"
                    >
                      <span className="file-card__icon file-card__icon--trash" aria-hidden="true"><Icon size={34} strokeWidth={1.7} /></span>
                      <span className="file-card__name">{entry.name}</span>
                      <span className="file-card__meta">From {entry.originalPath}</span>
                    </button>
                  );
                })}
              </>
            )
          ) : visibleChildren.length === 0 ? (
            <div className="files__empty">
              <div className="files__empty-art" aria-hidden="true">
                {search ? <Search size={34} /> : filterKind !== 'all' ? <File size={36} /> : <FolderOpen size={38} />}
              </div>
              <h3>{search ? `No matches for "${search}"` : filterKind !== 'all' ? 'Nothing matches this filter' : 'This folder is empty'}</h3>
              <p>
                {search
                  ? 'Try a different name, or clear the search to see everything here.'
                  : filterKind !== 'all'
                    ? 'Try “All items”, or change how this folder is filtered.'
                    : 'Create a folder, upload files from this device, or drag files straight into this window.'}
              </p>
              {search ? (
                <button type="button" className="soft-button" onClick={clearSearch}>Clear search</button>
              ) : filterKind !== 'all' ? (
                <button type="button" className="soft-button" onClick={() => setFilterKind('all')}>Show all items</button>
              ) : (
                <button type="button" className="soft-button soft-button--accent" onClick={() => openDialog({ kind: 'new-folder', parentId: currentNode.id })}>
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
                const selected = selectedIds.includes(node.id);
                return (
                  <button
                    key={node.id}
                    type="button"
                    draggable
                    className={`file-card ${selected ? 'is-selected' : ''} ${dropTarget === node.id ? 'is-drop-target' : ''}`}
                    role="option"
                    aria-selected={selected}
                    onClick={(event) => {
                      event.stopPropagation();
                      selectNode(node, event);
                    }}
                    onDoubleClick={() => openNode(node)}
                    onKeyDown={(event) => handleCardKeyDown(event, node)}
                    onContextMenu={(event) => openContextMenu(event, node.id)}
                    onDragStart={(event) => {
                      const ids = selectedIds.includes(node.id) ? selectedIds : [node.id];
                      event.dataTransfer.setData(NODE_DRAG_TYPE, JSON.stringify(ids));
                      event.dataTransfer.setData('text/plain', node.name);
                      event.dataTransfer.effectAllowed = 'move';
                      setDragging(true);
                    }}
                    onDragEnd={() => {
                      setDragging(false);
                      setDropTarget(null);
                    }}
                    onDragOver={(event) => {
                      if (node.type !== 'folder' || !event.dataTransfer.types.includes(NODE_DRAG_TYPE)) return;
                      event.preventDefault();
                      event.stopPropagation();
                      event.dataTransfer.dropEffect = 'move';
                      if (dropTarget !== node.id) setDropTarget(node.id);
                    }}
                    onDragLeave={() => setDropTarget((current) => (current === node.id ? null : current))}
                    onDrop={(event) => {
                      if (node.type === 'folder') dropIntoFolder(event, node.id);
                    }}
                    data-testid={`file-item-${node.name}`}
                    title="Double-click to open · drag onto a folder to move"
                  >
                    <span className={`file-card__icon file-card__icon--${visual.tone}`} aria-hidden="true">
                      <Icon size={34} strokeWidth={1.7} />
                    </span>
                    <span className="file-card__name">{node.name}</span>
                    <span className="file-card__meta">{kindLabel(node)}{node.type === 'file' ? ` · ${formatBytes(nodeSize(node))}` : ''}</span>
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
                const selected = selectedIds.includes(node.id);
                return (
                  <div
                    key={node.id}
                    className={`file-row ${selected ? 'is-selected' : ''} ${dropTarget === node.id ? 'is-drop-target' : ''}`}
                    role="option"
                    aria-selected={selected}
                    onClick={(event) => {
                      event.stopPropagation();
                      selectNode(node, event);
                    }}
                    onContextMenu={(event) => openContextMenu(event, node.id)}
                    onDragOver={(event) => {
                      if (node.type !== 'folder' || !event.dataTransfer.types.includes(NODE_DRAG_TYPE)) return;
                      event.preventDefault();
                      event.stopPropagation();
                      event.dataTransfer.dropEffect = 'move';
                      if (dropTarget !== node.id) setDropTarget(node.id);
                    }}
                    onDragLeave={() => setDropTarget((current) => (current === node.id ? null : current))}
                    onDrop={(event) => {
                      if (node.type === 'folder') dropIntoFolder(event, node.id);
                    }}
                    data-testid={`file-row-${node.name}`}
                  >
                    <button
                      type="button"
                      draggable
                      className="file-row__main"
                      onDoubleClick={() => openNode(node)}
                      onKeyDown={(event) => handleCardKeyDown(event as KeyboardEvent<HTMLButtonElement>, node)}
                      onDragStart={(event) => {
                        const ids = selectedIds.includes(node.id) ? selectedIds : [node.id];
                        event.dataTransfer.setData(NODE_DRAG_TYPE, JSON.stringify(ids));
                        event.dataTransfer.setData('text/plain', node.name);
                        event.dataTransfer.effectAllowed = 'move';
                        setDragging(true);
                      }}
                      onDragEnd={() => {
                        setDragging(false);
                        setDropTarget(null);
                      }}
                      title="Double-click to open · drag onto a folder to move"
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
          {dragging && !trashView && (
            <div className="files__drop-hint" data-testid="files-drop-hint">
              <FolderInput size={15} /> Drop onto a folder, a place in the sidebar, or this area to move into “{currentNode.name === '/' ? 'FoundyOS' : currentNode.name}”
            </div>
          )}
        </div>

        <div className="files__status">
          <span>
            {trashView
              ? `${visibleTrash.length} item${visibleTrash.length === 1 ? '' : 's'} in Recycle Bin${search ? ` · filtered from ${trash.length}` : ''}`
              : `${visibleChildren.length} item${visibleChildren.length === 1 ? '' : 's'}${search ? ` · filtered from ${allChildren.length}` : filterKind !== 'all' ? ` · showing ${FILTER_OPTIONS.find((option) => option.value === filterKind)?.label.toLowerCase()}` : ''}`}
            {clipboard && !trashView && <span className="files__status-clipboard"> · {clipboard.mode === 'cut' ? 'Cut' : 'Copied'} {clipboard.nodeIds.length} — press Paste to place</span>}
          </span>
          <span className="files__status-path" title={trashView ? 'Recycle Bin' : getNodePath(fs, currentNode.id)}>
            {trashView ? 'Recycle Bin' : getNodePath(fs, currentNode.id)}
          </span>
        </div>
      </div>

      {previewNode && (
        <FilePreview
          node={previewNode}
          path={getNodePath(fs, previewNode.id)}
          onClose={() => setPreviewId(null)}
          onOpen={() => openNode(previewNode)}
          onDownload={() => {
            setSelectedIds([previewNode.id]);
            void downloadSelection();
          }}
        />
      )}

      {contextMenu && fs.nodes[contextMenu.nodeId] && (
        <div
          className="context-menu files__context-menu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          role="menu"
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => {
            if (event.key === 'Escape') setContextMenu(null);
          }}
        >
          <button type="button" role="menuitem" onClick={() => openNode(fs.nodes[contextMenu.nodeId])}>
            <FolderOpen size={15} /> Open
          </button>
          {openTargets(fs.nodes[contextMenu.nodeId]).map((target) => (
            <button
              key={target.appId}
              type="button"
              role="menuitem"
              onClick={() => {
                const id = contextMenu.nodeId;
                setContextMenu(null);
                useOS.getState().openFileWith(id, target.appId);
              }}
            >
              <ExternalLink size={15} /> {target.label}
            </button>
          ))}
          <div className="context-menu__divider" />
          <button type="button" role="menuitem" onClick={() => openDialog({ kind: 'rename', nodeId: contextMenu.nodeId })}>
            <Pencil size={15} /> Rename
          </button>
          <button type="button" role="menuitem" onClick={() => { setContextMenu(null); copySelection('copy'); }}>
            <Copy size={15} /> Copy
          </button>
          <button type="button" role="menuitem" onClick={() => { setContextMenu(null); copySelection('cut'); }}>
            <Scissors size={15} /> Cut
          </button>
          <button type="button" role="menuitem" onClick={() => { setContextMenu(null); void duplicateNode(fs.nodes[contextMenu.nodeId]); }}>
            <FilesIcon size={15} /> Duplicate
          </button>
          <button type="button" role="menuitem" onClick={() => openDialog({ kind: 'move', nodeIds: selectedIds.length > 0 ? [...selectedIds] : [contextMenu.nodeId] })}>
            <FolderInput size={15} /> Move to…
          </button>
          <button type="button" role="menuitem" onClick={() => { setSelectedIds([contextMenu.nodeId]); setContextMenu(null); void downloadSelectionFor([contextMenu.nodeId]); }}>
            <Download size={15} /> Download
          </button>
          <button type="button" role="menuitem" onClick={() => openDialog({ kind: 'properties', nodeId: contextMenu.nodeId })}>
            <Info size={15} /> Properties
          </button>
          <div className="context-menu__divider" />
          <button type="button" role="menuitem" className="is-danger" onClick={() => openDialog({ kind: 'delete', nodeIds: selectedIds.includes(contextMenu.nodeId) ? [...selectedIds] : [contextMenu.nodeId] })}>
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
              <h3 id="files-delete-title">
                {dialog.nodeIds.length === 1 ? `Delete “${fs.nodes[dialog.nodeIds[0]]?.name ?? 'item'}”?` : `Delete ${dialog.nodeIds.length} items?`}
              </h3>
              <p>
                {dialog.nodeIds.length === 1
                  ? fs.nodes[dialog.nodeIds[0]]?.type === 'folder'
                    ? 'This folder and everything inside it will be moved to the Recycle Bin, where you can restore it later.'
                    : 'This file will be moved to the Recycle Bin, where you can restore it later.'
                  : 'The selected items will be moved to the Recycle Bin, where you can restore them later.'}
              </p>
              {dialogError && <div className="dialog__error">{dialogError}</div>}
              <div className="dialog__actions">
                <button type="button" className="soft-button" onClick={() => { setDialog(null); setDialogError(null); }}>Cancel</button>
                <button type="button" className="primary-button primary-button--danger" onClick={confirmDelete} data-testid="files-delete-confirm">Delete</button>
              </div>
            </div>
          ) : dialog.kind === 'delete-forever' ? (
            <div className="dialog" role="alertdialog" aria-modal="true" aria-labelledby="files-forever-title">
              <div className="dialog__icon dialog__icon--danger"><Trash2 size={22} /></div>
              <h3 id="files-forever-title">Delete “{trash.find((entry) => entry.id === dialog.trashId)?.name ?? 'item'}” forever?</h3>
              <p>This permanently removes the item and any file data stored for it in this browser. It cannot be undone.</p>
              <div className="dialog__actions">
                <button type="button" className="soft-button" onClick={() => setDialog(null)}>Cancel</button>
                <button type="button" className="primary-button primary-button--danger" onClick={() => void confirmTrashDialog()} data-testid="trash-delete-confirm">Delete forever</button>
              </div>
            </div>
          ) : dialog.kind === 'empty-trash' ? (
            <div className="dialog" role="alertdialog" aria-modal="true" aria-labelledby="files-empty-trash-title">
              <div className="dialog__icon dialog__icon--danger"><Trash2 size={22} /></div>
              <h3 id="files-empty-trash-title">Empty Recycle Bin?</h3>
              <p>{trash.length} item{trash.length === 1 ? '' : 's'} will be permanently removed from FoundyOS, including stored file data. This cannot be undone.</p>
              <div className="dialog__actions">
                <button type="button" className="soft-button" onClick={() => setDialog(null)}>Cancel</button>
                <button type="button" className="primary-button primary-button--danger" onClick={() => void confirmTrashDialog()} data-testid="trash-empty-confirm">Empty Recycle Bin</button>
              </div>
            </div>
          ) : dialog.kind === 'move' ? (
            <MoveDialog
              nodes={dialog.nodeIds.map((id) => fs.nodes[id]).filter((node): node is FSNode => Boolean(node))}
              folders={allFolders.filter((folder) => !dialog.nodeIds.some((id) => id === folder.id || isDescendant(fs, id, folder.id)))}
              currentParentId={currentNode.id}
              initialTargetId={currentNode.id}
              error={dialogError}
              onCancel={() => { setDialog(null); setDialogError(null); }}
              onConfirm={(targetId) => moveNodesTo(dialog.nodeIds, targetId, fs.nodes[targetId]?.name ?? 'folder')}
            />
          ) : dialog.kind === 'properties' ? (
            <PropertiesDialog
              node={fs.nodes[dialog.nodeId]}
              path={fs.nodes[dialog.nodeId] ? getNodePath(fs, dialog.nodeId) : ''}
              fsState={fs}
              onClose={() => setDialog(null)}
            />
          ) : (
            <NameDialog
              key={`${dialog.kind}-${'nodeId' in dialog ? dialog.nodeId : dialog.parentId}`}
              title={dialog.kind === 'new-folder' ? 'New folder' : dialog.kind === 'new-file' ? 'New text file' : 'Rename item'}
              description={
                dialog.kind === 'new-folder'
                  ? 'Give your folder a clear name.'
                  : dialog.kind === 'new-file'
                    ? 'The new file opens in Text Editor so you can start writing.'
                    : 'Choose a new name for this item.'
              }
              initialValue={dialog.kind === 'rename' ? (fs.nodes[dialog.nodeId]?.name ?? '') : ''}
              placeholder={dialog.kind === 'new-folder' ? 'e.g. Project notes' : 'e.g. notes.txt'}
              submitLabel={dialog.kind === 'new-folder' ? 'Create folder' : dialog.kind === 'new-file' ? 'Create & open' : 'Rename'}
              error={dialogError}
              onCancel={() => { setDialog(null); setDialogError(null); }}
              onSubmit={submitNameDialog}
            />
          )}
        </div>
      )}
    </div>
  );

  // Download helper for the context menu (which may target an item that is not part of the current selection).
  async function downloadSelectionFor(ids: string[]) {
    const previous = selectedIds;
    const nodes = ids.map((id) => useOS.getState().fs.nodes[id]).filter((node): node is FSNode => Boolean(node));
    if (nodes.length === 0) return;
    const { downloadBlob } = await import('../hooks/useAppState');
    setBusy(true);
    try {
      for (const node of nodes) {
        if (node.type === 'folder') {
          const entries = await collectFolderEntries(node, node.name);
          downloadBlob(createZip(entries), `${node.name}.zip`);
        } else {
          const blob = await downloadFile(node);
          if (blob) downloadBlob(blob, node.name);
        }
      }
      showToast(`Downloaded "${nodes[0].name}"`);
    } catch (error) {
      showToast(errorMessage(error));
    } finally {
      setBusy(false);
      if (previous.length > 0) setSelectedIds(previous);
    }
  }
}

function trashSize(entry: TrashEntry): number {
  return Object.values(entry.nodes).reduce((sum, node) => sum + nodeSize(node), 0);
}

function FilesIcon({ size = 15 }: { size?: number }) {
  // Copy-style icon for "Duplicate" (two overlapping sheets) built from lucide's Copy glyph.
  return <Copy size={size} aria-hidden="true" />;
}

// ------------------------------------------------------------------ preview panel

interface FilePreviewProps {
  node: FSNode;
  path: string;
  onClose: () => void;
  onOpen: () => void;
  onDownload: () => void;
}

function FilePreview({ node, path, onClose, onOpen, onDownload }: FilePreviewProps) {
  const url = useFileUrl(node.id);
  const category = fileCategory(node);
  const textual = node.storage !== 'idb' && (category === 'text' || category === 'code' || category === 'document' || node.mime?.startsWith('text/'));

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <aside className="files__preview" aria-label={`Preview of ${node.name}`} data-testid="files-preview">
      <header className="files__preview-head">
        <div>
          <strong>{node.name}</strong>
          <small title={path}>{path}</small>
        </div>
        <button type="button" className="icon-button" onClick={onClose} aria-label="Close preview" data-testid="files-preview-close">
          <X size={15} />
        </button>
      </header>
      <div className="files__preview-body">
        {isImageNode(node) || category === 'image' ? (
          url ? <img className="files__preview-image" src={url} alt={node.name} data-testid="files-preview-image" /> : <div className="app-empty"><p>Loading image…</p></div>
        ) : isAudioNode(node) || category === 'audio' ? (
          url ? <audio className="files__preview-audio" src={url} controls data-testid="files-preview-audio" /> : <div className="app-empty"><p>Loading audio…</p></div>
        ) : isVideoNode(node) || category === 'video' ? (
          url ? <video className="files__preview-video" src={url} controls playsInline data-testid="files-preview-video" /> : <div className="app-empty"><p>Loading video…</p></div>
        ) : textual ? (
          <pre className="files__preview-text" data-testid="files-preview-text">{node.content.slice(0, 4000) || '(empty file)'}</pre>
        ) : (
          <div className="app-empty">
            <File size={30} />
            <p>No inline preview for this file type. Download it or open it with a compatible app.</p>
          </div>
        )}
      </div>
      <dl className="files__preview-meta">
        <div><dt>Kind</dt><dd>{kindLabel(node)}</dd></div>
        <div><dt>Size</dt><dd>{formatBytes(nodeSize(node))}</dd></div>
        <div><dt>Modified</dt><dd>{formatDetailed(node.updatedAt)}</dd></div>
        <div><dt>Stored in</dt><dd>{node.storage === 'idb' ? 'Browser blob storage (IndexedDB)' : 'FoundyOS state'}</dd></div>
      </dl>
      <div className="files__preview-actions">
        <button type="button" className="soft-button soft-button--accent" onClick={onOpen}><ExternalLink size={14} /> Open</button>
        <button type="button" className="soft-button" onClick={onDownload}><Download size={14} /> Download</button>
      </div>
    </aside>
  );
}

// ------------------------------------------------------------------ move dialog

interface MoveDialogProps {
  nodes: FSNode[];
  folders: FSNode[];
  currentParentId: string;
  initialTargetId: string;
  error: string | null;
  onCancel: () => void;
  onConfirm: (targetId: string) => void;
}

function MoveDialog({ nodes, folders, currentParentId, initialTargetId, error, onCancel, onConfirm }: MoveDialogProps) {
  const fs = useOS((state) => state.fs);
  const [targetId, setTargetId] = useState<string>(initialTargetId);
  const title = nodes.length === 1 ? `Move “${nodes[0].name}”` : `Move ${nodes.length} items`;

  return (
    <div className="dialog dialog--wide" role="dialog" aria-modal="true" aria-labelledby="files-move-title" data-testid="files-move-dialog">
      <div className="dialog__icon"><FolderInput size={21} /></div>
      <h3 id="files-move-title">{title}</h3>
      <p>Choose a destination folder. Existing items keep their names; conflicts are reported before anything changes.</p>
      <div className="files__move-list" role="listbox" aria-label="Destination folder">
        {folders.map((folder) => {
          const path = getNodePath(fs, folder.id);
          const disabled = folder.id === currentParentId;
          const selected = targetId === folder.id;
          return (
            <button
              key={folder.id}
              type="button"
              role="option"
              aria-selected={selected}
              className={`files__move-option ${selected ? 'is-selected' : ''}`}
              disabled={disabled}
              onClick={() => setTargetId(folder.id)}
              title={disabled ? 'Items are already in this folder' : path}
              data-testid={`files-move-target-${folder.id}`}
            >
              <Folder size={16} aria-hidden="true" />
              <span>{path}</span>
              {selected && <Check size={15} aria-hidden="true" />}
            </button>
          );
        })}
      </div>
      {error && <div className="dialog__error" role="alert">{error}</div>}
      <div className="dialog__actions">
        <button type="button" className="soft-button" onClick={onCancel}>Cancel</button>
        <button type="button" className="primary-button" onClick={() => onConfirm(targetId)} disabled={!targetId} data-testid="files-move-confirm">Move here</button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ properties dialog

interface PropertiesDialogProps {
  node: FSNode | undefined;
  path: string;
  fsState: FileSystemState;
  onClose: () => void;
}

function PropertiesDialog({ node, path, fsState, onClose }: PropertiesDialogProps) {
  const allNodes = fsState.nodes;
  if (!node) {
    return (
      <div className="dialog" role="dialog" aria-modal="true">
        <h3>Properties</h3>
        <p>That item no longer exists.</p>
        <div className="dialog__actions"><button type="button" className="primary-button" onClick={onClose}>Close</button></div>
      </div>
    );
  }
  const folderContents = node.type === 'folder' ? Object.values(allNodes).filter((item) => item.parentId === node.id).length : 0;
  return (
    <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="files-props-title" data-testid="files-properties-dialog">
      <div className="dialog__icon"><Info size={21} /></div>
      <h3 id="files-props-title">Properties: {node.name}</h3>
      <dl className="files__props">
        <div><dt>Type</dt><dd>{kindLabel(node)}</dd></div>
        <div><dt>Location</dt><dd>{getNodePath(fsState, node.parentId ?? fsState.rootId)}</dd></div>
        <div><dt>Full path</dt><dd>{path}</dd></div>
        {node.type === 'file' ? (
          <>
            <div><dt>Size</dt><dd>{formatBytes(nodeSize(node))} ({nodeSize(node).toLocaleString()} bytes)</dd></div>
            <div><dt>Format</dt><dd>{node.mime ?? 'text/plain'} · {node.storage === 'idb' ? 'Browser blob storage (IndexedDB)' : 'FoundyOS state'}</dd></div>
          </>
        ) : (
          <div><dt>Contains</dt><dd>{folderContents} item{folderContents === 1 ? '' : 's'} directly inside</dd></div>
        )}
        <div><dt>Created</dt><dd>{formatDetailed(node.createdAt)}</dd></div>
        <div><dt>Modified</dt><dd>{formatDetailed(node.updatedAt)}</dd></div>
      </dl>
      <div className="dialog__actions">
        <button type="button" className="primary-button" onClick={onClose} data-testid="files-properties-close">Close</button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ name dialog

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

function NameDialog({ title, description, initialValue, placeholder, submitLabel, error, onCancel, onSubmit }: NameDialogProps) {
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
      <div className="dialog__icon">{title === 'Rename item' ? <Pencil size={21} /> : <FolderPlus size={21} />}</div>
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
        <button type="button" className="soft-button" onClick={onCancel}>Cancel</button>
        <button type="submit" className="primary-button" data-testid="files-dialog-submit">{submitLabel}</button>
      </div>
    </form>
  );
}

// Keep the imported helper referenced for tree-shaking clarity in tests that import FileManager.
export { findChild };
