# FoundyOS 1.1 — Architecture

This document describes how FoundyOS "Wavecrest" is put together. It is written for a developer who needs to
change the code without reading every file first. All paths are relative to the repository root.

Everything runs in the browser. There is no backend, no account system, no external API and no network call at
runtime. The only persistent stores are `localStorage` and IndexedDB on the user's own device.

## 1. Summary

| Layer | Location | Responsibility |
| --- | --- | --- |
| Shell | `src/App.tsx`, `src/components/` | Wallpaper, desktop, boot and lock screens, top bar, dock, Start menu, notification centre, window layer, app switcher, update banner |
| State | `src/store/useOS.ts` | One typed Zustand store: settings, filesystem, windows, workspaces, preferences, trash, notifications, per-app data, clipboard |
| Domain logic | `src/lib/` | Pure TypeScript helpers with no React dependency: virtual filesystem, terminal interpreter, storage, preferences, zip, syntax highlighting, file kinds, event bus, snapshot maths, calculator, Snake |
| Platform | `src/lib/blobStore.ts`, `src/lib/pwa.ts`, `public/sw.js`, `public/manifest.webmanifest` | IndexedDB binary storage, service-worker registration and update handshake, installable manifest |
| Apps | `src/apps/` | 17 applications behind one registry (`registry.tsx`), each wrapped in an error boundary |
| Styling | `src/styles/` | CSS custom-property tokens, shell layout, app styles, container queries, v1.1 shell/app overrides |

Stack: React 19, TypeScript (strict), Vite 8, Zustand, lucide-react, plain CSS. Tests: Vitest + jsdom (unit) and
Playwright, headless only (end-to-end).

## 2. Data model (`src/types.ts`)

- `AppId` is a closed union of the 17 applications. Adding an app means adding it to `AppId`, `APPS`, `APP_ORDER` and
  `APP_COMPONENTS`.
- `FSNode` is one file or folder. Text files keep `content` inline (legacy v1 behaviour). Binary or large files set
  `storage: 'idb'`, `binary: true`, `mime` and `size`, and keep their bytes in IndexedDB under the node id.
- `TrashEntry` is a snapshot of a deleted subtree: the root plus every descendant, with the original parent and path.
- `Preferences` holds v2 personalisation (dock order/hidden apps, desktop icon order, custom wallpaper flags,
  session restore, lock on start, icon size, dock magnification, reminders).
- `SessionSnapshot` is the optional restorable window session (`version: 2`).
- `WindowState` adds `workspaceId`, `snap`, `preSnapRect` and `restoreRect` to the v1 window rectangle.
- `BackupFile` is the self-contained backup format (`foundyos-backup`, version 2) with legacy state, preferences,
  trash, per-app data and binary blobs as data URLs.

## 3. Persistence and migrations

FoundyOS uses **split slices** so a corrupt or missing slice can never break the rest of the desktop. Every read is
defensive (try/catch + schema check in `src/lib/storage.ts` and `src/lib/preferences.ts`).

| Key | Store | Written by | Contents |
| --- | --- | --- | --- |
| `foundyos.state.v1` | localStorage | `store/useOS.ts` durable subscription | Legacy v1 state: `settings`, `fs`, `notifications`, `snakeScores` (unchanged schema, `version: 1`) |
| `foundyos.prefs.v2` | localStorage | `savePreferences` | `Preferences` |
| `foundyos.trash.v2` | localStorage | `saveTrash` | `TrashEntry[]` (max 200) |
| `foundyos.app.<appId>.v2` | localStorage | `useAppState` hook | One JSON slice per app (notes, tasks, calendar, clock, …) |
| `foundyos.session.v2` | localStorage | `saveSession` | Optional window session, only while "Restore windows" is on |
| `foundyos.schema` | localStorage | any v2 writer | `"2"` once a v2 slice exists |
| `foundyos-blobs` / `blobs` | IndexedDB | `src/lib/blobStore.ts` | Binary blobs keyed by `FSNode.id`; also `custom-wallpaper` |
| `foundyos-shell-<buildId>` | Cache Storage | `public/sw.js` | Precache of the built app shell only — never user data |

**Migration path (v1 → v2).** The v1 key is left exactly as it was and stays readable. v2 data lives beside it in new
keys. A profile created on v1.0 simply has no v2 keys; defaults apply and the first v2 write stamps
`foundyos.schema = "2"`. `STORAGE_MIGRATIONS` in `src/lib/preferences.ts` documents the step. Because v1 state is
never rewritten, downgrading to v1.0 still works and the user's files, settings, notifications and Snake scores are
untouched.

**No writes on idle.** Opening or moving windows writes nothing. Per-app slices are written only after a real change
(`useAppState`), and the session slice is written only when "Restore windows" is enabled.

**Backup and recovery.** Settings → Backup & recovery exports a `BackupFile` JSON (legacy state, preferences, trash,
app data, blobs as data URLs). Import validates the format, asks for confirmation, then replaces the slices, restores
blobs and reloads. "Clear all FoundyOS data" removes every `foundyos.*` localStorage key, clears IndexedDB blobs and
caches, and leaves other sites' data on the origin alone.

## 4. Virtual filesystem (`src/lib/vfs.ts`)

Pure functions over `FileSystemState = { rootId, nodes: Record<id, FSNode> }`. Nothing mutates its input; every
operation returns a new state or throws a `VfsError` with a human-readable message.

- Paths: `HOME_PATH` (`/Home`), `resolvePath`, `getNodeByPath`, `pathOf`, `childrenOf`, `isDescendant`.
- Mutations: `createFolder`, `createFile`, `createBinaryFile`, `renameNode`, `moveNode`, `deleteNode`, `writeFile`.
- v1.1 additions: `copyNode` (deep copy with fresh ids, optional unique naming), `moveNode` (rejects moving a folder
  into its own subtree), `duplicateNode` (`Name (2)` scheme), `uniqueName`, `descendantIds`, `snapshotSubtree`,
  `restoreSnapshot`, `subtreeSize`, `fsStats`, `collectSubtreeIds`.

The Recycle Bin lives in the store (`deleteNode` snapshots the subtree first; `restoreFromTrash` puts it back with
clash-safe ids; `deleteForever`, `emptyTrash`). Files never leave the browser.

Binary files: `createBinaryFile` records metadata in the FS node and the bytes go to IndexedDB (`putBlob(node.id,
blob)`). Copying or moving a binary file copies or moves its blob. Deleting to the Recycle Bin keeps the blob until the
item is deleted forever.

## 5. Terminal (`src/lib/terminal.ts`)

`runFoundyshLine(input, context)` is a pure interpreter over the VFS and a small persistent shell state
(`history`, `aliases`, `env`, `cwd`). It returns output lines, an optional `wroteFs` patch and an exit status; the
React component (`src/apps/Terminal.tsx`) only renders and persists.

- Pipeline: a line is split on unquoted `|`; each segment runs with the previous stdout as stdin. A failing
  command stops the pipeline. Redirections `>` and `>>` are handled on the last segment.
- Expansion: `$VAR` and `${VAR}` from `env`; `~` and relative paths from the VFS; single/double quotes; `alias`
  expansion of the first word.
- Commands v1.1 adds: `cp [-r]`, `mv`, `find`, `grep [-n] [-i]`, `head`, `tail`, `wc`, `history [-c]`, `alias`,
  `unalias`, `export`, `env`. The complete registry (`TERMINAL_COMMANDS`) is: `help`, `ls`, `cd`, `pwd`, `mkdir`,
  `touch`, `echo`, `cat`, `rm`, `rmdir`, `tree`, `clear`, `whoami`, `date`, `neofetch` plus the twelve new commands.
- Completion (`completeFoundysh`) completes command names, aliases, variables (after `$`) and paths, honouring quotes.
- Security: the interpreter never calls `eval`, never touches the network and has no access to real files; every path
  is normalised inside the virtual root.

## 6. Store and shell services (`src/store/useOS.ts`)

The Zustand store is the single source of truth. Slices and notable actions:

- Windows: `openApp`, `closeWindow`, `focusWindow`, `minimizeWindow`, `toggleMaximize`, `moveWindow`, `resizeWindow`,
  `snapWindow`, `unsnapWindow`, `minimizeAll`, `syncWorkArea`. One window per app; opening an existing app un-minimises
  it, moves it to the active workspace and applies optional `LaunchData`.
- Workspaces: `activeWorkspace`, `setActiveWorkspace`, `moveWindowToWorkspace` (four workspaces, `src/lib/workspaces.ts`).
- Snap zones: `left`, `right`, `top-left/right`, `bottom-left/right`, `top` (maximise) and `bottom`; maths in
  `rectForSnap` and `src/lib/snap.ts`.
- Files/trash: `fsCreateFolder`, `fsCreateFile`, `fsRenameNode`, `fsWriteFile`, `fsUploadFile` (text or binary via
  IndexedDB), `fsDeleteNode` (→ Recycle Bin), `fsRestoreTrash`, `fsDeleteForever`, `fsEmptyTrash`, `fsCopyNode`,
  `fsMoveNode`, `fsDuplicateNode`, `fsReadBlob`, clipboard `copyToClipboard` / `pasteClipboard` / `clearClipboard`.
- Cross-app opening: `openFileInEditor`, `openFolderInFiles`, `openTerminalAt`, `openFileWith`.
- Preferences: `updatePreferences`, `resetPreferences`, `reorderDock`, `toggleDockApp`, `reorderDesktop`,
  `installApp`, `removeApp`.
- Data: `updateSettings`, `notify`, `addSnakeScore`, per-app `saveAppState`, `exportBackup`, `importBackup`,
  `resetSettings`.

Durable writes happen in one `useOS.subscribe` listener that compares the relevant slices with their previous
values. Session save/restore is a separate effect and only active when `preferences.restoreSession` is true.

## 7. Application registry and lifecycle (`src/apps/registry.tsx`, `src/components/WindowLayer.tsx`)

- `getAppComponent(appId)` returns the component; the seven original apps are bundled eagerly, the ten v1.1 apps
  use `React.lazy` dynamic imports so they are separate Vite chunks loaded on first open.
- `LAZY_APP_IDS` lists the code-split apps (used by tests and docs).
- `WindowLayer` renders one `WindowFrame` per window inside a `Suspense` + `AppErrorBoundary`. A failed lazy import or
  a render crash shows a recoverable panel inside that window only; the desktop and other windows keep working.
- `LaunchData` carries cross-app requests (`{ kind: 'file', appId, fileId }`, `{ kind: 'settings', section }`, …).
  `useLaunchFileId(appId)` in `src/hooks/useAppState.ts` resolves it for the target app, so Files can open a photo in
  Photos, Notes can export into the VFS, Help can jump to a Settings section, and so on.
- App-to-app messaging goes through `src/lib/bus.ts`: a typed in-process event bus (`appBus.on/emit`) with handler
  isolation. No `window.postMessage` to other origins, no network.

### App catalogue

`src/config/apps.ts` defines every app's name, description, lucide icon, gradient tile, default/minimum size, category,
search keywords and whether it is core (cannot be removed from Foundy Store). `APP_ORDER` drives the dock, Start
menu, Store and Help.

## 8. Shell features (`src/App.tsx`, `src/components/`)

- Boot splash (~1.1 s, non-interactive, `aria-hidden`), optional lock screen (`lockOnStart`, `Ctrl/Cmd+Shift+L`),
  fullscreen (`F11` or `Ctrl/Cmd+Alt+F`).
- Global shortcuts (`src/lib/shortcuts.ts` is the single source shown in Help and Settings): Start search
  `Ctrl/Cmd+K`, workspace `Ctrl/Cmd+Alt+1…4`, window snap `Ctrl/Cmd+Alt+arrows`, app switcher `Alt+Tab`
  (release Alt to commit), `Escape` closes overlays.
- Dock: user-ordered apps (`preferences.dockApps`), hide non-core apps, drag to reorder, context menu with
  move left/right, remove, settings; magnification is CSS-only on hover; on narrow screens only the seven original
  apps remain on the dock and all apps stay in the Start menu.
- Desktop: shortcuts in `preferences.desktopOrder`, drag to reorder, double-click/Enter to open; right-click menu for
  Files, Terminal, Settings, theme, wallpapers, personalisation, display, fullscreen, lock and minimise all.
- Appearance: four built-in animated wallpapers, custom wallpaper (image in IndexedDB, cover/contain), dark/light/system
  themes, five accents, reduce motion, high contrast, large text, reduce transparency, icon size.
- Notifications: in-app only, with optional browser Notification API permission requested explicitly from Settings →
  Notifications when the user presses the button (nothing is sent anywhere).

## 9. PWA and offline (`public/sw.js`, `src/lib/pwa.ts`, `vite.config.ts`)

- `index.html` links the manifest, theme colour and icons; `public/icons/` holds 192/512/maskable/apple-touch icons
  generated by `scripts/make-icons.mjs`.
- `vite.config.ts` contains `foundyPwaPrecache`, a build-only plugin that walks `dist/` and replaces
  `self.__FOUNDY_BUILD_ID__` and `self.__FOUNDY_PRECACHE__` in `dist/sw.js`, so the worker precaches every hashed
  asset of that build.
- The worker is registered only in production (`registerFoundyServiceWorker`). Navigation requests are
  network-first with a 3.5 s timeout and fall back to the cached shell. Hashed assets are cache-first and cached on
  fetch. Old `foundyos-shell-*` caches are deleted on activate.
- **Safe updates:** a new worker installs and waits. `UpdateBanner` appears only when a waiting worker exists and
  the desktop is not booting/locked. "Reload to update" posts `SKIP_WAITING`; the page reloads once the controller
  changes. User data is never in Cache Storage, so updates cannot erase it.
- Dev mode never registers a worker, so development never serves stale modules.

## 10. Testing architecture

- Unit (`tests/*.test.ts`, Vitest + jsdom): pure logic — calculator, snake, storage, store, terminal v1, vfs v1,
  plus `vfs-v2`, `terminal-v2`, `libs-v2` (zip, file kinds, bus, snap/workspaces/shortcuts, highlighter) and
  `preferences-v2` (preferences, app data, session, trash, clear keys).
- E2E (`e2e/*.spec.ts`, Playwright): `helpers.ts` auto-fixture fails any test whose page logs `console.error` or throws.
  `playwright.config.ts` runs every spec in `chromium`, `firefox` and `webkit` projects; `v11-responsive.spec.ts`
  runs in `tablet` (834×1112) and `mobile` (390×844, touch) projects. The config always starts its own dev server
  (`reuseExistingServer: false`) and honours `PW_PORT`.
- All browser runs are headless (`headless: true`).

## 11. Extending FoundyOS

**Add an app**

1. Add its id to `AppId` in `src/types.ts`.
2. Add an `AppDefinition` to `src/config/apps.ts` and to `APP_ORDER`.
3. Create `src/apps/YourApp.tsx` exporting a named component; register it as `lazy(() => import(...))` in
   `src/apps/registry.tsx`.
4. Persist app state with `useAppState('yourApp', defaults)`; keep the JSON small.
5. Add unit tests for any pure logic and an E2E case in `e2e/`.

**Add a terminal command**

1. Add the handler in `src/lib/terminal.ts` (pure function receiving stdin and context).
2. Register it in the command table so `help`, completion and `man` pick it up.
3. Add a test in `tests/terminal-v2.test.ts`.

**Add a persisted slice**

1. Add a key helper + validating loader + saver in `src/lib/preferences.ts` (or `storage.ts`).
2. Include it in the store's initial state, durability subscription, backup export/import and `clearAll`.
3. Add a migration note to `STORAGE_MIGRATIONS` and a test in `tests/preferences-v2.test.ts`.

## 12. Deliberate constraints

- No server, no telemetry, no third-party scripts, no remote fonts.
- Simulated data (System Monitor, decorative network/battery icons, simulated process table) is always labelled as
  simulated in the UI.
- The virtual filesystem is not the real disk; uploads and created files live in browser storage only.
- The terminal is a virtual shell over the VFS; it cannot run real programs.
