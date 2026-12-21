import type { FileSystemState, FSNode } from '../types';
import { uid } from './ids';

export const HOME_PATH = '/home/foundy';
export const ROOT_PATH = '/';

export class FileSystemError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FileSystemError';
  }
}

/** Normalize an absolute path, resolving "." and ".." without escaping the root. */
export function normalizePath(path: string): string {
  const parts = path.split('/');
  const result: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      result.pop();
      continue;
    }
    result.push(part);
  }
  return `/${result.join('/')}`;
}

/** Resolve an absolute, relative, or tilde path against a current working directory. */
export function resolvePath(cwd: string, input?: string): string {
  const target = (input ?? '').trim() || '.';
  if (target === '~') return HOME_PATH;
  if (target.startsWith('~/')) return normalizePath(`${HOME_PATH}/${target.slice(2)}`);
  if (target.startsWith('/')) return normalizePath(target);
  const base = normalizePath(cwd || '/');
  return normalizePath(`${base}/${target}`);
}

export function parentPath(path: string): string {
  const normalized = normalizePath(path);
  if (normalized === '/') return '/';
  const index = normalized.lastIndexOf('/');
  return index <= 0 ? '/' : normalized.slice(0, index);
}

export function baseName(path: string): string {
  const normalized = normalizePath(path);
  if (normalized === '/') return '/';
  return normalized.slice(normalized.lastIndexOf('/') + 1);
}

export function assertValidName(rawName: string): string {
  const name = rawName.trim();
  if (!name) throw new FileSystemError('Name cannot be empty.');
  if (name === '.' || name === '..') throw new FileSystemError('That name is reserved.');
  if (name.includes('/') || name.includes('\\')) {
    throw new FileSystemError('Names cannot contain slashes.');
  }
  // Control characters are rejected on purpose (file names must be single-line printable text).
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f]/.test(name)) throw new FileSystemError('Names cannot contain control characters.');
  if (name.length > 80) throw new FileSystemError('Names must be 80 characters or fewer.');
  return name;
}

/** True when the node itself or any ancestor is in the Trash. */
export function isNodeTrashed(fs: FileSystemState, nodeId: string): boolean {
  let current: FSNode | undefined = fs.nodes[nodeId];
  let hops = 0;
  while (current) {
    if (current.trashedAt !== undefined) return true;
    if (!current.parentId) return false;
    current = fs.nodes[current.parentId];
    hops += 1;
    if (hops > Object.keys(fs.nodes).length + 1) return true;
  }
  return false;
}

/** Active (non-trashed) children of a folder, folders first, then natural name order. */
export function getChildren(fs: FileSystemState, folderId: string): FSNode[] {
  return Object.values(fs.nodes)
    .filter((node) => node.parentId === folderId && !node.trashedAt)
    .sort((a, b) => {
      if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true });
    });
}

export function findChild(fs: FileSystemState, parentId: string, name: string): FSNode | undefined {
  const lowered = name.toLowerCase();
  return Object.values(fs.nodes).find(
    (node) => node.parentId === parentId && !node.trashedAt && node.name.toLowerCase() === lowered,
  );
}

export function getNode(fs: FileSystemState, id: string): FSNode | undefined {
  return fs.nodes[id];
}

export function getActiveNode(fs: FileSystemState, id: string): FSNode | undefined {
  const node = fs.nodes[id];
  return node && !isNodeTrashed(fs, id) ? node : undefined;
}

export function getNodeByPath(fs: FileSystemState, absolutePath: string): FSNode | undefined {
  const parts = normalizePath(absolutePath).split('/').filter(Boolean);
  let current: FSNode | undefined = fs.nodes[fs.rootId];
  for (const part of parts) {
    if (!current || current.type !== 'folder') return undefined;
    current = findChild(fs, current.id, part);
  }
  return current;
}

export function getNodePath(fs: FileSystemState, id: string): string {
  const node = fs.nodes[id];
  if (!node) return '/';
  const names: string[] = [];
  let current: FSNode | undefined = node;
  while (current && current.id !== fs.rootId) {
    names.unshift(current.name);
    current = current.parentId ? fs.nodes[current.parentId] : undefined;
  }
  return `/${names.join('/')}`;
}

export function getSubtreeIds(fs: FileSystemState, id: string): string[] {
  const ids: string[] = [];
  const visit = (nodeId: string) => {
    ids.push(nodeId);
    for (const child of Object.values(fs.nodes)) {
      if (child.parentId === nodeId) visit(child.id);
    }
  };
  visit(id);
  return ids;
}

export function uniqueName(
  fs: FileSystemState,
  parentId: string,
  desiredName: string,
  type: FSNode['type'],
): string {
  const valid = assertValidName(desiredName);
  if (!findChild(fs, parentId, valid)) return valid;
  const dot = valid.lastIndexOf('.');
  const hasExtension = type === 'file' && dot > 0;
  const stem = hasExtension ? valid.slice(0, dot) : valid;
  const extension = hasExtension ? valid.slice(dot) : '';
  for (let index = 2; index < 10000; index += 1) {
    const candidate = `${stem} (${index})${extension}`;
    if (!findChild(fs, parentId, candidate)) return candidate;
  }
  throw new FileSystemError('Unable to find an available name.');
}

function assertCreatableParent(fs: FileSystemState, parentId: string): FSNode {
  const parent = fs.nodes[parentId];
  if (!parent || isNodeTrashed(fs, parentId)) {
    throw new FileSystemError('The destination folder no longer exists.');
  }
  if (parent.type !== 'folder') throw new FileSystemError('Files cannot contain other items.');
  return parent;
}

export function createFolder(
  fs: FileSystemState,
  parentId: string,
  rawName: string,
): { fs: FileSystemState; node: FSNode } {
  assertCreatableParent(fs, parentId);
  const name = assertValidName(rawName);
  if (findChild(fs, parentId, name)) {
    throw new FileSystemError(`"${name}" already exists in this folder.`);
  }
  const now = Date.now();
  const node: FSNode = {
    id: uid('folder'),
    name,
    type: 'folder',
    parentId,
    content: '',
    createdAt: now,
    updatedAt: now,
  };
  return { fs: { ...fs, nodes: { ...fs.nodes, [node.id]: node } }, node };
}

export function createFile(
  fs: FileSystemState,
  parentId: string,
  rawName: string,
  content = '',
): { fs: FileSystemState; node: FSNode } {
  assertCreatableParent(fs, parentId);
  const name = assertValidName(rawName);
  if (findChild(fs, parentId, name)) {
    throw new FileSystemError(`"${name}" already exists in this folder.`);
  }
  const now = Date.now();
  const node: FSNode = {
    id: uid('file'),
    name,
    type: 'file',
    parentId,
    content,
    createdAt: now,
    updatedAt: now,
  };
  return { fs: { ...fs, nodes: { ...fs.nodes, [node.id]: node } }, node };
}

export function renameNode(fs: FileSystemState, id: string, rawName: string): FileSystemState {
  const node = fs.nodes[id];
  if (!node) throw new FileSystemError('That item no longer exists.');
  if (node.id === fs.rootId) throw new FileSystemError('The system root cannot be renamed.');
  if (isNodeTrashed(fs, id)) throw new FileSystemError('Restore this item from the Trash before renaming it.');
  const name = assertValidName(rawName);
  if (name === node.name) return fs;
  if (!node.parentId) throw new FileSystemError('That item has no parent folder.');
  const clash = findChild(fs, node.parentId, name);
  if (clash && clash.id !== node.id) {
    throw new FileSystemError(`"${name}" already exists in this folder.`);
  }
  return {
    ...fs,
    nodes: {
      ...fs.nodes,
      [node.id]: { ...node, name, updatedAt: Date.now() },
    },
  };
}

/** Permanently remove a node and its whole subtree from the filesystem. */
export function deleteNode(fs: FileSystemState, id: string): FileSystemState {
  const node = fs.nodes[id];
  if (!node) throw new FileSystemError('That item no longer exists.');
  if (node.id === fs.rootId) throw new FileSystemError('The system root cannot be deleted.');
  const removal = new Set(getSubtreeIds(fs, id));
  const nodes: Record<string, FSNode> = {};
  for (const [nodeId, entry] of Object.entries(fs.nodes)) {
    if (!removal.has(nodeId)) nodes[nodeId] = entry;
  }
  return { ...fs, nodes };
}

export function writeFile(fs: FileSystemState, id: string, content: string): FileSystemState {
  const node = fs.nodes[id];
  if (!node) throw new FileSystemError('That file no longer exists.');
  if (isNodeTrashed(fs, id)) throw new FileSystemError('Restore this file from the Trash before editing it.');
  if (node.type !== 'file') throw new FileSystemError('Only files can contain text.');
  return {
    ...fs,
    nodes: { ...fs.nodes, [id]: { ...node, content, updatedAt: Date.now() } },
  };
}

/**
 * Create a folder at an absolute path. With parents=true, missing intermediate
 * folders are created and an existing destination is treated as success.
 */
export function createFolderAtPath(
  fs: FileSystemState,
  absolutePath: string,
  parents = false,
): { fs: FileSystemState; node: FSNode } {
  const parts = normalizePath(absolutePath).split('/').filter(Boolean);
  if (parts.length === 0) throw new FileSystemError('File exists');
  let nextFs = fs;
  let parent = fs.nodes[fs.rootId];
  for (let index = 0; index < parts.length; index += 1) {
    const part = parts[index];
    const isLast = index === parts.length - 1;
    const existing = findChild(nextFs, parent.id, part);
    if (existing) {
      if (existing.type !== 'folder') throw new FileSystemError('Not a directory');
      if (isLast) {
        if (parents) return { fs: nextFs, node: existing };
        throw new FileSystemError('File exists');
      }
      parent = existing;
      continue;
    }
    if (!isLast && !parents) throw new FileSystemError('No such file or directory');
    const created = createFolder(nextFs, parent.id, part);
    nextFs = created.fs;
    parent = created.node;
  }
  return { fs: nextFs, node: parent };
}

/** Resolve an absolute file path into its parent folder and validated file name. */
export function resolveParent(
  fs: FileSystemState,
  absolutePath: string,
): { parent: FSNode; name: string } {
  const normalized = normalizePath(absolutePath);
  const parts = normalized.split('/').filter(Boolean);
  if (parts.length === 0) throw new FileSystemError('Is a directory');
  const name = assertValidName(parts[parts.length - 1]);
  const parent = getNodeByPath(fs, parentPath(normalized));
  if (!parent) throw new FileSystemError('No such file or directory');
  if (parent.type !== 'folder') throw new FileSystemError('Not a directory');
  return { parent, name };
}

/** Create a file if it does not exist, or return it if it already exists. */
export function ensureFileAtPath(
  fs: FileSystemState,
  absolutePath: string,
  content = '',
): { fs: FileSystemState; node: FSNode } {
  const existing = getNodeByPath(fs, absolutePath);
  if (existing) {
    if (existing.type !== 'file') throw new FileSystemError('Is a directory');
    return { fs, node: existing };
  }
  const { parent, name } = resolveParent(fs, absolutePath);
  return createFile(fs, parent.id, name, content);
}

export function searchNodes(fs: FileSystemState, query: string, limit = 6): FSNode[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  const scored: Array<{ node: FSNode; score: number }> = [];
  for (const node of Object.values(fs.nodes)) {
    if (node.id === fs.rootId || isNodeTrashed(fs, node.id)) continue;
    const name = node.name.toLowerCase();
    let score = -1;
    if (name === needle) score = 0;
    else if (name.startsWith(needle)) score = 1;
    else if (name.includes(needle)) score = 2;
    if (score >= 0) scored.push({ node, score });
  }
  scored.sort((a, b) => {
    if (a.score !== b.score) return a.score - b.score;
    if (a.node.type !== b.node.type) return a.node.type === 'folder' ? -1 : 1;
    return a.node.name.localeCompare(b.node.name);
  });
  return scored.slice(0, limit).map((entry) => entry.node);
}

export function isDescendant(fs: FileSystemState, ancestorId: string, nodeId: string): boolean {
  let current = fs.nodes[nodeId];
  let hops = 0;
  while (current?.parentId) {
    if (current.parentId === ancestorId) return true;
    current = fs.nodes[current.parentId];
    hops += 1;
    if (hops > Object.keys(fs.nodes).length + 1) return false;
  }
  return false;
}

/* ------------------------------------------------------------------ */
/* Trash                                                               */
/* ------------------------------------------------------------------ */

/** Nodes that were sent to the Trash (the top of each trashed subtree). */
export function getTrashedNodes(fs: FileSystemState): FSNode[] {
  return Object.values(fs.nodes)
    .filter((node) => node.trashedAt !== undefined)
    .sort((a, b) => (b.trashedAt ?? 0) - (a.trashedAt ?? 0));
}

/**
 * Move a node (and its subtree) to the Trash. The node keeps its original
 * parent and id, so restoring puts it back where it was.
 */
export function trashNode(fs: FileSystemState, id: string): FileSystemState {
  const node = fs.nodes[id];
  if (!node) throw new FileSystemError('That item no longer exists.');
  if (node.id === fs.rootId) throw new FileSystemError('The system root cannot be deleted.');
  if (isNodeTrashed(fs, id)) throw new FileSystemError('That item is already in the Trash.');
  return {
    ...fs,
    nodes: { ...fs.nodes, [id]: { ...node, trashedAt: Date.now() } },
  };
}

/** Restore a trashed node to its original folder. A name clash gets a numbered name. */
export function restoreFromTrash(fs: FileSystemState, id: string): { fs: FileSystemState; node: FSNode } {
  const node = fs.nodes[id];
  if (!node) throw new FileSystemError('That item no longer exists.');
  if (node.trashedAt === undefined) throw new FileSystemError('That item is not in the Trash.');
  const parentId = node.parentId;
  const parent = parentId ? fs.nodes[parentId] : undefined;
  if (!parentId || !parent || parent.type !== 'folder' || isNodeTrashed(fs, parentId)) {
    throw new FileSystemError('The original folder no longer exists. Move the item to a new folder instead.');
  }
  const clash = findChild(fs, parentId, node.name);
  const name = clash ? uniqueName(fs, parentId, node.name, node.type) : node.name;
  const restored: FSNode = { ...node, name, trashedAt: undefined, updatedAt: Date.now() };
  const nodes = { ...fs.nodes, [id]: restored };
  return { fs: { ...fs, nodes }, node: restored };
}

/** Permanently delete one item from the Trash, including its subtree. */
export function deleteFromTrash(fs: FileSystemState, id: string): FileSystemState {
  const node = fs.nodes[id];
  if (!node) throw new FileSystemError('That item no longer exists.');
  if (node.id === fs.rootId) throw new FileSystemError('The system root cannot be deleted.');
  if (node.trashedAt === undefined) {
    throw new FileSystemError('Only items in the Trash can be permanently deleted here.');
  }
  return deleteNode(fs, id);
}

/** Permanently delete everything in the Trash. */
export function emptyTrash(fs: FileSystemState): FileSystemState {
  const roots = getTrashedNodes(fs);
  if (roots.length === 0) return fs;
  const removal = new Set<string>();
  for (const root of roots) {
    for (const id of getSubtreeIds(fs, root.id)) removal.add(id);
  }
  const nodes: Record<string, FSNode> = {};
  for (const [nodeId, entry] of Object.entries(fs.nodes)) {
    if (!removal.has(nodeId)) nodes[nodeId] = entry;
  }
  return { ...fs, nodes };
}

/* ------------------------------------------------------------------ */
/* Copy and move                                                       */
/* ------------------------------------------------------------------ */

export interface CopyOptions {
  /** New name for the copy. Defaults to the source name. */
  name?: string;
  /** Pick a numbered name instead of throwing when the name is taken. */
  autoRename?: boolean;
}

function cloneSubtree(
  fs: FileSystemState,
  sourceId: string,
  newParentId: string,
  newRootName: string,
  now: number,
): { nodes: Record<string, FSNode>; root: FSNode } {
  const created: Record<string, FSNode> = {};
  const source = fs.nodes[sourceId];
  const root: FSNode = {
    id: uid(source.type),
    name: newRootName,
    type: source.type,
    parentId: newParentId,
    content: source.content,
    createdAt: now,
    updatedAt: now,
  };
  created[root.id] = root;
  const walk = (folderId: string, cloneParentId: string) => {
    for (const child of getChildren(fs, folderId)) {
      const clone: FSNode = {
        id: uid(child.type),
        name: child.name,
        type: child.type,
        parentId: cloneParentId,
        content: child.content,
        createdAt: now,
        updatedAt: now,
      };
      created[clone.id] = clone;
      if (child.type === 'folder') walk(child.id, clone.id);
    }
  };
  if (source.type === 'folder') walk(sourceId, root.id);
  return { nodes: created, root };
}

/**
 * Copy a file or folder into a destination folder. Folders can be copied into
 * any folder that is not themselves or one of their descendants.
 */
export function copyNode(
  fs: FileSystemState,
  id: string,
  targetParentId: string,
  options: CopyOptions = {},
): { fs: FileSystemState; node: FSNode } {
  const source = fs.nodes[id];
  if (!source || isNodeTrashed(fs, id)) throw new FileSystemError('That item no longer exists.');
  if (source.id === fs.rootId) throw new FileSystemError('The system root cannot be copied.');
  assertCreatableParent(fs, targetParentId);
  if (source.type === 'folder' && (targetParentId === id || isDescendant(fs, id, targetParentId))) {
    throw new FileSystemError('A folder cannot be copied into itself.');
  }
  const desired = assertValidName(options.name ?? source.name);
  const clash = findChild(fs, targetParentId, desired);
  let name = desired;
  if (clash) {
    if (!options.autoRename) throw new FileSystemError(`"${desired}" already exists in this folder.`);
    name = uniqueName(fs, targetParentId, desired, source.type);
  }
  const now = Date.now();
  const { nodes, root } = cloneSubtree(fs, id, targetParentId, name, now);
  return { fs: { ...fs, nodes: { ...fs.nodes, ...nodes } }, node: root };
}

/** Copy a node inside its current folder with a numbered name like "Notes (2)". */
export function duplicateNode(fs: FileSystemState, id: string): { fs: FileSystemState; node: FSNode } {
  const source = fs.nodes[id];
  if (!source || isNodeTrashed(fs, id)) throw new FileSystemError('That item no longer exists.');
  if (source.id === fs.rootId) throw new FileSystemError('The system root cannot be duplicated.');
  if (!source.parentId) throw new FileSystemError('That item has no parent folder.');
  return copyNode(fs, id, source.parentId, { autoRename: true });
}

/**
 * Move a file or folder into another folder (or rename it in place by passing
 * both targetParentId and options.name). Cycles and duplicate names are rejected.
 */
export function moveNode(
  fs: FileSystemState,
  id: string,
  targetParentId: string,
  options: { name?: string } = {},
): { fs: FileSystemState; node: FSNode } {
  const source = fs.nodes[id];
  if (!source || isNodeTrashed(fs, id)) throw new FileSystemError('That item no longer exists.');
  if (source.id === fs.rootId) throw new FileSystemError('The system root cannot be moved.');
  assertCreatableParent(fs, targetParentId);
  if (source.type === 'folder' && (targetParentId === id || isDescendant(fs, id, targetParentId))) {
    throw new FileSystemError('A folder cannot be moved into itself.');
  }
  const desired = assertValidName(options.name ?? source.name);
  if (source.parentId === targetParentId && source.name === desired) {
    return { fs, node: source };
  }
  const clash = findChild(fs, targetParentId, desired);
  if (clash && clash.id !== id) {
    throw new FileSystemError(`"${desired}" already exists in this folder.`);
  }
  const moved: FSNode = { ...source, name: desired, parentId: targetParentId, updatedAt: Date.now() };
  return { fs: { ...fs, nodes: { ...fs.nodes, [id]: moved } }, node: moved };
}

/** Human-readable size of a node's content in bytes (UTF-8). */
export function nodeByteSize(node: FSNode): number {
  if (node.type !== 'file') return 0;
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(node.content).length;
  return node.content.length * 2;
}

/** Total bytes stored in the virtual filesystem's file contents. */
export function totalContentBytes(fs: FileSystemState): number {
  let total = 0;
  for (const node of Object.values(fs.nodes)) {
    if (node.type === 'file' && !isNodeTrashed(fs, node.id)) total += nodeByteSize(node);
  }
  return total;
}
