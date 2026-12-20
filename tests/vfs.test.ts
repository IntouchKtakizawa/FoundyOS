import { describe, expect, it } from 'vitest';
import { createDefaultFileSystem } from '../src/lib/defaultData';
import {
  FileSystemError,
  assertValidName,
  baseName,
  createFile,
  createFolder,
  createFolderAtPath,
  deleteNode,
  ensureFileAtPath,
  findChild,
  getChildren,
  getNodeByPath,
  getNodePath,
  getSubtreeIds,
  isDescendant,
  normalizePath,
  parentPath,
  renameNode,
  resolveParent,
  resolvePath,
  searchNodes,
  uniqueName,
  writeFile,
} from '../src/lib/vfs';

describe('path helpers', () => {
  it('normalizes repeated slashes, dots and parent segments', () => {
    expect(normalizePath('/home//foundy/./Desktop/')).toBe('/home/foundy/Desktop');
    expect(normalizePath('/home/foundy/Projects/../Documents')).toBe('/home/foundy/Documents');
    expect(normalizePath('/../../..')).toBe('/');
    expect(normalizePath('')).toBe('/');
    expect(normalizePath('relative/path')).toBe('/relative/path');
  });

  it('resolves absolute, relative and tilde paths against the cwd', () => {
    expect(resolvePath('/home/foundy', 'Desktop')).toBe('/home/foundy/Desktop');
    expect(resolvePath('/home/foundy/Desktop', '..')).toBe('/home/foundy');
    expect(resolvePath('/home/foundy/Desktop', '~')).toBe('/home/foundy');
    expect(resolvePath('/home/foundy/Desktop', '~/Documents/a.txt')).toBe('/home/foundy/Documents/a.txt');
    expect(resolvePath('/home/foundy', '/etc/hosts')).toBe('/etc/hosts');
    expect(resolvePath('/home/foundy', '')).toBe('/home/foundy');
    expect(resolvePath('/', 'home')).toBe('/home');
    expect(resolvePath('/home/foundy/Documents', '../Pictures')).toBe('/home/foundy/Pictures');
  });

  it('derives parent paths and base names', () => {
    expect(parentPath('/home/foundy/Desktop')).toBe('/home/foundy');
    expect(parentPath('/home')).toBe('/');
    expect(parentPath('/')).toBe('/');
    expect(baseName('/home/foundy/Welcome.md')).toBe('Welcome.md');
    expect(baseName('/')).toBe('/');
  });

  it('validates item names', () => {
    expect(assertValidName('  Notes.txt  ')).toBe('Notes.txt');
    expect(assertValidName('a'.repeat(80))).toHaveLength(80);
    expect(() => assertValidName('   ')).toThrow(FileSystemError);
    expect(() => assertValidName('.')).toThrow('reserved');
    expect(() => assertValidName('..')).toThrow('reserved');
    expect(() => assertValidName('a/b')).toThrow('slashes');
    expect(() => assertValidName('a\\b')).toThrow('slashes');
    expect(() => assertValidName('bad\u0007name')).toThrow('control characters');
    expect(() => assertValidName('a'.repeat(81))).toThrow('80 characters');
  });
});

describe('lookups on the seeded filesystem', () => {
  const fs = createDefaultFileSystem();

  it('seeds the expected folders and files', () => {
    expect(fs.rootId).toBe('root');
    expect(getNodeByPath(fs, '/home/foundy/Desktop/Welcome.md')?.id).toBe('file-welcome');
    expect(getNodeByPath(fs, '/home/foundy/Projects/hello.txt')?.id).toBe('file-hello');
    expect(getNodeByPath(fs, '/home/foundy/Music')?.type).toBe('folder');
    expect(getNodeByPath(fs, '/home/foundy/Missing')).toBeUndefined();
    expect(getNodeByPath(fs, '/home/foundy/Desktop/Welcome.md/nope')).toBeUndefined();
  });

  it('finds children case-insensitively and sorts folders first', () => {
    expect(findChild(fs, 'desktop', 'welcome.MD')?.id).toBe('file-welcome');
    expect(findChild(fs, 'desktop', 'missing')).toBeUndefined();
    expect(getChildren(fs, 'user').map((node) => node.name)).toEqual([
      'Desktop',
      'Documents',
      'Downloads',
      'Music',
      'Pictures',
      'Projects',
    ]);
    expect(getChildren(fs, 'desktop').map((node) => node.name)).toEqual(['To do.txt', 'Welcome.md']);
    expect(getChildren(fs, 'file-welcome')).toEqual([]);
  });

  it('builds absolute paths from ids', () => {
    expect(getNodePath(fs, 'file-welcome')).toBe('/home/foundy/Desktop/Welcome.md');
    expect(getNodePath(fs, 'user')).toBe('/home/foundy');
    expect(getNodePath(fs, 'root')).toBe('/');
    expect(getNodePath(fs, 'missing')).toBe('/');
  });

  it('collects subtree ids and detects descendants', () => {
    expect(new Set(getSubtreeIds(fs, 'desktop'))).toEqual(new Set(['desktop', 'file-welcome', 'file-todo']));
    expect(getSubtreeIds(fs, 'file-welcome')).toEqual(['file-welcome']);
    expect(isDescendant(fs, 'user', 'file-welcome')).toBe(true);
    expect(isDescendant(fs, 'root', 'file-welcome')).toBe(true);
    expect(isDescendant(fs, 'desktop', 'file-hello')).toBe(false);
    expect(isDescendant(fs, 'desktop', 'desktop')).toBe(false);
  });

  it('search ranks exact, prefix and substring matches with folders first on ties', () => {
    expect(searchNodes(fs, '   ')).toEqual([]);
    expect(searchNodes(fs, 'welcome').map((node) => node.name)).toEqual(['Welcome.md']);
    expect(searchNodes(fs, 'do').map((node) => node.name)).toEqual(['Documents', 'Downloads', 'To do.txt']);
    expect(searchNodes(fs, 'HOME')[0]).toMatchObject({ name: 'home', type: 'folder' });
    expect(searchNodes(fs, 'o', 2)).toHaveLength(2);
  });
});

describe('createFolder / createFile', () => {
  it('creates a folder without mutating the input state', () => {
    const fs = createDefaultFileSystem();
    const snapshot = JSON.stringify(fs);
    const { fs: next, node } = createFolder(fs, 'desktop', '  Notes  ');
    expect(node).toMatchObject({ name: 'Notes', type: 'folder', parentId: 'desktop', content: '' });
    expect(next.nodes[node.id]).toEqual(node);
    expect(next).not.toBe(fs);
    expect(JSON.stringify(fs)).toBe(snapshot);
    expect(getChildren(next, 'desktop').map((child) => child.name)).toEqual(['Notes', 'To do.txt', 'Welcome.md']);
  });

  it('creates files with optional content', () => {
    const fs = createDefaultFileSystem();
    const { fs: next, node } = createFile(fs, 'documents', 'draft.md', '# Draft');
    expect(node).toMatchObject({ name: 'draft.md', type: 'file', parentId: 'documents', content: '# Draft' });
    expect(getNodeByPath(next, '/home/foundy/Documents/draft.md')?.id).toBe(node.id);
    expect(fs.nodes[node.id]).toBeUndefined();
  });

  it('rejects duplicates, invalid names, missing parents and file parents', () => {
    const fs = createDefaultFileSystem();
    expect(() => createFolder(fs, 'desktop', 'welcome.md')).toThrow('"welcome.md" already exists in this folder.');
    expect(() => createFile(fs, 'desktop', 'Welcome.md')).toThrow('already exists');
    expect(() => createFolder(fs, 'desktop', '')).toThrow('empty');
    expect(() => createFolder(fs, 'desktop', 'a/b')).toThrow('slashes');
    expect(() => createFolder(fs, 'nope', 'X')).toThrow('destination folder no longer exists');
    expect(() => createFile(fs, 'file-welcome', 'x.txt')).toThrow('Files cannot contain other items');
    expect(() => createFolder(fs, 'file-welcome', 'X')).toThrow('Files cannot contain other items');
  });
});

describe('uniqueName', () => {
  const fs = createDefaultFileSystem();

  it('keeps free names untouched', () => {
    expect(uniqueName(fs, 'desktop', 'Notes.txt', 'file')).toBe('Notes.txt');
    expect(uniqueName(fs, 'desktop', 'Archive', 'folder')).toBe('Archive');
  });

  it('appends counters before the extension for files and at the end for folders', () => {
    expect(uniqueName(fs, 'desktop', 'Welcome.md', 'file')).toBe('Welcome (2).md');
    expect(uniqueName(fs, 'documents', 'Ideas.txt', 'file')).toBe('Ideas (2).txt');
    expect(uniqueName(fs, 'user', 'Desktop', 'folder')).toBe('Desktop (2)');
    // A folder named like a file keeps the dot in its name and counts at the end.
    expect(uniqueName(fs, 'documents', 'Ideas.txt', 'folder')).toBe('Ideas.txt (2)');
  });

  it('handles dotfiles and validates the name', () => {
    const withDotfile = createFile(fs, 'desktop', '.env', 'A=1').fs;
    expect(uniqueName(withDotfile, 'desktop', '.env', 'file')).toBe('.env (2)');
    expect(() => uniqueName(fs, 'desktop', '  ', 'file')).toThrow('empty');
  });

  it('keeps counting past existing counters', () => {
    let next = createFile(fs, 'desktop', 'Note.txt').fs;
    next = createFile(next, 'desktop', 'Note (2).txt').fs;
    expect(uniqueName(next, 'desktop', 'Note.txt', 'file')).toBe('Note (3).txt');
  });
});

describe('renameNode', () => {
  const fs = createDefaultFileSystem();

  it('renames a node and returns a new state', () => {
    const next = renameNode(fs, 'file-ideas', 'Weekend.txt');
    expect(next.nodes['file-ideas'].name).toBe('Weekend.txt');
    expect(fs.nodes['file-ideas'].name).toBe('Ideas.txt');
  });

  it('returns the same state when the name is unchanged', () => {
    expect(renameNode(fs, 'file-ideas', 'Ideas.txt')).toBe(fs);
  });

  it('allows changing letter case of the same node', () => {
    expect(renameNode(fs, 'file-ideas', 'ideas.TXT').nodes['file-ideas'].name).toBe('ideas.TXT');
  });

  it('rejects collisions with siblings, root, missing nodes and invalid names', () => {
    expect(() => renameNode(fs, 'file-ideas', 'Getting Started.txt')).toThrow('already exists');
    expect(() => renameNode(fs, 'root', 'System')).toThrow('root cannot be renamed');
    expect(() => renameNode(fs, 'missing', 'X')).toThrow('no longer exists');
    expect(() => renameNode(fs, 'file-ideas', 'a/b')).toThrow('slashes');
  });

  it('allows reusing a name from a different folder', () => {
    const next = renameNode(fs, 'file-ideas', 'Welcome.md');
    expect(next.nodes['file-ideas'].name).toBe('Welcome.md');
  });
});

describe('deleteNode', () => {
  const fs = createDefaultFileSystem();

  it('removes a file', () => {
    const next = deleteNode(fs, 'file-ideas');
    expect(next.nodes['file-ideas']).toBeUndefined();
    expect(fs.nodes['file-ideas']).toBeDefined();
    expect(getChildren(next, 'documents').map((node) => node.name)).toEqual(['Getting Started.txt']);
  });

  it('removes nested folders recursively', () => {
    let next = fs;
    const deep = createFolderAtPath(next, '/home/foundy/Projects/App/src/components', true);
    next = deep.fs;
    next = createFile(next, deep.node.id, 'Button.tsx', 'export {}').fs;
    const appFolder = getNodeByPath(next, '/home/foundy/Projects/App');
    expect(appFolder).toBeDefined();
    const after = deleteNode(next, appFolder!.id);
    expect(getNodeByPath(after, '/home/foundy/Projects/App')).toBeUndefined();
    expect(getNodeByPath(after, '/home/foundy/Projects/App/src/components/Button.tsx')).toBeUndefined();
    expect(getNodeByPath(after, '/home/foundy/Projects/hello.txt')).toBeDefined();
  });

  it('refuses to delete the root or a missing node', () => {
    expect(() => deleteNode(fs, 'root')).toThrow('root cannot be deleted');
    expect(() => deleteNode(fs, 'missing')).toThrow('no longer exists');
  });
});

describe('writeFile', () => {
  const fs = createDefaultFileSystem();

  it('replaces file content on a new state', () => {
    const next = writeFile(fs, 'file-hello', 'Updated\n');
    expect(next.nodes['file-hello'].content).toBe('Updated\n');
    expect(fs.nodes['file-hello'].content).toBe('Hello from FoundyOS!\n');
  });

  it('rejects folders and missing nodes', () => {
    expect(() => writeFile(fs, 'documents', 'x')).toThrow('Only files can contain text');
    expect(() => writeFile(fs, 'missing', 'x')).toThrow('no longer exists');
  });
});

describe('createFolderAtPath', () => {
  const fs = createDefaultFileSystem();

  it('creates a single folder in an existing parent', () => {
    const { fs: next, node } = createFolderAtPath(fs, '/home/foundy/Projects/App');
    expect(node).toMatchObject({ name: 'App', type: 'folder', parentId: 'projects' });
    expect(getNodeByPath(next, '/home/foundy/Projects/App')?.id).toBe(node.id);
  });

  it('requires parents to exist without -p', () => {
    expect(() => createFolderAtPath(fs, '/home/foundy/Projects/App/src')).toThrow('No such file or directory');
  });

  it('creates missing intermediate folders with parents=true', () => {
    const { fs: next, node } = createFolderAtPath(fs, '/home/foundy/Projects/App/src/components', true);
    expect(node.name).toBe('components');
    expect(getNodeByPath(next, '/home/foundy/Projects/App/src')?.type).toBe('folder');
    expect(getNodeByPath(next, '/home/foundy/Projects/App')?.type).toBe('folder');
  });

  it('treats an existing folder as success only with parents=true', () => {
    expect(() => createFolderAtPath(fs, '/home/foundy/Projects')).toThrow('File exists');
    const result = createFolderAtPath(fs, '/home/foundy/Projects', true);
    expect(result.fs).toBe(fs);
    expect(result.node.id).toBe('projects');
  });

  it('rejects paths that run through a file or target the root', () => {
    expect(() => createFolderAtPath(fs, '/home/foundy/Desktop/Welcome.md/child', true)).toThrow('Not a directory');
    expect(() => createFolderAtPath(fs, '/home/foundy/Desktop/Welcome.md')).toThrow('Not a directory');
    expect(() => createFolderAtPath(fs, '/', true)).toThrow('File exists');
  });
});

describe('resolveParent / ensureFileAtPath', () => {
  const fs = createDefaultFileSystem();

  it('resolves the parent folder and file name for a path', () => {
    expect(resolveParent(fs, '/home/foundy/Desktop/notes.txt')).toMatchObject({
      parent: { id: 'desktop' },
      name: 'notes.txt',
    });
    expect(() => resolveParent(fs, '/')).toThrow('Is a directory');
    expect(() => resolveParent(fs, '/home/foundy/Nope/x.txt')).toThrow('No such file or directory');
    expect(() => resolveParent(fs, '/home/foundy/Desktop/Welcome.md/x.txt')).toThrow('Not a directory');
  });

  it('creates a missing file and reuses an existing one', () => {
    const created = ensureFileAtPath(fs, '/home/foundy/Documents/new.txt', 'hi');
    expect(created.node).toMatchObject({ name: 'new.txt', content: 'hi', parentId: 'documents' });
    expect(created.fs).not.toBe(fs);

    const reused = ensureFileAtPath(created.fs, '/home/foundy/Documents/new.txt', 'ignored');
    expect(reused.fs).toBe(created.fs);
    expect(reused.node.id).toBe(created.node.id);
    expect(reused.node.content).toBe('hi');
  });

  it('rejects folders and missing parents', () => {
    expect(() => ensureFileAtPath(fs, '/home/foundy/Documents')).toThrow('Is a directory');
    expect(() => ensureFileAtPath(fs, '/home/foundy/Nope/file.txt')).toThrow('No such file or directory');
  });
});
