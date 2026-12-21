import { describe, expect, it } from 'vitest';
import { createDefaultFileSystem } from '../src/lib/defaultData';
import {
  FileSystemError,
  copyNode,
  deleteFromTrash,
  duplicateNode,
  emptyTrash,
  getChildren,
  getNodeByPath,
  getTrashedNodes,
  getSubtreeIds,
  isNodeTrashed,
  moveNode,
  nodeByteSize,
  renameNode,
  restoreFromTrash,
  searchNodes,
  totalContentBytes,
  trashNode,
  writeFile,
} from '../src/lib/vfs';

describe('trash', () => {
  it('moves a file to the trash without destroying it', () => {
    const fs = createDefaultFileSystem();
    const next = trashNode(fs, 'file-ideas');
    expect(next).not.toBe(fs);
    expect(isNodeTrashed(next, 'file-ideas')).toBe(true);
    expect(next.nodes['file-ideas'].trashedAt).toBeTypeOf('number');
    // Hidden from normal access.
    expect(getChildren(next, 'documents').map((node) => node.name)).not.toContain('Ideas.txt');
    expect(getNodeByPath(next, '/home/foundy/Documents/Ideas.txt')).toBeUndefined();
    expect(searchNodes(next, 'ideas')).toEqual([]);
    expect(getTrashedNodes(next).map((node) => node.id)).toEqual(['file-ideas']);
  });

  it('hides a trashed folder and its whole subtree, then restores it intact', () => {
    const fs = createDefaultFileSystem();
    const trashed = trashNode(fs, 'documents');
    expect(isNodeTrashed(trashed, 'file-ideas')).toBe(true);
    expect(isNodeTrashed(trashed, 'file-getting-started')).toBe(true);
    expect(getNodeByPath(trashed, '/home/foundy/Documents/Ideas.txt')).toBeUndefined();
    expect(searchNodes(trashed, 'ideas')).toEqual([]);
    // Only the top of the trashed subtree is listed in the Trash.
    expect(getTrashedNodes(trashed).map((node) => node.id)).toEqual(['documents']);

    const restored = restoreFromTrash(trashed, 'documents');
    expect(restored.node.name).toBe('Documents');
    expect(getNodeByPath(restored.fs, '/home/foundy/Documents/Ideas.txt')?.id).toBe('file-ideas');
    expect(getTrashedNodes(restored.fs)).toEqual([]);
  });

  it('auto-renames on restore when the original name was taken again', () => {
    const fs = createDefaultFileSystem();
    const trashed = trashNode(fs, 'file-ideas');
    const restored = restoreFromTrash(trashed, 'file-ideas');
    // Simulate a new "Ideas.txt" created after the original went to the Trash.
    const clash = { ...restored.fs, nodes: { ...restored.fs.nodes } };
    clash.nodes['file-ideas'] = { ...clash.nodes['file-ideas'], trashedAt: Date.now() };
    clash.nodes['new-ideas'] = { ...clash.nodes['file-ideas'], id: 'new-ideas', trashedAt: undefined, name: 'Ideas.txt' };
    const again = restoreFromTrash(clash, 'file-ideas');
    expect(again.node.name).toBe('Ideas (2).txt');
    expect(getChildren(again.fs, 'documents').map((node) => node.name)).toContain('Ideas (2).txt');
  });

  it('rejects invalid trash operations', () => {
    const fs = createDefaultFileSystem();
    expect(() => trashNode(fs, 'root')).toThrow('root cannot be deleted');
    expect(() => trashNode(fs, 'missing')).toThrow('no longer exists');
    const trashed = trashNode(fs, 'file-ideas');
    expect(() => trashNode(trashed, 'file-ideas')).toThrow('already in the Trash');
    expect(() => restoreFromTrash(fs, 'file-ideas')).toThrow('not in the Trash');
    expect(() => deleteFromTrash(fs, 'file-ideas')).toThrow('Only items in the Trash');
  });

  it('blocks rename and write on trashed items', () => {
    const trashed = trashNode(createDefaultFileSystem(), 'file-ideas');
    expect(() => renameNode(trashed, 'file-ideas', 'Other.txt')).toThrow('Restore this item');
    expect(() => writeFile(trashed, 'file-ideas', 'x')).toThrow('Restore this file');
  });

  it('permanently deletes one trashed item with its subtree, but never active items', () => {
    const fs = createDefaultFileSystem();
    const trashed = trashNode(fs, 'projects');
    const after = deleteFromTrash(trashed, 'projects');
    expect(after.nodes['projects']).toBeUndefined();
    expect(after.nodes['file-hello']).toBeUndefined();
    expect(() => deleteFromTrash(fs, 'projects')).toThrow('Only items in the Trash');
  });

  it('empties the trash without touching active items', () => {
    const fs = createDefaultFileSystem();
    const trashed = trashNode(trashNode(fs, 'projects'), 'file-ideas');
    const emptied = emptyTrash(trashed);
    expect(getTrashedNodes(emptied)).toEqual([]);
    expect(emptied.nodes['projects']).toBeUndefined();
    expect(emptied.nodes['file-hello']).toBeUndefined();
    expect(emptied.nodes['file-ideas']).toBeUndefined();
    expect(emptied.nodes['file-welcome']).toBeDefined();
    expect(emptied.nodes['documents']).toBeDefined();
    expect(emptyTrash(fs)).toBe(fs);
  });
});

describe('copy and move', () => {
  it('copies a file into another folder', () => {
    const fs = createDefaultFileSystem();
    const { fs: next, node } = copyNode(fs, 'file-hello', 'documents');
    expect(node).toMatchObject({ name: 'hello.txt', type: 'file', parentId: 'documents', content: 'Hello from FoundyOS!\n' });
    expect(node.id).not.toBe('file-hello');
    expect(getNodeByPath(next, '/home/foundy/Documents/hello.txt')?.id).toBe(node.id);
    // The source stays untouched.
    expect(getNodeByPath(next, '/home/foundy/Projects/hello.txt')?.id).toBe('file-hello');
  });

  it('supports a new name, numbered duplicates and rejects clashes', () => {
    const fs = createDefaultFileSystem();
    const renamed = copyNode(fs, 'file-hello', 'documents', { name: 'greeting.txt' });
    expect(renamed.node.name).toBe('greeting.txt');
    expect(() => copyNode(renamed.fs, 'file-hello', 'documents', { name: 'greeting.txt' })).toThrow('already exists');
    const auto = copyNode(renamed.fs, 'file-hello', 'documents', { name: 'greeting.txt', autoRename: true });
    expect(auto.node.name).toBe('greeting (2).txt');

    const dup = duplicateNode(renamed.fs, 'file-hello');
    expect(dup.node).toMatchObject({ name: 'hello (2).txt', parentId: 'projects' });
    expect(getSubtreeIds(dup.fs, 'projects')).toHaveLength(3);
  });

  it('copies folders recursively with new ids', () => {
    const fs = createDefaultFileSystem();
    const { fs: next, node } = copyNode(fs, 'documents', 'desktop', { name: 'Docs backup' });
    expect(node.type).toBe('folder');
    const copyIdeas = getNodeByPath(next, '/home/foundy/Desktop/Docs backup/Ideas.txt');
    expect(copyIdeas?.content).toContain('Weekend project ideas');
    expect(copyIdeas?.id).not.toBe('file-ideas');
    expect(getChildren(next, node.id)).toHaveLength(2);
  });

  it('refuses to copy a folder into itself or a descendant, and refuses the root', () => {
    const fs = createDefaultFileSystem();
    expect(() => copyNode(fs, 'documents', 'documents')).toThrow('cannot be copied into itself');
    expect(() => copyNode(fs, 'home', 'documents')).toThrow('cannot be copied into itself');
    expect(() => copyNode(fs, 'root', 'documents')).toThrow('root cannot be copied');
    expect(() => copyNode(fs, 'file-hello', 'file-hello')).toThrow('Files cannot contain');
  });

  it('moves and renames files and folders', () => {
    const fs = createDefaultFileSystem();
    const moved = moveNode(fs, 'file-hello', 'documents');
    expect(moved.node.parentId).toBe('documents');
    expect(getNodeByPath(moved.fs, '/home/foundy/Projects/hello.txt')).toBeUndefined();
    expect(getNodeByPath(moved.fs, '/home/foundy/Documents/hello.txt')?.id).toBe('file-hello');

    const renamed = moveNode(moved.fs, 'file-hello', 'documents', { name: 'renamed.txt' });
    expect(renamed.node.name).toBe('renamed.txt');
    expect(moveNode(renamed.fs, 'file-hello', 'documents', { name: 'renamed.txt' }).fs).toBe(renamed.fs);

    const folder = moveNode(moved.fs, 'projects', 'desktop');
    expect(getNodeByPath(folder.fs, '/home/foundy/Desktop/Projects')?.id).toBe('projects');
  });

  it('rejects move cycles, duplicate names and moving the root', () => {
    const fs = createDefaultFileSystem();
    expect(() => moveNode(fs, 'documents', 'documents')).toThrow('cannot be moved into itself');
    expect(() => moveNode(fs, 'home', 'documents')).toThrow('cannot be moved into itself');
    expect(() => moveNode(fs, 'file-hello', 'documents', { name: 'Ideas.txt' })).toThrow('already exists');
    expect(() => moveNode(fs, 'root', 'documents')).toThrow('root cannot be moved');
    expect(() => moveNode(fs, 'missing', 'documents')).toThrow('no longer exists');
  });
});

describe('size helpers', () => {
  it('measures file content bytes for active files only', () => {
    const fs = createDefaultFileSystem();
    const hello = fs.nodes['file-hello'];
    expect(nodeByteSize(hello)).toBe(21);
    expect(nodeByteSize(fs.nodes['projects'])).toBe(0);
    const before = totalContentBytes(fs);
    expect(before).toBeGreaterThan(21);
    const trashed = trashNode(fs, 'file-hello');
    expect(totalContentBytes(trashed)).toBe(before - 21);
  });
});

describe('FileSystemError type', () => {
  it('is thrown for invalid operations', () => {
    expect(() => trashNode(createDefaultFileSystem(), 'root')).toThrow(FileSystemError);
  });
});
