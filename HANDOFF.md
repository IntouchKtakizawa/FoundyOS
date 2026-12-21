# FoundyOS 1.1 “Wavecrest” — Handoff

FoundyOS is a local-first desktop environment that runs entirely in the browser: a glass shell with animated and
custom wallpapers, a rearrangeable dock, four workspaces, window snapping, an Alt+Tab switcher, a Start menu with
app and file search, a notification centre, a Recycle Bin, backup/restore, a richer `foundysh` terminal, **17
working apps**, and an installable offline PWA. Everything runs locally — no accounts, servers, paid APIs,
third-party scripts or credentials, and no network calls at runtime.

Stack: React 19, TypeScript (strict), Vite 8, Zustand, lucide-react, plain CSS. Tests: Vitest (unit) and Playwright
(end-to-end, headless only). Storage: `localStorage` (split slices) + IndexedDB (binary blobs) + Cache Storage (app
shell only).

Repository: <https://github.com/IntouchKtakizawa/FoundyOS> (branch `main`). `README.md` is the short introduction;
[CHANGELOG.md](CHANGELOG.md) lists what changed in 1.1; [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains the
internals; [DEVELOPMENT_PROGRESS.md](DEVELOPMENT_PROGRESS.md) is the phase-by-phase development record.

## Run it

```bash
npm install
npm run dev          # http://127.0.0.1:5173 (development: no service worker)
npm test             # Vitest unit tests
npm run test:e2e     # Playwright, headless; starts its own dev server on :5173 (set PW_PORT for another port)
npm run typecheck
npm run build        # tsc -b && vite build → dist/ (stamps dist/sw.js with the precache manifest)
npm run preview      # serves dist/ on http://127.0.0.1:4173
node scripts/verify-pwa.mjs          # after build: offline/update verification on its own preview port (4390)
node scripts/browser-pass.mjs        # optional: refresh artifacts/pass-*.png (set FOUNDYOS_URL to target a server)
```

`playwright.config.ts` always starts a fresh dev server from this checkout (`reuseExistingServer: false`) and
honours `PW_PORT`. Projects: `chromium` (all specs except the responsive one), `firefox`, `webkit`, `tablet`
(834×1112, `e2e/v11-responsive.spec.ts`) and `mobile` (390×844, touch, same spec). All runs are headless.

## What is implemented

### Desktop shell
- **Boot and lock.** A ~1.1 s non-interactive boot splash (`aria-hidden`); `Ctrl/Cmd + Shift + L` locks the desktop
  behind an unlock button; the `lockOnStart` preference locks on start. While locked, the Start menu, notification
  centre, desktop menu, app switcher and shell shortcuts (including `Ctrl/Cmd + K`) stay closed; the update banner is
  suspended.
- **Windows.** One window per app; opening again focuses it (optionally with launch data). Drag by the title bar,
  resize from all eight edges, minimise, maximise/restore (button or title-bar double-click), close. Focus and
  z-order follow clicks. Geometry is clamped to the work area (below the 44 px top bar, above the dock reserve; the
  work area is 1440×764 at a 1440×900 viewport) and re-clamped on viewport changes. Each window is wrapped in
  `AppErrorBoundary` + `Suspense`, so a crash or failed lazy chunk only affects that window.
- **Snapping and layouts.** Drag to a screen edge (14 px) or use `Ctrl/Cmd + Alt + arrows` to snap left/right half,
  quarters, top (maximise) and bottom. The title-bar layout menu snaps, maximises, moves the window to another
  workspace and restores the pre-snap size. Snapped windows re-fit when the viewport changes.
- **Workspaces.** Four (`Ctrl/Cmd + Alt + 1…4`), a top-bar switcher, and a layout-menu action to move the focused
  window to another workspace. Windows on other workspaces are hidden but stay alive.
- **Alt + Tab switcher.** Hold `Alt`, tap `Tab` to cycle open windows (most recent first); releasing `Alt` commits,
  `Escape` cancels.
- **Start menu** (dock Start button, top-bar button, `Ctrl/Cmd + K`): all 17 apps, recent files/folders, live search
  over apps and every file/folder, arrow-key navigation, Enter/Escape, empty state. File results open in Text
  Editor; folders open Files at that location. On narrow screens every app stays reachable from the Start menu.
- **Dock.** All 17 apps by default (`preferences.dockApps`), drag to reorder, context menu (move left/right, remove,
  app settings), running/active indicators. `preferences.dockHidden` hides individual apps; core apps cannot be
  removed. On narrow screens only the seven original apps stay on the dock. Optional hover magnification
  (`dockMagnify`).
- **Desktop.** Shortcuts from `preferences.desktopOrder` (Files, Projects, Welcome.md, To do.txt by default), drag to
  reorder, single-click select, double-click/Enter/Space open. Right-click menu: Open Files, Open Terminal, Open
  Settings, switch theme, Next wallpaper (actually cycles), Appearance/Personalization settings, Display, Fullscreen,
  Lock, Minimise all.
- **Notification centre.** Unread badge, per-item read state, mark all read, clear all, empty state, Escape to close;
  clicking a notification opens/focuses its app. Default seed has two unread notifications.
- **Appearance and accessibility.** Dark / light / system theme, five accents, four built-in animated wallpapers
  (Aurora, Sunset, Ocean, Forest), custom wallpaper upload (cover/contain, stored in IndexedDB), icon size, reduce
  motion, high contrast, large text, reduce transparency. Everything is applied as `data-*` attributes on `<html>`
  and CSS variables.
- **Optional session restore.** Off by default; window changes never write storage in that mode. When "Restore
  windows" is on, the open windows, geometry, workspace, snap state and focus are snapshotted whenever the window
  list/focus/workspace changes, and restored on reload with the active window on top. Turning it off clears the
  snapshot.
- **PWA shortcuts.** `/?app=files|terminal|settings` opens that app once at startup and removes `app` from the URL
  while preserving other query parameters; unknown `?app=` values are ignored.
- **Global shortcuts** (`src/lib/shortcuts.ts`, also listed in Help and Settings → Keyboard shortcuts): Start search
  `Ctrl/Cmd + K`, workspaces `Ctrl/Cmd + Alt + 1…4`, snap `Ctrl/Cmd + Alt + arrows`, app switcher `Alt + Tab`, lock
  `Ctrl/Cmd + Shift + L`, fullscreen `F11` or `Ctrl/Cmd + Alt + F`, Escape closes overlays.

### Persistence, migration and recovery
- **Split storage slices** (see the table in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#3-persistence-and-migrations)):
  the unchanged v1 key `foundyos.state.v1` (settings, filesystem, notifications, Snake scores) plus
  `foundyos.prefs.v2`, `foundyos.trash.v2`, `foundyos.app.<appId>.v2`, `foundyos.session.v2`, `foundyos.schema`,
  IndexedDB `foundyos-blobs` and Cache Storage `foundyos-shell-<buildId>` (app shell only — never user data).
- **v1.0 → v1.1 migration**: v1 data is left exactly as it was; v2 keys are added beside it, so a v1.0 profile keeps
  all files, settings, notifications and scores, and downgrading still works.
- **No writes on idle.** Opening or moving windows, or using the terminal interactively, writes nothing unless a
  durable slice actually changed.
- **Backup and recovery** (Settings → Backup and recovery): export one JSON file (`foundyos-backup`, version 2,
  suggested filename `foundyos-backup-<date>.json`) with legacy state, preferences, trash, app data and stored binary
  files as data URLs; import validates the format, shows how many filesystem items and stored binary files will be
  replaced, asks for confirmation, restores the slices, writes blobs back to IndexedDB and reloads. Invalid backups
  are rejected without touching existing data.
- **Clear all FoundyOS data** removes every `foundyos.*` localStorage key, clears IndexedDB blobs and the shell
  caches, and leaves other sites' data on the origin alone.

### Files (File Manager v1.1)
Virtual filesystem seeded with folders Desktop, Documents, Downloads, Pictures, Projects, Music and six files
(Welcome.md, To do.txt, Getting Started.txt, Ideas.txt, Palette.txt, Projects/hello.txt). Home is `/home/foundy`.
- Sidebar places (Home, Desktop, Documents, Downloads, Pictures, Projects, Music), breadcrumbs, back/forward/up,
  grid and list views, sort by name/date/size in either direction, filter by kind, search in the current folder.
- Create folder / new file (validates empty names, slashes, duplicates), rename, delete (confirmation → Recycle Bin),
  item context menu.
- Single and multi-select (Ctrl/Cmd-click, Shift-click) with a selection bar, and a properties dialog (kind, size,
  location, timestamps).
- Upload files or a folder; binary files go to IndexedDB (`storage: 'idb'`, `binary: true`, `mime`, `size`); text
  files stay inline. Inline previews for text, image, audio and video (custom media controls).
- Clipboard: copy, cut, paste, duplicate (`Name (2)` scheme, clash-safe) and move via a folder picker; moving a folder
  into its own subtree is rejected; blobs follow their nodes.
- Download a single file with its content, or a folder as a `.zip` archive built locally (`src/lib/zip.ts`).
- **Recycle Bin** view: restore, delete forever (with confirmation), empty bin (with confirmation). Restoring brings
  back a whole folder subtree under its original parent (or Home if that is gone), de-duplicates clashing names,
  and the bin keeps up to 200 entries, newest first, de-duplicated by root id.

### Terminal v2 (`foundysh`)
- **Commands (27):** `help`, `ls`, `cd`, `pwd`, `mkdir`, `touch`, `echo`, `cat`, `rm`, `rmdir`, `tree`, `clear`,
  `whoami`, `date`, `neofetch`, plus `cp [-r]`, `mv`, `find`, `grep [-n] [-i]`, `head`, `tail`, `wc`, `history [-c]`,
  `alias`, `unalias`, `export`, `env`.
- **Pipelines** split on unquoted `|`; stdout feeds the next command; a failing stage stops the pipeline with an
  error. Redirection `>` / `>>` on the last segment.
- **Expansion:** `$VAR` / `${VAR}`, `~`, relative paths, single/double quotes, alias expansion of the first word.
- **Completion:** command names, aliases, exported variable names after `$`, and paths, honouring quotes.
- **Lifetime:** history, aliases and variables live in the Terminal component's shell state for the lifetime of the
  window (reopening Terminal resets aliases/variables; history is session-only, never persisted or written to
  storage). It operates on the same virtual filesystem as Files, Text Editor, Code and Photos.

### Settings (11 sections)
Appearance (theme, accent, built-in wallpapers, custom wallpaper upload with cover/contain, fit, replace/remove),
Personalization (desktop shortcut order, dock app toggles, dock magnification, icon size, restore windows, lock on
start, reset personalization), Accessibility, Storage (live file/blob/trash counts, empty Recycle Bin), Applications
(remove/reinstall non-core apps without touching their data; core apps have no remove control), Notifications (read
state, clear, browser Notification permission status and explicit request, privacy clear), Keyboard shortcuts,
Privacy, Backup and recovery, Performance (window size, pixel ratio, online state, installed vs browser tab, offline
cache active, motion preference), About (version 1.1.0 “Wavecrest”, credits, browser UA).

### The ten v1.1 apps
| App | Highlights | Persistence |
| --- | --- | --- |
| **Foundy Notes** | Folders (create/assign), bold/italic/underline toolbar, live search, export a copy to Documents, delete (confirmed). | `foundyos.app.notes.v2` |
| **Foundy Tasks** | Add with priority and due date, complete/uncomplete, filter (all/active/completed), search, clear completed. | `foundyos.app.tasks.v2` |
| **Foundy Calendar** | Month navigation, select a day, add events with title, time, reminder and notes; reminders notify; delete events. | `foundyos.app.calendar.v2` |
| **Foundy Clock** | Live local time, stopwatch with laps, multiple timers with labels that notify when they finish. | `foundyos.app.clock.v2` |
| **Foundy Store** | Every app with category filter and search; remove/reinstall non-core apps (data is kept while removed). | `foundyos.prefs.v2` (`removedApps`) |
| **Foundy Help** | Searchable topics, keyboard shortcut reference, actions that open the relevant app or Settings section. | — |
| **Foundy Photos** | Upload images, grid, large viewer with previous/next and slideshow, download, set as wallpaper, move to Recycle Bin; rejects non-images politely. | files + IndexedDB blobs |
| **Foundy Media** | Audio/video library built from uploaded files and the Music folder; custom play/pause, seek, volume, previous/next; uploads aggregate into the library. | files + IndexedDB blobs |
| **Foundy Code** | Syntax-highlighted editor overlay over virtual files (`src/lib/highlight.ts`: keywords, strings, numbers, comments, markdown headings — generic, not a full language parser), tabs, language indicator, save, download, create files in Projects. | files |
| **Foundy Paint** | Canvas drawing with brush colour and size, layers (add/select), undo/redo, clear, save PNG to Pictures or download. | files + IndexedDB blobs |

### PWA and offline (`public/sw.js`, `src/lib/pwa.ts`, `vite.config.ts`)
- `public/manifest.webmanifest` — name, short name, standalone display, theme/background colours, 192/512/maskable
  icons and an apple-touch icon in `public/icons/` (generated by `scripts/make-icons.mjs`), and shortcuts for Files,
  Terminal and Settings.
- The `foundyPwaPrecache` plugin in `vite.config.ts` runs on build and stamps `dist/sw.js` with a build id and the
  list of every emitted file except `sw.js` and source maps, so the worker precaches the whole shell, including all
  ten lazily-loaded app chunks.
- Registered only in production (`registerFoundyServiceWorker`): navigations are network-first with a 3.5 s timeout
  and fall back to the cached shell; hashed assets are cache-first (matched with `ignoreVary` because static hosts
  send `Vary: Origin`). Old `foundyos-shell-*` caches are removed on activate.
- **Safe update handshake:** a new worker installs and waits; `UpdateBanner` appears when a waiting worker exists and
  the desktop is not booting/locked; "Reload to update" posts `SKIP_WAITING` and reloads on `controllerchange`.
  Nothing reloads automatically and user data is never in Cache Storage.

## Simulated, virtual or decorative (not real system data)
- **System Monitor** CPU, memory, cores, uptime and process rows are generated locally for demonstration and never
  measure the device; the app labels them “Simulated data”.
- **The virtual filesystem** lives only in this browser's `localStorage` and IndexedDB. `/home/foundy` is not a real
  disk path and nothing is written to the real filesystem. “Download” uses the browser's normal download flow.
- **Top-bar network, sound and battery icons are decorative.**
- **Notifications are in-app only.** Settings → Notifications can request the browser Notification API permission
  (only when you press the button) and the status is reported honestly; nothing is sent to a server.
- **The terminal is a simulation** of a shell over the virtual filesystem — no real processes or binaries, and no
  network access.
- **Clock timers, Calendar reminders and Tasks due dates** only run while FoundyOS is open; they do not fire when
  the tab is closed.
- **Media playback** uses the browser's own codecs on uploaded files; no media is bundled.

## Known limitations
- **Firefox end-to-end project:** Playwright cannot launch Firefox in this development environment (“Could not find
  profile folder”), so the `firefox` project cannot run here. This is an environment/browser-installation issue, not
  an app assertion failure; Chromium and WebKit are verified instead (see below).
- **WebKit** passes the full 90-test desktop suite on this machine (Playwright's WebKit build, Safari 27.2 user
  agent). Running it surfaced one real portability bug — WebKit rejected storing `Blob` values in IndexedDB, which
  broke every upload and custom wallpaper (fixed in `src/lib/blobStore.ts`, see “Fixed during v1.1 verification”).
  It is still only one WebKit version; real Safari/iOS devices were not tested.
- E2E browser runs are emulated viewports (tablet 834×1112, phone 390×844 with touch), not physical devices.
- **Canvas pixels are not asserted.** Snake, Paint and the Code highlighter are verified through state, DOM, saved
  files/downloads and overlays; screenshots are captured for manual review.
- On phone widths the dock intentionally keeps the seven original apps; v1.1 apps are launched from the Start menu
  (the workspace switcher is hidden there).
- Per-app data is stored as JSON in localStorage; very large Notes/Tasks/Calendar collections are not paginated.
- Aliases, environment variables and terminal history are per Terminal window and are not persisted.
- No ESLint/Prettier configuration is included; strict `tsc` and the test suites are the quality gate.
- Fonts use local system stacks; no web fonts are downloaded.
- **GitHub:** the `gh` CLI is not authenticated in this environment, so the v1.1 work is committed locally on
  `main` but not pushed and no pull request could be opened. Push with
  `git push -u origin main` (or a feature branch) once credentials are available.

## Verification

_Latest full verification run: 21 Dec 2026, Node 26.12.1, npm 11.20.0, Vitest 5.1.2, Playwright 1.66.1, Vite 8.4.4._

| Check | Command | Result |
| --- | --- | --- |
| TypeScript | `npm run typecheck` | passes, 0 errors |
| Unit tests | `npm test` (Vitest, jsdom) | 10 files, **264 passed** |
| E2E — Chromium | `PW_PORT=5188 playwright test --project=chromium` | **90 passed** (4.2 m), exit 0 |
| E2E — WebKit | `PW_PORT=5188 playwright test --project=webkit` | **90 passed** (4.8 m), exit 0 — after the WebKit blob-storage fix below |
| E2E — tablet + mobile | `PW_PORT=5188 playwright test --project=tablet --project=mobile` | **8 passed** (4 tablet + 4 mobile, 18.3 s), exit 0 |
| E2E — Firefox | `PW_PORT=5189 playwright test --project=firefox e2e/calculator.spec.ts` | cannot run here: `browserType.launch: Failed to launch the browser process … Could not find profile folder` (3/3 failed at launch, environment limitation — no app assertion ran) |
| Production build | `npm run build` | passes; `tsc -b` + Vite 8.4.4, 1716 modules, `dist/sw.js` stamped with build id + 21-entry precache, no `__FOUNDY_*` placeholders |
| PWA / offline / update | `node scripts/verify-pwa.mjs` (after build) | **21/21 checks passed** against the production preview build |
| Screenshots | `FOUNDYOS_URL=http://127.0.0.1:4390 node scripts/browser-pass.mjs` (production preview) | 35 PNGs written to `artifacts/pass-*.png`, 0 console errors or warnings |

### What the PWA script verifies (`scripts/verify-pwa.mjs`)
Manifest served and installable metadata; icons 192/512/maskable resolve as PNG; `sw.js` served with no build
placeholders; worker installs and controls the page; app-shell cache contains shell, styles, bundle, icons and all
ten lazy app chunks; reload with the network cut boots the desktop from cache; all 7 eager + 10 lazy apps open
offline without hitting the error boundary; Settings reports “Offline · Browser tab · Offline cache active”; a note
written before the outage survives; `?app=terminal` opens Terminal and cleans the URL; the worker stays in control
after reconnecting; no uncaught page errors or unexpected console errors; a simulated new build shows the “Update
ready” banner without reloading, and “Reload to update” activates the new worker, deletes the old cache and keeps
user data.

### E2E coverage by spec (chromium project, 90 tests)
- `e2e/shell.spec.ts` (7) — desktop load, theme toggle, window open/focus/drag/resize/minimise/maximise/close,
  drag-to-edge snap + unsnap + clamp, window session changes never write storage, desktop shortcuts, desktop context
  menu.
- `e2e/start-menu.spec.ts` (7) — open/close, pinned apps, recent files, search + empty state + Enter, arrow keys,
  folder result opens Files, `Ctrl/Cmd + K`.
- `e2e/files.spec.ts` (5) — navigation, create/validate/rename/delete, new file opens in editor + context menu,
  search + list view, persistence across reload.
- `e2e/terminal.spec.ts` (6) — welcome/prompt, core command set in sync with Files/Editor, unknown commands, `help`,
  `clear` + history recall, folders/removal/tree.
- `e2e/editor.spec.ts` (3) — edit + `Ctrl/Cmd + S` + persistence + notification, discard prompt + Save as, opening
  another file with unsaved changes.
- `e2e/calculator.spec.ts` (3) — keypad + history, keyboard/parentheses/powers/percent/sign/decimals/backspace,
  divide-by-zero recovery.
- `e2e/monitor-settings.spec.ts` (6) — System Monitor simulated labelling + pause/resume; Settings theme/accent/
  wallpaper, accessibility toggles, persistence, reset + clear-all-data.
- `e2e/notifications.spec.ts` (4) — unread state + Escape/toggle, click-to-read, mark all read + clear + reload, app
  actions add notifications.
- `e2e/snake.spec.ts` (3) — start/pause/resume/auto-pause/focus, zero-score game over, seeded scores + clear.
- `e2e/responsive.spec.ts` (2) — v1.0 phone layout checks.
- `e2e/v11-shell.spec.ts` (10) — boot splash + lock screen, `lockOnStart`, snap shortcuts + layout restore,
  workspaces, Alt+Tab, dock context menu, desktop context menu, session restore, `?app=` shortcuts.
- `e2e/v11-apps.spec.ts` (13) — Notes, Tasks, Calendar, Clock, Store, Help, Photos (upload/viewer/wallpaper/trash and
  non-image rejection), Media, Code, Paint.
- `e2e/v11-files.spec.ts` (7) — uploads + inline previews incl. audio/video, clipboard + duplicate + move, Recycle
  Bin restore/delete forever/empty, multi-select + properties, sort + filter, file and folder-zip downloads.
- `e2e/v11-terminal.spec.ts` (6) — new file commands, pipelines, aliases (incl. reset on reopen), env vars, history,
  Tab completion.
- `e2e/v11-settings.spec.ts` (8) — 11-section navigation, custom wallpaper, storage stats + empty bin, backup
  reject/export/import/restore, notifications + permission, shortcuts/performance/about, applications
  remove/reinstall, personalization + session restore + reset.
- `e2e/v11-responsive.spec.ts` (4 × 2 projects) — tablet dock/Start/workspaces and phone dock/Start + Notes/Tasks.

Every E2E test fails if the page logs a `console.error` or throws an uncaught error (`e2e/helpers.ts` auto-fixture).
HTML reports and traces are written under `artifacts/playwright-report` and `artifacts/test-results` (both ignored).

### Fixed during v1.1 verification
- **Recycle Bin restore** — trash entries stored a generated id instead of the deleted root node's id, so restoring
  could not find the node. Entries now use the root id and de-duplicate by id (`src/store/useOS.ts`, covered by three
  new unit tests in `tests/store.test.ts`).
- **Backup export hang** — `exportBlobs` awaited `FileReader` inside an IndexedDB cursor callback, letting the
  transaction auto-commit; `cursor.continue()` then threw `TransactionInactiveError` and the download never started
  when any binary file was stored. It now reads all keys/values in one transaction and encodes after commit
  (`src/lib/blobStore.ts`, covered by the Settings backup E2E).
- **Session restore z-order** — the restored active window could render beneath a later window because stacking
  followed the saved list order; the active window is now moved to the top of the stack (`restoreWindows`).
- **Shell shortcuts while locked** — `Ctrl/Cmd + K` and the overlay toggles no longer open Start, notifications,
  desktop menu or app switcher behind the lock screen.
- **Uploads failed in WebKit/Safari** — some WebKit builds reject storing a `Blob` directly in IndexedDB
  (`UnknownError: Error preparing Blob/File data to be stored in object store`), so Photos, Media, Paint, file
  uploads and custom wallpaper all reported “Browser blob storage is unavailable”. `putBlob` now stores a plain
  `{ __foundyBlob: 1, type, buffer: ArrayBuffer }` record and `getBlob` / `exportBlobs` convert it back to a `Blob`;
  records already written as `Blob` (Chromium, older data) are still read. A failed/blocked IndexedDB open is no
  longer cached, and `exportBlobs` handles both record shapes (`src/lib/blobStore.ts`).
- Smaller fixes: Media uploads aggregate into one library entry; Code toolbar toggles expose `aria-pressed`.

## Recommended next steps (v2.0)
1. **Real multi-window / cross-tab sync** — broadcast storage changes with `BroadcastChannel` or a `storage` event
   listener so two FoundyOS tabs stay consistent, and guard writes with a lightweight lock.
2. **Richer text and code** — find/replace in Text Editor and Code, markdown preview in Notes, export notes as `.md`.
3. **Calendar and Tasks depth** — week/agenda views, recurring events, drag-to-reschedule, task reordering.
4. **Shared file pickers** — one reusable FS picker for Save as, move, export and wallpaper selection.
5. **Image editing** — crop/rotate in Photos and Paint export sizes; offline image compression before storing blobs.
6. **Accessibility audit** — automated axe checks in E2E plus a manual screen-reader pass on windows and menus.
7. **Test infrastructure** — install a working Firefox browser for Playwright, run all projects in CI, and add
   ESLint/Prettier with a type-aware config.
8. **Bundle size** — review the main chunk (~493 kB raw / ~144 kB gzip) and the `INEFFECTIVE_DYNAMIC_IMPORT`
   warnings for `blobStore` and `useAppState`.

## Project map

```
index.html, public/                  entry page, favicon, manifest.webmanifest, icons/, sw.js
src/main.tsx, src/App.tsx            bootstrap, shell, global shortcuts, boot/lock, session restore, ?app= shortcut
src/types.ts                         domain types (AppId, FSNode, WindowState, Preferences, BackupFile, …)
src/config/apps.ts, layout.ts        app registry (17 apps, core flags, sizes, icons) and work-area constants
src/store/useOS.ts                   typed Zustand store: windows, workspaces, FS + trash + blobs, preferences,
                                     backup export/import, split-slice persistence subscriptions
src/lib/                             vfs, terminal, preferences, storage, blobStore, zip, highlight, fileKinds,
                                     bus, snap, workspaces, shortcuts, pwa, defaultData, calculator, snake, color, ids
src/hooks/                           useAppState (per-app JSON slice), useBlobUrl (IndexedDB object URLs), useResolvedTheme
src/components/                      TopBar, Dock, StartMenu, NotificationCenter, DesktopIcons, WindowLayer,
                                     WindowFrame, UpdateBanner, AppIcon, BrandMark
src/apps/                            FileManager, Terminal, TextEditor, Calculator, SystemMonitor, Settings, Snake,
                                     Notes, Code, Paint, Media, Photos, Calendar, Tasks, Clock, Store, Help,
                                     registry.tsx (eager + lazy registry), AppErrorBoundary.tsx
src/styles/                          base tokens/themes, shell, apps, extra-apps, v1.1 shell/apps/files-settings
                                     overrides, responsive
tests/                               Vitest unit tests (10 files, 264 tests)
e2e/                                 Playwright specs (16 spec files, 90 tests in chromium) + helpers
scripts/                             verify-pwa.mjs, browser-pass.mjs, make-icons.mjs
docs/ARCHITECTURE.md                 developer guide
artifacts/pass-*.png                 screenshots captured headlessly from the production build
```
