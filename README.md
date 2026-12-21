# FoundyOS 1.1 “Wavecrest”

A local-first desktop environment that runs entirely in the browser: a glass shell with animated and custom
wallpapers, a dock you can rearrange, four workspaces, window snapping, an Alt+Tab switcher, a Start menu with
app and file search, a notification centre, a Recycle Bin, backup/restore, a richer `foundysh` terminal, and
**17 working apps**.

No accounts, no backend, no paid APIs, no third-party scripts and no network calls at runtime. Everything is
stored on your own device — `localStorage` plus IndexedDB for binary files — and it installs as an offline PWA.

![FoundyOS 1.1 desktop in dark mode](artifacts/pass-desktop.png)

## Highlights

- **Desktop shell** — boot splash, optional lock screen, four animated wallpapers plus custom wallpapers you upload,
  desktop shortcuts you can reorder, a dock you can rearrange and trim, a right-click desktop menu and a workspace
  switcher (four workspaces, `Ctrl/Cmd + Alt + 1…4`).
- **Windows** — drag, resize from eight edges, snap to halves/quarters/top/bottom (shortcut or layout menu),
  minimise, maximise/restore, close, focus and z-order, Alt+Tab switching, and geometry clamped to the work area.
- **Start menu** — every app, recent files, live search over apps and every file and folder (`Ctrl/Cmd + K`),
  arrow-key navigation and Enter to open.
- **Notification centre** — unread badge, per-item read state, mark all read, clear all, Escape to close; optional
  browser notifications only when you explicitly grant permission in Settings.
- **Personalisation and accessibility** — dark, light and system themes, five accents, built-in and custom
  wallpapers, icon size, dock magnification, reduce motion, high contrast, large text, reduce transparency,
  optional session restore and lock-on-start.
- **Persistence built to last** — split storage slices keep v1.0 data readable and untouched; exports/imports a
  single JSON backup with files, settings, app data and binary files; a Recycle Bin guards deletions.

## Apps

| App | What it does |
| --- | --- |
| **Files** | A real virtual filesystem with places, breadcrumbs, grid/list views, sort, filter, multi-select, properties, uploads (files or folders), inline previews for text, images, audio and video, copy/cut/paste, duplicate, move, download files or a folder as `.zip`, and a Recycle Bin with restore and delete-forever. |
| **Terminal** | `foundysh` over the same virtual filesystem: core commands plus `cp`, `mv`, `find`, `grep`, `head`, `tail`, `wc`, `history`, `alias`/`unalias`, `export`/`env`, pipelines (`|`), redirection (`>`/`>>`), `$VAR` expansion, and Tab completion for commands, aliases, paths and variables. Aliases and variables live for the Terminal window's lifetime. |
| **Text Editor** | Multi-tab editing with unsaved-change tracking, `Ctrl/Cmd + S`, Save as, open other files and a discard confirmation. |
| **Calculator** | Keypad and keyboard input, `+ − × ÷ ^`, parentheses, sign, postfix `%`, decimals, live result preview, friendly errors and history. |
| **System Monitor** | Animated CPU/memory charts and a process table — clearly labelled **simulated data**; pause/resume. |
| **Settings** | Eleven sections: Appearance (themes, accents, wallpapers incl. custom uploads), Personalization (desktop order, dock apps, magnification, icon size, session restore, lock on start, reset), Accessibility, Storage, Applications, Notifications, Keyboard shortcuts, Privacy, Backup and recovery, Performance, About. |
| **Snake** | Canvas Snake on a 20×20 board that speeds up as you grow, with pause, auto-pause on focus loss and a persistent top-five leaderboard. |
| **Foundy Notes** | Folders, rich-text toolbar, live search, autosave, export a copy to Documents, delete. |
| **Foundy Code** | Syntax-highlighted editor over virtual files: tabs, language indicator, save, download, create files in Projects. |
| **Foundy Paint** | Canvas drawing with brush colour and size, layers, undo/redo, clear, and save a PNG to Pictures. |
| **Foundy Media** | Audio and video library from your files and Music folder with custom player controls, seek, volume and prev/next. |
| **Foundy Photos** | Upload images, viewer with prev/next and slideshow, download, set as wallpaper, move to the Recycle Bin. |
| **Foundy Calendar** | Month view, events with time, notes and reminders, jump to today, delete events. |
| **Foundy Tasks** | Tasks with priority and due date, complete, filter, search, clear completed. |
| **Foundy Clock** | Live clock, stopwatch with laps, and timers that notify you when they finish. |
| **Foundy Store** | Browse, search and filter all apps by category; remove and reinstall non-core apps without losing their data. |
| **Foundy Help** | Searchable help topics, keyboard shortcut reference, and actions that open the relevant app or Settings section. |

## Install and go offline

The production build is an installable PWA:

- `npm run build && npm run preview` serves it on `http://127.0.0.1:4173` (Chromium treats `localhost`/`127.0.0.1` as a
  secure context, so the service worker registers).
- After the first visit the whole app shell is precached, including all ten lazily-loaded app chunks, so the
  desktop reloads and every app opens with the network cut.
- When a new build is deployed, the worker waits; an **“Update ready”** banner appears and nothing reloads until
  you press **Reload to update**. Your data is never in Cache Storage, so updates can't erase it.
- Manifest shortcuts open `/?app=files`, `/?app=terminal` or `/?app=settings` directly.
- `node scripts/verify-pwa.mjs` starts its own preview server, cuts the network and checks all of this (21 checks).

## Screenshots

| | |
| --- | --- |
| ![Start menu with app search](artifacts/pass-start-menu.png) | ![Files](artifacts/pass-app-files.png) |
| ![Terminal](artifacts/pass-app-terminal.png) | ![Foundy Notes](artifacts/pass-app-notes.png) |
| ![Foundy Code](artifacts/pass-app-code.png) | ![Foundy Paint](artifacts/pass-app-paint.png) |
| ![Foundy Photos](artifacts/pass-app-photos.png) | ![Foundy Media](artifacts/pass-app-media.png) |
| ![Foundy Calendar](artifacts/pass-app-calendar.png) | ![Foundy Tasks](artifacts/pass-app-tasks.png) |
| ![Foundy Clock](artifacts/pass-app-clock.png) | ![Foundy Store](artifacts/pass-app-store.png) |
| ![Foundy Help](artifacts/pass-app-help.png) | ![Settings](artifacts/pass-app-settings.png) |

More in [`artifacts/`](artifacts): the original apps (Text Editor, Calculator, System Monitor, Snake), light theme
views, the notification centre, and phone-width views (desktop, Start menu, Files, Calculator, Notes).

## Getting started

Requires Node.js 20.19+ or 22.12+ (the versions Vite 8 supports; developed on Node 26).

```bash
npm install
npm run dev          # http://127.0.0.1:5173
```

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Vite dev server on `127.0.0.1:5173` (no service worker in dev) |
| `npm run build` | Type-check and build the production bundle to `dist/` (stamps `dist/sw.js` with the precache list) |
| `npm run preview` | Serve the production build on `127.0.0.1:4173` |
| `npm test` | Run the Vitest unit tests (10 files) |
| `npm run test:watch` | Run Vitest in watch mode |
| `npm run test:e2e` | Run the Playwright end-to-end suites (headless; starts its own dev server on port 5173, set `PW_PORT` to use another port) |
| `npm run typecheck` | Run the strict TypeScript check |
| `node scripts/verify-pwa.mjs` | After `npm run build`: production PWA/offline/update verification on its own preview port (4390) |
| `node scripts/browser-pass.mjs` | Optional: regenerate the screenshots in `artifacts/pass-*.png` (set `FOUNDYOS_URL` to target another server, e.g. the preview build) |

## What is simulated

- **System Monitor** figures (CPU, memory, charts, processes) are generated locally for demonstration and never
  measure the real device. The app labels this in its UI.
- **The filesystem is virtual**: it lives in this browser's `localStorage` and IndexedDB; nothing is written to your
  real disk. Terminal paths such as `/home/foundy` exist only inside FoundyOS.
- **Top-bar network, sound and battery icons are decorative.**
- **Notifications are in-app only** unless you explicitly allow browser notifications in Settings → Notifications;
  nothing is sent to a server either way.
- **The terminal is a simulation** of a shell over the virtual filesystem (no real processes, binaries or network).
- **Clock timers, Calendar reminders and Tasks due dates** run only while FoundyOS is open in a tab.

## Testing

- **Unit tests** (Vitest + jsdom): **264 tests in 10 files** — calculator, Snake, storage parsing, the Zustand store
  (including Recycle Bin restore/dedupe), terminal v1 and v2, virtual filesystem v1 and v2, zip, file kinds, event
  bus, snap/workspaces/shortcuts, syntax highlighter, preferences/session/trash/app-data slices.
- **End-to-end tests** (Playwright, headless only): **90 tests in 16 spec files** run against a fresh dev server in
  the `chromium` project; `v11-responsive.spec.ts` additionally runs in `tablet` (834 × 1112) and `mobile`
  (390 × 844, touch) projects. Every test fails if the page logs a `console.error` or throws. `firefox` and `webkit`
  projects are configured too — see [HANDOFF.md](HANDOFF.md#verification) for the latest results and the Firefox
  environment limitation.
- **PWA** (`scripts/verify-pwa.mjs`): 21 checks against the production build — manifest and icons, service worker
  install/claim, precache contents, offline reload, all 17 apps offline, data persistence, `?app=` shortcut and the
  update handshake.

```bash
npm run typecheck && npm test && npm run test:e2e && npm run build && node scripts/verify-pwa.mjs
```

See [HANDOFF.md](HANDOFF.md) for the detailed feature list, verification table, fixed bugs and limitations,
[CHANGELOG.md](CHANGELOG.md) for what changed in 1.1, [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how it fits
together, and [DEVELOPMENT_PROGRESS.md](DEVELOPMENT_PROGRESS.md) for the phase-by-phase development record.

## Tech stack

React 19 · TypeScript (strict) · Vite 8 · Zustand · lucide-react · plain CSS with container queries · IndexedDB ·
Service Worker + Cache Storage · Vitest · Playwright

## Project structure

```
index.html, public/                 entry page, favicon, manifest, icons and service worker (public/sw.js)
src/main.tsx, src/App.tsx           bootstrap, wallpaper, shell, global shortcuts, boot/lock, session restore
src/types.ts                        shared domain types (17 app ids, FS, windows, preferences, backup, …)
src/config/                         app registry and work-area constants
src/store/useOS.ts                  single typed Zustand store + split-slice persistence subscriptions
src/lib/                            pure logic: vfs, terminal, preferences, storage, blobStore, zip, highlight,
                                    fileKinds, bus, snap, workspaces, shortcuts, pwa, calculator, snake, …
src/hooks/                          useAppState (per-app persisted slice), useBlobUrl, useResolvedTheme
src/components/                     TopBar, Dock, StartMenu, NotificationCenter, DesktopIcons, WindowLayer,
                                    WindowFrame, UpdateBanner, AppIcon, BrandMark
src/apps/                           17 apps + registry.tsx (lazy loading) + AppErrorBoundary.tsx
src/styles/                         tokens/themes, shell, apps, v1.1 overrides, responsive rules
tests/                              Vitest unit tests (10 files, 264 tests)
e2e/                                Playwright specs (16 spec files, 90 tests + responsive projects) and helpers
scripts/                            verify-pwa.mjs, browser-pass.mjs, make-icons.mjs
docs/ARCHITECTURE.md                developer guide
artifacts/pass-*.png                screenshots captured from the production build
```
