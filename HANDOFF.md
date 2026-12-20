# FoundyOS — Handoff

FoundyOS is a browser-based desktop OS simulator: a macOS × Windows 11–style shell with original branding, glass surfaces, animated wallpapers, a dock, a Start menu with app/file search, a notification centre, light/dark themes, and seven working apps. Everything runs locally in the browser — no accounts, network calls, paid APIs or credentials.

Stack: React 19, TypeScript (strict), Vite 8, Zustand, lucide-react, plain CSS. Tests: Vitest (unit) and Playwright (headless Chromium only).

Repository: <https://github.com/IntouchKtakizawa/FoundyOS> (branch `main`). `README.md` is the short introduction; this file is the detailed handoff.

## Run it

```bash
npm install
npm run dev          # http://127.0.0.1:5173
npm test             # Vitest unit tests
npm run test:e2e     # Playwright, headless, reuses or starts the dev server on :5173
npm run typecheck
npm run build        # tsc -b && vite build → dist/
npm run preview      # serves dist/ on http://127.0.0.1:4173
node scripts/browser-pass.mjs   # optional: refresh artifacts/pass-*.png (set FOUNDYOS_URL to target preview)
```

## What is implemented

### Desktop shell
- **Desktop** with four animated wallpapers (Aurora, Sunset, Ocean, Forest), a desktop brand mark, and four shortcuts (Files, Projects, Welcome.md, To do.txt). Shortcuts are single-click selectable and open with double-click or Enter/Space. Right-clicking the desktop opens a context menu: Open Files, Open Terminal, Open Settings, switch light/dark theme, Change wallpaper (opens Settings → Appearance) and Minimize all windows.
- **Top bar**: Start button, workspace label, live local clock (date + 12-hour time), search button, decorative network/sound/battery indicators, light/dark toggle, notification bell with unread badge.
- **Dock**: Start button plus the seven apps, with tooltips, running/active indicators, click-to-launch, and click-to-focus.
- **Windows**: open from the dock, Start menu, desktop or notifications. Each app has at most one window; opening again focuses it (and can pass launch data, e.g. "open this file here"). Drag by the title bar, resize from all eight edges/corners, minimise, maximise/restore (button or double-click on the title bar), close. Focus and z-order follow clicks, with the top visible window becoming active. Geometry is clamped to the work area (below the top bar, above the dock) and re-clamped when the viewport changes.
- **Start menu** (dock Start button, top-bar button, or `Ctrl/Cmd + K`): pinned apps, recent files/folders, live search across apps and every file/folder in the virtual filesystem, keyboard highlight navigation (arrow keys, Enter, Escape), and empty state. File results open in Text Editor; folders open Files at that location.
- **Notification centre**: unread count, per-item read state, "mark all as read", "clear all", empty state, Escape to close. Clicking a notification marks it read and, if it belongs to an app, opens/focuses that app. File and editor actions in the apps add notifications at the top.
- **Themes and accessibility**: dark, light, and "system" (follows the OS colour scheme live), five accent colours, four wallpapers, plus reduce motion, high contrast, large text, and reduce transparency. All are applied as `data-*` attributes on `<html>` and CSS variables.
- **Persistence**: theme/accent/wallpaper/accessibility settings, the whole virtual filesystem, notifications and Snake high scores are saved in `localStorage` under `foundyos.state.v1` (versioned, defensively parsed, each slice falls back independently if corrupt). Window layout, open windows and terminal history are session-only and are never written to storage.

### Apps
- **Files**: sidebar of places (Home, Desktop, Documents, Downloads, Pictures, Projects, Music) and drives; breadcrumb navigation with back/forward/up and history; grid and list views; search of the current folder (case-insensitive, matches part of a name); create folder, create file, rename, delete (always behind a confirmation dialog), item context menu; double-click opens files in Text Editor and navigates into folders; new text files can open straight in the editor. Rejects empty names, names with slashes, and duplicates with inline errors.
- **Terminal** (`foundysh`): `help`, `ls [-a] [path]`, `cd [path]`, `pwd`, `mkdir [-p] <name>`, `touch <file>`, `echo <text>` (with `>` / `>>` to write files), `cat`, `rm [-rf]`, `rmdir`, `tree [path]`, `clear`, `whoami`, `date`, `neofetch`. Command recall with ArrowUp/ArrowDown, Tab completion of commands and paths, `Ctrl+L` to clear, and a prompt that follows the working folder. Paths can be absolute, relative (`..`) or use `~`. It operates on the same virtual filesystem as Files and Text Editor. (There is no `mv`, `cp`, piping or globbing.)
- **Text Editor**: multi-tab editing of files from the virtual filesystem, dirty indicator, `Ctrl/Cmd + S` save, Save, Save as (choose name and folder, duplicate-name error), open another file, unsaved-changes confirmation when switching tabs/closing/opening another file, line/word counts, draft for untitled documents.
- **Calculator**: keypad and full keyboard support, `+ − × ÷ ^`, parentheses, unary sign, postfix `%`, decimals, live result preview, chained calculations after `=`, backspace, `AC`/Escape, friendly errors (e.g. divide by zero) and a 3-entry history.
- **System Monitor**: scrolling CPU and memory charts with labelled axes, stat tiles, and a simulated process table. Clearly marked **"Simulated data"** with an in-app notice; pause/resume control.
- **Settings**: Appearance (theme, accent, wallpaper), Accessibility (four toggles), About & data (version info, reset settings to defaults, clear all FoundyOS data with confirmation that wipes storage and reloads). Changes apply instantly and persist.
- **Snake**: canvas game on a 20×20 board with growing speed, food, win state, pause (button, Space, P or Escape), auto-pause when another window takes focus, keyboard focus returning to the game when Snake becomes the active window, game-over/win overlay, persistent top-10 high-score list (top five shown, best-first), and "Clear high scores" with confirmation.

### Responsive and polish
- Desktop-first layout, with container queries so each app reflows to its own window width (not just the viewport): Files drops its sidebar and switches to compact rows, Settings turns its section nav into a horizontally scrolling row and stacks theme/wallpaper cards, Snake stacks board and stats, System Monitor stacks charts, the editor simplifies its toolbar.
- At phone widths (≈390 px) the dock shrinks and stays on screen, the Start menu and notification centre span the viewport, and the page never scrolls horizontally.
- Motion: window open/restore/close transitions, Start menu and notification pop-ins, wallpaper drift, hover lifts; all disabled by the reduce-motion setting.

## Simulated, virtual or decorative (not real system data)
- **System Monitor figures** (CPU, memory, charts, processes) are generated locally for demonstration and never measure the real device or browser. This is stated in the app UI and by a badge.
- **The filesystem is virtual**: it lives only in this browser's `localStorage`. Files are not written to disk. It starts seeded with demo folders and files (Welcome.md, Getting Started.txt, Ideas.txt, hello.txt, Palette.txt, To do.txt).
- **Top-bar network, sound and battery icons are decorative** indicators, not live status.
- **Notifications are in-app only** — nothing is sent to the operating system; there are no push notifications or sounds.
- **The terminal is a simulation** of a shell over the virtual filesystem (no processes, pipes, globbing, or real commands).
- **Snake high-score dates** show "Mon D" of the local timestamp when the run finished.

## Known limitations / remaining issues
- Window layout (positions, sizes, maximised/minimised state, open windows) is intentionally session-only; a reload returns to a clean desktop. Only the durable slices listed above persist.
- On phone-width windows the Settings section tabs scroll horizontally inside the window (all three are reachable, but the last tab may start partly off-screen). The Files sidebar is hidden below a 760 px window width; places are reached via the breadcrumb/Home instead.
- Nothing exists until the first durable change (theme, setting, file, notification or score) — on a brand-new browser `localStorage` has no `foundyos.state.v1` key until then. This is deliberate: opening and moving windows never writes storage.
- End-to-end coverage runs in headless Chromium only (Playwright default); Firefox/WebKit and real touch devices were not tested. Responsive tests emulate a 390 × 844 viewport, not a real phone.
- Snake is verified through its state, overlay, HUD and persistence (including a deterministic game-over). Canvas pixels (snake/fruit drawing) are not asserted; sound is not implemented.
- No ESLint/Prettier config is included; type safety is enforced by strict `tsc` and the test suites.
- Fonts use local system stacks (Inter / SF Pro / Segoe UI style), so typography varies slightly by operating system. There are no web-font downloads.

## Verification (last run: 20 Dec 2026, headless Chromium, production build checked)

| Check | Command | Result |
| --- | --- | --- |
| TypeScript | `npm run typecheck` | passes, 0 errors |
| Unit tests | `npm test` (Vitest) | 6 files, **197 passed** |
| End-to-end | `npm run test:e2e` (Playwright, headless) | **46 passed**, 0 failed (~1.9 min) |
| Production build | `npm run build` | passes; `dist/index.html` 0.72 kB, CSS 84.04 kB (16.43 kB gzip), JS 357.50 kB (108.39 kB gzip) |
| Preview smoke | `npm run preview` + `FOUNDYOS_URL=http://127.0.0.1:4173 node scripts/browser-pass.mjs` | 18 screenshots captured, **0 console errors or warnings**, no page errors |

### E2E coverage by spec
- `e2e/shell.spec.ts` (7) — desktop load, theme toggle, window open/focus/drag/resize/minimise/maximise/restore/double-click/close, drag clamping, session changes never write storage, desktop shortcuts, desktop context menu.
- `e2e/start-menu.spec.ts` (7) — open/close from dock and top bar, pinned apps, recent files, search + empty state + Enter, arrow-key navigation, folder result opens Files at that folder, `Ctrl/Cmd + K`.
- `e2e/files.spec.ts` (5) — navigation (folders, places, history, breadcrumbs), create/validate/rename/delete, new file opens in Text Editor + item context menu, search + list view, persistence across reload.
- `e2e/terminal.spec.ts` (6) — welcome/prompt, core commands kept in sync with Files and Text Editor, unknown commands and errors, `help`, `clear` + history recall, folders/removal/`tree`.
- `e2e/editor.spec.ts` (3) — edit + `Ctrl/Cmd + S` + persistence + notification, discard prompt + Save as, opening another file with unsaved changes.
- `e2e/calculator.spec.ts` (3) — keypad + history, keyboard/parentheses/powers/percent/sign/decimals/backspace, divide-by-zero error and recovery.
- `e2e/monitor-settings.spec.ts` (6) — System Monitor simulated labelling + live animation, pause/resume; Settings theme/accent/wallpaper, accessibility attributes + reduced motion, persistence across reload, reset + clear-all-data.
- `e2e/notifications.spec.ts` (4) — unread state + Escape/toggle, click-to-read and open app, mark all read + clear + reload, app actions add notifications.
- `e2e/snake.spec.ts` (3) — start/pause (Space and button)/resume/auto-pause on focus loss/keyboard focus returns when refocused, deterministic zero-score game over saves nothing, seeded high scores + clear with confirmation + reload.
- `e2e/responsive.spec.ts` (2) — 390 × 844 viewport: dock/Start menu/editor fit without horizontal scrolling and search opens a file; Files CRUD, Calculator and Settings (scrolling tab row, stacked theme cards) usable in phone-width windows.

Every E2E test also fails if the page logs a `console.error` or throws an uncaught error. `e2e/helpers.ts` holds the shared fixtures (`gotoDesktop`, `launchFromDock`, `stableBox`, `seedPersisted`, `readPersisted`, …). E2E HTML reports, traces and failure screenshots are written under `artifacts/test-results` and `artifacts/playwright-report`.

### Unit tests (`tests/`, Vitest + jsdom)
`calculator.test.ts`, `snake.test.ts`, `storage.test.ts`, `store.test.ts`, `terminal.test.ts`, `vfs.test.ts` — cover the expression evaluator, Snake step/tick/scoring rules, storage parsing/sanitising/fallbacks, the Zustand store (windows, focus, clamp, notifications, scores, reset/clear), every terminal command and error path, and virtual filesystem helpers.

### Screenshots
`artifacts/pass-*.png` were regenerated from the production preview build: desktop (dark and light), Start menu + search, each of the seven apps, notifications, light Files/Settings, and the 390 × 844 phone views (desktop, Start menu, Files, Calculator).

## Project map

```
index.html, public/favicon.svg      entry page and original favicon
src/main.tsx, src/App.tsx           bootstrap, wallpaper, shell, global shortcuts (Ctrl/Cmd+K, Escape)
src/types.ts                        shared domain types (settings, filesystem, windows, notifications, scores)
src/config/apps.ts, layout.ts       app registry (sizes, icons, metadata) and work-area constants
src/store/useOS.ts                  single typed Zustand store + durable-state subscription
src/lib/                            pure logic: calculator, snake, terminal, vfs, storage, defaultData, color, ids
src/hooks/useResolvedTheme.ts       resolves "system" theme from prefers-color-scheme
src/components/                     TopBar, Dock, StartMenu, NotificationCenter, DesktopIcons, WindowLayer, WindowFrame, AppIcon, BrandMark
src/apps/                           FileManager, Terminal, TextEditor, Calculator, SystemMonitor, Settings, Snake
src/styles/                         base tokens/themes, shell, apps, extra-apps, responsive (container queries + viewport media queries)
tests/                              Vitest unit tests (6 files, 197 tests)
e2e/                                Playwright specs (10 spec files, 46 tests) + helpers
scripts/browser-pass.mjs            headless screenshot/console smoke helper → artifacts/pass-*.png
playwright.config.ts, vite.config.ts, tsconfig.json
```
