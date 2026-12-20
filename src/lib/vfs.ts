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
  if (/[\u0000-\u001f]/.test(name)) throw new FileSystemError('Names cannot contain control characters.');
  if (name.length > 80) throw new FileSystemError('Names must be 80 characters or fewer.');
  return name;
}

export function getChildren(fs: FileSystemState, folderId: string): FSNode[] {
  return Object.values(fs.nodes)
    .filter((node) => node.parentId === folderId)
    .sort((a, b) => {
      if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true });
    });
}

export function findChild(fs: FileSystemState, parentId: string, name: string): FSNode | undefined {
  const lowered = name.toLowerCase();
  return Object.values(fs.nodes).find(
    (node) => node.parentId === parentId && node.name.toLowerCase() === lowered,
  );
}

export function getNode(fs: FileSystemState, id: string): FSNode | undefined {
  return fs.nodes[id];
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

export function createFolder(
  fs: FileSystemState,
  parentId: string,
  rawName: string,
): { fs: FileSystemState; node: FSNode } {
  const parent = fs.nodes[parentId];
  if (!parent) throw new FileSystemError('The destination folder no longer exists.');
  if (parent.type !== 'folder') throw new FileSystemError('Files cannot contain other items.');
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
  const parent = fs.nodes[parentId];
  if (!parent) throw new FileSystemError('The destination folder no longer exists.');
  if (parent.type !== 'folder') throw new FileSystemError('Files cannot contain other items.');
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
    if (node.id === fs.rootId) continue;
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
  while (current?.parentId) {
    if (current.parentId === ancestorId) return true;
    current = fs.nodes[current.parentId];
  }
  return false;
}
