# FoundyOS

A fully functional desktop operating system simulator that runs entirely in the browser — a macOS × Windows 11–inspired glass shell with original branding, animated wallpapers, a dock, a Start menu with app and file search, a notification centre, light/dark themes, and seven working apps.

No accounts, no backend, no external network calls. Everything is stored locally in `localStorage`.

![FoundyOS desktop in dark mode](artifacts/pass-desktop.png)

## Highlights

- **Desktop shell** — animated wallpapers (Aurora, Sunset, Ocean, Forest), desktop shortcuts with selection, double-click and keyboard opening, right-click desktop menu, live clock.
- **Windows** — drag, resize from eight edges, minimise, maximise/restore (button or double-click), close, focus and z-order management, geometry clamped to the work area.
- **Start menu** — pinned apps, recent files, live search over apps and every file and folder (`Ctrl/Cmd + K`), arrow-key navigation and Enter to open.
- **Notification centre** — unread badge, per-item read state, mark all read, clear all, Escape to close; notifications open or focus their app.
- **Themes and accessibility** — dark, light and system themes, five accent colours, four wallpapers, reduce motion, high contrast, large text and reduce transparency.
- **Persistence** — settings, the virtual filesystem, notifications and Snake high scores survive reloads under the versioned `foundyos.state.v1` key. Window layout is session-only by design.

## Apps

| App | What it does |
| --- | --- |
| **Files** | Browse a virtual filesystem: places sidebar, breadcrumbs, back/forward/up, grid and list views, search the current folder, create folders and files, rename, delete with confirmation, item context menu, opens files in Text Editor. |
| **Terminal** | `foundysh` over the same virtual filesystem: `help`, `ls [-a]`, `cd`, `pwd`, `mkdir [-p]`, `touch`, `echo` (`>` / `>>`), `cat`, `rm [-rf]`, `rmdir`, `tree`, `clear`, `whoami`, `date`, `neofetch`; command history (↑/↓) and Tab completion. |
| **Text Editor** | Edit files with unsaved-change tracking, `Ctrl/Cmd + S` save, Save, Save as (name and folder), open other files, a discard confirmation, and line/word/character counts. |
| **Calculator** | Keypad and keyboard input, `+ − × ÷ ^`, parentheses, sign, postfix `%`, decimals, live result preview, friendly errors and a short history. |
| **System Monitor** | Animated CPU and memory charts and a process table — clearly labelled **simulated data**; pause/resume control. |
| **Settings** | Theme, accent, wallpaper, accessibility toggles, reset to defaults, and clear all FoundyOS data. |
| **Snake** | Canvas Snake on a 20×20 board that speeds up as you grow, with pause, auto-pause when another window takes focus, and a persistent top-five leaderboard (top ten stored). |

## Screenshots

| | |
| --- | --- |
| ![Start menu with app search](artifacts/pass-start-menu.png) | ![Files](artifacts/pass-app-files.png) |
| ![Terminal](artifacts/pass-app-terminal.png) | ![Text Editor](artifacts/pass-app-editor.png) |
| ![Calculator](artifacts/pass-app-calculator.png) | ![Snake](artifacts/pass-app-snake.png) |
| ![System Monitor](artifacts/pass-app-monitor.png) | ![Settings](artifacts/pass-app-settings.png) |
| ![Notification centre](artifacts/pass-notifications.png) | ![Light theme desktop](artifacts/pass-desktop-light.png) |

Phone layout (390 × 844): [desktop](artifacts/pass-mobile-desktop.png) · [Start menu](artifacts/pass-mobile-start.png) · [Files](artifacts/pass-mobile-files.png) · [Calculator](artifacts/pass-mobile-calculator.png)

## Getting started

Requires Node.js 20.19+ or 22.12+ (the versions Vite 8 supports; developed on Node 26).

```bash
npm install
npm run dev          # http://127.0.0.1:5173
```

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Vite dev server on `127.0.0.1:5173` |
| `npm run build` | Type-check and build the production bundle to `dist/` |
| `npm run preview` | Serve the production build on `127.0.0.1:4173` |
| `npm test` | Run the Vitest unit tests |
| `npm run test:watch` | Run Vitest in watch mode |
| `npm run test:e2e` | Run the Playwright end-to-end tests (headless Chromium; reuses or starts the dev server on port 5173) |
| `npm run typecheck` | Run the strict TypeScript check |
| `node scripts/browser-pass.mjs` | Optional: regenerate the screenshots in `artifacts/pass-*.png` (set `FOUNDYOS_URL` to target another server, e.g. the preview build) |

## What is simulated

- **System Monitor** figures are generated locally for demonstration and never measure the real device.
- **The filesystem is virtual** and lives only in this browser's `localStorage`; nothing is written to disk.
- **Top-bar network, sound and battery icons are decorative.**
- **Notifications are in-app only.**
- **Terminal** is a simulation of a shell over the virtual filesystem (no real processes, pipes or globbing).

## Testing

- **Unit tests** (Vitest + jsdom): 197 tests covering the calculator evaluator, Snake rules, storage parsing and fallbacks, the Zustand store, every terminal command and error path, and virtual filesystem helpers.
- **End-to-end tests** (Playwright, headless Chromium): 46 tests across ten spec files covering the shell, Start menu, each app, notifications and a 390 × 844 phone layout. Every test fails if the page logs a `console.error` or throws an uncaught error.

```bash
npm run typecheck && npm test && npm run test:e2e && npm run build
```

See [HANDOFF.md](HANDOFF.md) for the detailed feature list, remaining limitations and the latest verification results.

## Tech stack

React 19 · TypeScript (strict) · Vite 8 · Zustand · lucide-react · plain CSS with container queries · Vitest · Playwright

## Project structure

```
index.html, public/favicon.svg      entry page and original favicon
src/main.tsx, src/App.tsx           bootstrap, wallpaper, shell, global shortcuts
src/types.ts                        shared domain types
src/config/                         app registry and work-area constants
src/store/useOS.ts                  single typed Zustand store + persistence subscription
src/lib/                            pure logic: calculator, snake, terminal, vfs, storage, defaults
src/components/                     TopBar, Dock, StartMenu, NotificationCenter, DesktopIcons, WindowLayer, WindowFrame, icons
src/apps/                           FileManager, Terminal, TextEditor, Calculator, SystemMonitor, Settings, Snake
src/styles/                         tokens/themes, shell, apps, extra apps, responsive rules
tests/                              Vitest unit tests
e2e/                                Playwright specs and shared helpers
scripts/browser-pass.mjs            headless screenshot and console smoke helper
artifacts/pass-*.png                screenshots captured from the production build
```
