# FoundyFS

FoundyFS is the shared virtual filesystem used by Files, Terminal, Text Editor, Settings, Tasks-adjacent features, backups and System Monitor. Apps must use this API and store state in the central `useOS` store rather than creating their own storage.

Source: `src/lib/vfs.ts` (pure operations on `FileSystemState`), `src/store/useOS.ts` (store actions), `src/lib/storage.ts` (validation and persistence), `src/lib/backup.ts` (backups).

## Data model

```ts
interface FSNode {
  id: string;
  name: string;
  type: 'file' | 'folder';
  parentId: string | null; // null only for the root
  content: string;         // text content or a data: URL for uploaded images
  createdAt: number;
  updatedAt: number;
  trashedAt?: number;      // set when the node is in the Trash
}

interface FileSystemState {
  rootId: string;                 // 'root'
  nodes: Record<string, FSNode>;
}
```

- There is no separate path index; paths are computed from parent links (`getNodePath`).
- Names are trimmed, limited to 80 characters, cannot contain `/` or `\`, control characters, `.` or `..`, and must be unique among active siblings.
- Trash state is stored on the trashed root and inherited by its descendants (`isNodeTrashed` walks ancestors). Only the trashed root appears in `getTrashedNodes`.

## Pure API (`src/lib/vfs.ts`)

| Function | Purpose |
| --- | --- |
| `getNodeByPath(fs, path)` | Resolve an absolute path to an active node |
| `getChildren(fs, parentId)` | Active children of a folder, folders first then by name |
| `getChildrenIncludingTrashed` (internal helpers) | Used where trash-aware listing is needed |
| `getNodePath(fs, id)` | Absolute path for breadcrumbs and Terminal |
| `searchNodes(fs, query, limit?)` | Case-insensitive search over active files and folders |
| `resolvePath(cwd, input)` | Resolve relative, absolute, `..` and `~` paths |
| `createFolder`, `createFile`, `writeFile`, `renameNode` | Mutations; return a new state and throw `FileSystemError` on invalid input |
| `deleteNode` | Permanent removal of an active subtree (used by Terminal `rm`) |
| `trashNode(fs, id)` | Moves a node (and its subtree) to the Trash; rejects the root, missing or already trashed nodes |
| `restoreFromTrash(fs, id)` | Restores a trashed node to its original parent; auto-renames (`Name (2).ext`) on a name clash |
| `deleteFromTrash(fs, id)` | Permanently removes a trashed node and its subtree |
| `emptyTrash(fs)` | Permanently removes every trashed root |
| `getTrashedNodes(fs)` | Trashed roots, newest first |
| `copyNode(fs, id, targetParentId, options?)` | Copies a file or folder recursively with new ids; supports `{ name, autoRename }`; rejects cycles, the root and copying into files |
| `duplicateNode(fs, id)` | Copies a node into its own parent with an auto-generated unique name |
| `moveNode(fs, id, targetParentId, options?)` | Moves/renames a node; rejects cycles and clashes |
| `nodeByteSize(node)`, `totalContentBytes(fs)` | UTF-8 byte size of file content (folders are 0) |
| `getSubtreeIds(fs, id)`, `countDescendants(fs, id)` | Subtree helpers used by properties and sizes |

Store actions mirror these: `fsCreateFolder`, `fsCreateFile`, `fsWriteFile`, `fsRenameNode`, `fsMoveNode`, `fsCopyNode`, `fsDuplicateNode`, `fsTrashNode`, `fsRestoreFromTrash`, `fsDeleteTrashed`, `fsEmptyTrash`, `fsToggleFavorite`.

### Trash rules

- Deleting in the Files UI moves items to Trash after confirmation; Terminal `rm` stays permanent.
- Trash items are invisible to normal reads, children listings, search, rename and writes. `getNodeByPath` returns `undefined`.
- Restoring into a parent that no longer exists, or whose name was taken, produces a unique name in the same parent.
- Emptying or permanently deleting removes the entire subtree; favorites pointing at removed items are dropped.
- `fsEmptyTrash()` returns how many trashed items were removed.

## Persistence

- `isValidFileSystem` validates shape, types, root rules, parent references, folder-only parents and cycles before data is accepted from storage or backups.
- Storage key: `foundyos.state.v1`, envelope `version: 1`; filesystem lives under `fs`.
- Uploaded images are stored as `data:image/...` URLs; uploads are capped at 1.2 MB per file, 12 files per batch.

## Backups (`src/lib/backup.ts`)

```jsonc
{
  "format": "foundyos-backup",
  "version": 1,
  "exportedAt": 1797000000000,
  "app": { "name": "FoundyOS", "version": "2.0.0" },
  "data": { /* PersistedState: version, settings, fs, notifications, snakeScores, favorites?, tasks?, session? */ }
}
```

- `createBackup(state)`, `serializeBackup(backup)`, `backupFilename()`.
- `parseBackup(text)` rejects empty files, invalid JSON, wrong format, unsupported backup/data versions, oversized files (`MAX_BACKUP_BYTES = 2_000_000`) and invalid filesystems. Accepted data is passed through the same sanitizers as localStorage reads. Returns `{ ok: true, backup, preview }` or `{ ok: false, error }` with a user-readable message.
- `previewOf(state)` counts files, folders, trash, notifications, unread notifications, tasks, favorites and Snake scores for the import dialog.
- Import replaces the current data only after the user confirms the preview; Cancel leaves data untouched.
- `downloadTextFile(name, text)` creates a temporary Blob URL, triggers a download and revokes the URL.

## System Monitor integration

System Monitor reads FoundyFS statistics (`files`, `folders`, `trash`, active bytes) from the store and shows them next to browser-reported storage estimates. It never estimates free disk space or invents numbers.
