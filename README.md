# FoundyOS 2.0 “Glasswave”

A local-first browser desktop environment with its own identity: glass surfaces, a DevFoundy-style accent system, animated wallpapers, a dock, a Command Center, a real working window manager, a virtual filesystem with Trash and backups, eight working apps and installable PWA support.

No accounts, no backend, no paid APIs, no external network calls. Everything stays in this browser.

![FoundyOS desktop in dark mode](artifacts/pass-desktop.png)

## Highlights

- **Desktop shell** — four animated wallpapers plus custom wallpaper upload, desktop shortcuts, desktop context menu, live clock, real online/offline indicator, Do Not Disturb indicator, and a Start menu that doubles as a Command Center (apps, files, settings pages and system actions in one search).
- **Window manager** — drag, eight-edge resize, minimise, maximise/restore, focus/z-order, drag-to-edge snap previews, left/right half snapping, keyboard window management (`Ctrl/Cmd + Alt + ←/→/↑/↓`), window cycling (`Ctrl/Cmd + Alt + Tab`), geometry clamped to the work area.
- **Session restore (opt-in)** — when enabled in Settings → Desktop & dock, open windows return after reload with position, size, snapped state and minimised state. Off by default.
- **FoundyFS** — a shared virtual filesystem API with folders, files, Trash with restore and permanent delete, copy/move/duplicate, search, favorites, byte accounting and backup import/export. Existing `foundyos.state.v1` data loads unchanged.
- **Themes and accessibility** — dark, light and system theme, five preset accents plus any custom hex accent, reduce motion, high contrast, larger text, reduce transparency, and 90–125% interface scaling.
- **Notifications** — unread state, mark all read, clear history, in-app actions, Do Not Disturb that truly pauses new notifications.
- **PWA** — web manifest, SVG + PNG icons (including maskable), service worker with offline app shell, update detection banner and a “Reload to update” action. Works as a static site (relative `base: './'` for GitHub Pages).
- **Backup and recovery** — export a versioned JSON backup (download), import it after a preview, and cancel safely. Invalid files get readable errors. Storage failures show a persistent banner instead of failing silently.

## Apps

| App | What it does |
| --- | --- |
| **Files** | Places sidebar, favorites, Trash mode (`Restore`, `Delete forever`, `Empty Trash`), breadcrumbs, back/forward/up, grid and list views, sorting (name, modified, size), search, new folder/file, rename, duplicate, delete to Trash with confirmation, properties with download, image previews, drag-and-drop move onto folders, uploads (text and images up to 1.2 MB), mobile Places drawer. |
| **Terminal** | Multi-tab `foundysh` (up to 6 tabs) over FoundyFS: `help`, `ls`, `cd`, `pwd`, `mkdir`, `touch`, `echo` (`>`/`>>`), `cat`, `cp [-r]`, `mv`, `rm [-rf]`, `rmdir`, `grep [-in]`, `find [-name]`, `head`, `tail`, `wc`, `tree`, `history`, `sysinfo`, `whoami`, `date`, `neofetch`, `theme`, `clear`; per-tab history, Tab completion of commands and paths, candidate hints, colour-coded output. |
| **Text Editor** | Multi-tab text editing backed by FoundyFS with unsaved-change prompts, `Ctrl/Cmd + S` save, Save as, open other files and document counts. |
| **Tasks** *(new)* | Create tasks with priority, category and due date; filter by status, priority, category; search; clear completed; persisted with the rest of your data. |
| **Settings** | Eight sections: Appearance, Desktop & dock, Display, Accessibility, Notifications, Storage, Backup & recovery, About & system. Every control changes real behaviour. |
| **System Monitor** | Truthful, developer-oriented monitoring: open FoundyOS windows with close/restart, FoundyFS file/folder/byte statistics, session uptime, browser-reported viewport, online state, CPU cores, device memory, storage estimate and navigation timing, plus the in-app error log. No simulated CPU or RAM charts. |
| **Calculator** | Keypad and keyboard input, `+ − × ÷ ^`, parentheses, percent, live preview, history and friendly errors. |
| **Snake** | Canvas Snake with growing speed, pause and auto-pause, keyboard focus handling and a persistent top-10 leaderboard. |

## Screenshots

| | |
| --- | --- |
| ![Start menu / Command Center](artifacts/pass-start-menu.png) | ![Files](artifacts/pass-app-files.png) |
| ![Terminal](artifacts/pass-app-terminal.png) | ![Text Editor](artifacts/pass-app-editor.png) |
| ![Calculator](artifacts/pass-app-calculator.png) | ![Snake](artifacts/pass-app-snake.png) |
| ![System Monitor](artifacts/pass-app-monitor.png) | ![Settings](artifacts/pass-app-settings.png) |
| ![Tasks](artifacts/pass-app-tasks.png) | ![Command Center search](artifacts/pass-start-search.png) |
| ![Notification centre](artifacts/pass-notifications.png) | ![Light theme desktop](artifacts/pass-desktop-light.png) |

Phone layout (390 × 844): [desktop](artifacts/pass-mobile-desktop.png) · [Start menu](artifacts/pass-mobile-start.png) · [Files](artifacts/pass-mobile-files.png) · [Calculator](artifacts/pass-mobile-calculator.png)

## Getting started

Requires Node.js 20.19+ or 22.12+ (developed on Node 26).

```bash
npm install
npm run dev          # http://127.0.0.1:5173
```

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Vite dev server on `127.0.0.1:5173` |
| `npm run build` | Type-check and build the production bundle (including PWA assets) to `dist/` |
| `npm run preview` | Serve the production build on `127.0.0.1:4173` (service worker registers here, not in dev) |
| `npm run typecheck` | Strict TypeScript check |
| `npm run lint` | ESLint 9 flat config (TypeScript, React hooks, JS/MJS) |
| `npm test` | Vitest unit tests |
| `npm run test:watch` | Vitest watch mode |
| `npm run test:e2e` | Playwright end-to-end tests (headless Chromium; reuses or starts the dev server on :5173) |
| `node scripts/browser-pass.mjs` | Optional: regenerate screenshots/console smoke run (`FOUNDYOS_URL` targets another server) |

Verify everything locally:

```bash
npm run lint && npm run typecheck && npm test && npm run build && npm run test:e2e
```

## What is real and what is not

Real: window geometry and snapping, session persistence, the virtual filesystem and its Trash, backups, tasks, settings, notifications/DND, online/offline state, browser-reported metrics in System Monitor, the in-app error log, the service worker and manifest.

Not real, by design: FoundyOS is a browser app, not an operating system. It has no access to host processes, hardware sensors or the real disk. Nothing in the UI claims otherwise.

## Documentation

- [HANDOFF.md](HANDOFF.md) — status, architecture, test results, limitations, next steps
- [CHANGELOG.md](CHANGELOG.md) — release history
- [docs/architecture.md](docs/architecture.md) — modules, state, persistence and shell services
- [docs/filesystem.md](docs/filesystem.md) — FoundyFS API, Trash, backups and storage keys
- [docs/app-development.md](docs/app-development.md) — how to add an app to FoundyOS
- [docs/keyboard-shortcuts.md](docs/keyboard-shortcuts.md) — shortcut reference
- [docs/privacy.md](docs/privacy.md) — what is stored and what never leaves the browser
- [docs/roadmap.md](docs/roadmap.md) — honest roadmap of remaining work
- [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md)

## Tech stack

React 19 · TypeScript (strict) · Vite 8 · Zustand · lucide-react · plain CSS with design tokens · Vitest + jsdom · Playwright. No runtime dependency other than React, Zustand and lucide-react.
