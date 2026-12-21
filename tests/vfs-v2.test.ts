import { describe, expect, it } from 'vitest';
import { createDefaultFileSystem } from '../src/lib/defaultData';
import {
  HOME_PATH,
  FileSystemError,
  copyNode,
  createBinaryFile,
  createFile,
  createFolder,
  deleteNode,
  duplicateNode,
  filesystemStats,
  findChild,
  getChildren,
  getNodeByPath,
  getNodePath,
  getSubtreeIds,
  isDescendant,
  moveNode,
  restoreSubtree,
  snapshotSubtree,
  uniqueName,
} from '../src/lib/vfs';
import type { FileSystemState } from '../src/types';

function home(fs: FileSystemState) {
  const node = getNodeByPath(fs, HOME_PATH);
  if (!node) throw new Error('home missing');
  return node;
}

function sample() {
  let fs = createDefaultFileSystem();
  const root = home(fs);
  const created = (name: string) => {
    const result = createFolder(fs, root.id, name);
    fs = result.fs;
    return result.node;
  };
  const project = created('Work');
  const demo = created('Demo2');
  let result = createFile(fs, demo.id, 'index.txt', 'hello');
  fs = result.fs;
  const a = result.node;
  result = createFolder(fs, demo.id, 'src');
  fs = result.fs;
  const nested = result.node;
  result = createFile(fs, nested.id, 'main.ts', 'export const x = 1;');
  fs = result.fs;
  const b = result.node;
  return { fs, rootId: root.id, projectId: project.id, demoId: demo.id, nestedId: nested.id, aId: a.id, bId: b.id };
}

describe('vfs copy, move and duplicate', () => {
  it('deep-copies a folder with fresh ids and independent content', () => {
    const { fs, demoId, projectId, aId, bId } = sample();
    const before = Object.keys(fs.nodes).length;
    const result = copyNode(fs, demoId, projectId, { name: 'Demo Copy' });
    expect(result.node.name).toBe('Demo Copy');
    expect(result.node.id).not.toBe(demoId);
    expect(Object.keys(result.fs.nodes).length).toBe(before + 4);
    expect(result.idMap[demoId]).toBe(result.node.id);
    expect(result.idMap[aId]).not.toBe(aId);
    expect(result.idMap[bId]).not.toBe(bId);
    // Source stays untouched and the copy keeps the same tree and contents.
    expect(getNodePath(fs, demoId)).toBe(`${HOME_PATH}/Demo2`);
    const copyFile = getNode(result.fs, result.idMap[aId]);
    expect(copyFile?.content).toBe('hello');
    expect(getNodePath(result.fs, result.idMap[bId])).toBe(`${HOME_PATH}/Work/Demo Copy/src/main.ts`);
  });

  it('refuses name clashes unless unique naming is requested', () => {
    const { fs, demoId, projectId } = sample();
    const first = copyNode(fs, demoId, projectId);
    expect(() => copyNode(first.fs, demoId, projectId)).toThrow(FileSystemError);
    const second = copyNode(first.fs, demoId, projectId, { unique: true });
    expect(second.node.name).toBe('Demo2 (2)');
  });

  it('refuses to copy or move a folder into its own subtree and the root', () => {
    const { fs, demoId, nestedId, rootId } = sample();
    expect(() => copyNode(fs, demoId, demoId)).toThrow(/cannot be copied into itself/);
    expect(() => copyNode(fs, demoId, nestedId)).toThrow(/cannot be copied into itself/);
    expect(() => copyNode(fs, rootId, rootId)).toThrow(/cannot be copied into itself/);
    expect(() => copyNode(fs, fs.rootId, rootId)).toThrow(/root cannot be copied/);
    expect(() => moveNode(fs, demoId, nestedId)).toThrow(/cannot be moved into itself/);
    expect(() => moveNode(fs, rootId, demoId)).toThrow(/cannot be moved into itself/);
    expect(() => moveNode(fs, fs.rootId, demoId)).toThrow(/root cannot be moved/);
  });

  it('moves a subtree preserving ids, and rejects clashes in the destination', () => {
    const { fs, demoId, projectId, bId } = sample();
    const moved = moveNode(fs, demoId, projectId);
    expect(moved.nodes[demoId].parentId).toBe(projectId);
    expect(getNodePath(moved, bId)).toBe(`${HOME_PATH}/Work/Demo2/src/main.ts`);
    // Moving onto an existing name fails instead of overwriting.
    expect(() => moveNode(moved, bId, projectId, 'Demo2')).toThrow(FileSystemError);
    // Moving to the same place is a no-op that returns the same object.
    const same = moveNode(moved, demoId, projectId);
    expect(same).toBe(moved);
  });

  it('duplicates beside the original using the "Name (2)" scheme', () => {
    const { fs, aId, demoId } = sample();
    const one = duplicateNode(fs, aId);
    expect(one.node.name).toBe('index (2).txt');
    expect(one.node.parentId).toBe(demoId);
    const two = duplicateNode(one.fs, aId);
    expect(two.node.name).toBe('index (3).txt');
    expect(findChild(two.fs, demoId, 'index.txt')?.id).toBe(aId);
  });

  it('detects descendants correctly', () => {
    const { fs, demoId, nestedId, projectId } = sample();
    expect(isDescendant(fs, demoId, nestedId)).toBe(true);
    expect(isDescendant(fs, nestedId, demoId)).toBe(false);
    expect(isDescendant(fs, demoId, projectId)).toBe(false);
  });
});

describe('vfs binary metadata and Recycle Bin snapshots', () => {
  it('creates binary files pointing at IndexedDB storage', () => {
    const { fs, demoId } = sample();
    const { fs: next, node } = createBinaryFile(fs, demoId, 'photo.png', { mime: 'image/png', size: 2048.4 });
    expect(node.storage).toBe('idb');
    expect(node.binary).toBe(true);
    expect(node.mime).toBe('image/png');
    expect(node.size).toBe(2048);
    expect(node.content).toBe('');
    expect(() => createBinaryFile(next, demoId, 'photo.png', { mime: 'image/png', size: 1 })).toThrow(/already exists/);
  });

  it('snapshots a subtree, deletes it, and restores it without overwriting anything', () => {
    const { fs, demoId, aId, bId, rootId } = sample();
    const snapshot = snapshotSubtree(fs, demoId);
    expect(Object.keys(snapshot).sort()).toEqual([demoId, aId, bId, fs.nodes[bId].parentId].sort());
    const without = deleteNode(fs, demoId);
    expect(getNode(without, demoId)).toBeUndefined();
    expect(getNode(without, bId)).toBeUndefined();
    expect(() => deleteNode(without, fs.rootId)).toThrow(/root cannot be deleted/);

    const restored = restoreSubtree(without, demoId, snapshot, rootId);
    expect(restored.node.name).toBe('Demo2');
    expect(getNodePath(restored.fs, bId)).toBe(`${HOME_PATH}/Demo2/src/main.ts`);

    // A second copy with the same name is restored beside the first, never over it.
    const second = restoreSubtree(restored.fs, demoId, snapshot, rootId);
    expect(second.node.name).toBe('Demo2 (2)');
    expect(second.node.id).not.toBe(restored.node.id);
    expect(getChildren(second.fs, rootId).filter((child) => child.name.startsWith('Demo2'))).toHaveLength(2);
  });

  it('restores into a folder that already holds a clashing id by assigning fresh ids', () => {
    const { fs, demoId, rootId } = sample();
    const snapshot = snapshotSubtree(fs, demoId);
    const renamed = { ...fs, nodes: { ...fs.nodes, [demoId]: { ...fs.nodes[demoId], name: 'Moved Away' } } };
    const restored = restoreSubtree(renamed, demoId, snapshot, rootId);
    expect(restored.node.id).not.toBe(demoId);
    expect(restored.node.name).toBe('Demo2');
    expect(renamed.nodes[demoId].name).toBe('Moved Away');
  });

  it('rejects incomplete snapshots and missing targets', () => {
    const { fs, demoId, rootId, aId } = sample();
    expect(() => restoreSubtree(fs, 'missing', {}, rootId)).toThrow(/incomplete/);
    expect(() => restoreSubtree(fs, demoId, snapshotSubtree(fs, demoId), 'missing')).toThrow(/original folder/);
    expect(() => restoreSubtree(fs, demoId, snapshotSubtree(fs, demoId), aId)).toThrow(/restored into a folder/);
  });

  it('reports stats and unique names', () => {
    const { fs, demoId } = sample();
    const stats = filesystemStats(fs);
    expect(stats.files).toBeGreaterThanOrEqual(2);
    expect(stats.folders).toBeGreaterThanOrEqual(1);
    expect(stats.textBytes).toBeGreaterThan(0);
    const binary = createBinaryFile(fs, demoId, 'big.bin', { mime: 'application/octet-stream', size: 999_999 }).fs;
    expect(filesystemStats(binary).textBytes).toBe(stats.textBytes);

    expect(uniqueName(fs, demoId, 'index.txt', 'file')).toBe('index (2).txt');
    expect(uniqueName(fs, demoId, 'fresh', 'folder')).toBe('fresh');
    expect(() => uniqueName(fs, demoId, '   ', 'file')).toThrow();
  });

  it('collects whole subtree ids', () => {
    const { fs, demoId } = sample();
    expect(getSubtreeIds(fs, demoId)).toHaveLength(4);
  });
});

function getNode(fs: FileSystemState, id: string) {
  return fs.nodes[id];
}
