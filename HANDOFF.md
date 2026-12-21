# FoundyOS — Handoff

FoundyOS 2.0 “Glasswave” is a local-first browser desktop environment: glass surfaces, a DevFoundy-style accent system, animated wallpapers, a dock, a Command Center, a real working window manager, a virtual filesystem (FoundyFS) with Trash and backups, eight working apps and installable PWA support. Everything runs in the browser — no accounts, network calls, paid APIs or credentials.

Stack: React 19, TypeScript (strict), Vite 8, Zustand, lucide-react, plain CSS. Tests: Vitest (jsdom) and Playwright (headless Chromium). Lint: ESLint 9 flat config.

Repository: <https://github.com/IntouchKtakizawa/FoundyOS> (branch `main`). `README.md` is the introduction; this file is the detailed handoff. The 2.0 overhaul is implemented as uncommitted working-tree changes on top of commit `6bb279d` (nothing was committed, pushed or deployed).

## Run it

```bash
npm install
npm run dev          # http://127.0.0.1:5173 (service worker is NOT registered in dev)
npm run lint
npm run typecheck
npm test             # Vitest
npm run build        # tsc -b && vite build → dist/ (includes manifest, sw.js, icons)
npm run preview      # serves dist/ on http://127.0.0.1:4173 (service worker registers here)
npm run test:e2e     # Playwright, headless; reuses or starts the dev server on :5173
FOUNDYOS_URL=http://127.0.0.1:4173 node scripts/browser-pass.mjs   # optional screenshots + console smoke
```

## Implementation status

### Completed and verified

#### Shell / desktop
- Desktop: four animated wallpapers (Aurora, Sunset, Ocean, Forest) plus custom uploaded wallpaper (≤1.1 MB, stored as a `data:image/*` URL), brand “FoundyOS · Glasswave 2.0”, four desktop shortcuts (single-click select, double-click/Enter/Space open), right-click desktop menu (Open Files/Terminal/Settings, switch light/dark theme, Change wallpaper → Settings, Minimize all windows).
- Top bar: Start, workspace label, live clock, Command Center button, **real** online/offline indicator (`network-status`), theme toggle, notifications with unread badge, Do Not Disturb indicator (`dnd-indicator`). Decorative sound/battery icons were removed.
- Dock: Start + eight apps (Files, Terminal, Text Editor, Calculator, System Monitor, Settings, Snake, Tasks), tooltips, running/active indicators. Shrinks at ≤440 px and ≤360 px so it fits narrow phone viewports.
- Command Center (Start menu, `Ctrl/Cmd+K`, top bar button): pinned apps (8), recent files, search over apps, files/folders, settings sections and actions. Actions: toggle theme, next wallpaper, toggle DND, minimize all windows, open keyboard shortcuts. Arrow keys + Enter navigation, Escape to close, empty state with reset.
- Notifications: unread badge, per-item read, mark all read, clear history, in-app actions, Do Not Disturb (suppresses new notifications, shows a note in the centre and a top bar indicator), Escape/backdrop close.
- Appearance: dark/light/system theme, five accent presets + custom hex accent, wallpapers, reduce motion, high contrast, larger text, reduce transparency, interface scale 90–125%, dock size small/medium/large.
- Shell banners: persistence failure (`persistence-banner`, readable quota/unavailable message, cleared by the next successful save) and service-worker update ready (`update-banner` + “Reload to update”).
- Phone layout: shell root uses `overflow: clip`; dock fits 8 apps; Start menu/windows fit 390 × 844 without horizontal scrolling.

#### Window manager
- Drag, eight-edge resize, minimize, maximize/restore (button or double-click), close, focus/z-order, geometry clamped to the work area and re-clamped on viewport changes.
- Snapping: drag to left/right edge shows a snap preview portal (`snap-preview-left|right|maximize`) and snaps on release; drag to top maximizes; `Ctrl/Cmd + Alt + ←/→` snaps; too-narrow work areas fill instead of splitting. Repeated snaps preserve the original `restoreRect`; moving/resizing clears `snapped`.
- Keyboard: `Ctrl/Cmd + Alt + ↑` maximizes, `↓` restores a maximized window or minimizes, `Ctrl/Cmd + Alt + Tab` cycles focus through visible windows (skips minimized). `data-snapped`, `data-maximized`, `data-minimized`, `data-active` reflect state.
- Opt-in session restore (Settings → Desktop & dock): when enabled, window layout is written under `session` and rehydrated on reload clamped to the work area, preserving snapped/minimized/maximized state and skipping unknown apps. Off by default; session changes never write storage while off.

#### FoundyFS (virtual filesystem)
- Shared API (`src/lib/vfs.ts`) with store actions; folders/files, nested paths, create/rename/write/read/search, copy (recursive, new ids, cycle protection, auto-rename), move (cycle protection), duplicate, permanent delete (`deleteNode`/`fsDeleteNode`/Terminal `rm`), Trash (`trashNode`, `restoreFromTrash` with auto-rename on clash, `deleteFromTrash`, `emptyTrash`, trash-aware reads/search/rename/write), favorites, size accounting.
- Storage envelope unchanged: key `foundyos.state.v1`, `version: 1`. New fields are optional and omitted when unused/default: `favorites?`, `tasks?`, `session?`, and optional settings (`interfaceScale`, `customAccent`, `dockSize`, `sessionRestore`, `doNotDisturb`, `customWallpaper`). Old snapshots load unchanged; `sanitizeSettings` for legacy input still returns the original seven keys.
- Defensive validation on load and backup import (cycles, dangling parents, invalid trash markers, limits).
- Backups: separate envelope `format: 'foundyos-backup'`, `version: 1`, `MAX_BACKUP_BYTES = 2_000_000`; export downloads JSON, import shows a preview (counts, export date, source version, file name) and requires confirmation; cancel preserves data; invalid/oversized files show readable errors. Session is included only when session restore is on.

#### Apps
- **Files (Foundy Explorer)**: places, favorites sidebar, Trash mode (`trash-item-*`, `trash-restore-*`, `trash-delete-*`, `files-empty-trash`), breadcrumbs, back/forward/up, grid/list views, sorting (name asc/desc, modified, size; folders first), current-folder search, new folder/file, rename, duplicate, delete to Trash with confirmation, properties dialog with Download, image preview dialog, uploads (text/images ≤1.2 MB, up to 12 per batch), drag-to-move files onto folders, keyboard Enter to open, mobile Places drawer below 760 px window width. Note: delete is now “Move to Trash”; Terminal `rm` stays permanent.
- **Terminal (`foundysh` 1.1)**: up to 6 tabs with independent cwd, output, history and input; commands `help`, `ls [-a] [path]`, `cd`, `pwd`, `mkdir [-p]`, `touch`, `echo` (`>`/`>>`), `cat`, `cp [-r]`, `mv`, `rm [-rf]`, `rmdir`, `grep [-in]`, `find [-name]`, `head [-n]`, `tail [-n]`, `wc`, `tree`, `history`, `sysinfo`, `whoami`, `date`, `neofetch`, `theme <dark|light|system>`, `clear`; per-tab ↑/↓ history, Tab completion of commands and paths with candidate listing, `Ctrl+L` clear, prompt follows cwd. `theme` updates the real theme setting; `sysinfo` reports FoundyFS stats + browser-reported viewport/online and says it does not control the real device.
- **Text Editor**: unchanged (multi-tab text editing, dirty tracking, `Ctrl/Cmd+S`, Save as, unsaved-change prompts, document counts).
- **Tasks (new)**: composer (title, priority high/medium/low, category, due date), validation, list with priority/category/due labels and overdue marker, filters (status all/open/done, priority, category), search, clear completed, delete; resets the composer after add; persisted; 500-task cap; empty state for no tasks and no filter matches.
- **Settings**: eight sections — Appearance, Desktop & dock, Display, Accessibility, Notifications, Storage, Backup & recovery, About & system. Controls listed under Shell/FoundyFS above; plus storage breakdown (real counts + snapshot bytes), browser storage estimate when supported, empty Trash with confirmation, clear notification history, export/import backup, system info, shortcut list, reset settings to defaults, clear all data (confirmation wipes the key and reloads). All controls change real behaviour.
- **System Monitor**: replaced simulated charts permanently. Shows FoundyOS-internal metrics (open windows with Close/Restart, FoundyFS files/folders/bytes/Trash/tasks/favorites, session uptime, version, stored notifications/scores, in-app errors) and clearly labelled browser-reported metrics (viewport, online, CPU cores, device memory, storage estimate, navigation timing). Explains what a web page cannot measure. No fabricated CPU/RAM/network data.
- **Calculator**: unchanged (keypad + keyboard, operators, parentheses, percent, live preview, history, friendly errors). Removed a dead `OPERATOR_LABELS` constant.
- **Snake**: unchanged (canvas 20×20, growing speed, pause/auto-pause, focus handling, persistent top-10 scores, clear with confirmation).

#### PWA and deployment
- `vite.config.ts` uses `base: './'` so `dist/` works from any sub-path (GitHub Pages compatible static hosting).
- `index.html`: manifest link, apple-touch-icon, description/meta, theme-color updated with theme.
- `public/manifest.webmanifest`: name/short_name FoundyOS, `start_url: './'`, `scope: './'`, `display: standalone`, icons (SVG any, 192 PNG, 512 PNG, 512 maskable PNG).
- `public/sw.js`: cache `foundyos-v2.0.0`; precaches app shell; network-first navigations with cache fallback; cache-first assets; removes old caches on activate; `SKIP_WAITING` message for safe update.
- `src/lib/pwa.ts`: registers `/sw.js` only when `import.meta.env.PROD`; dispatches `foundyos:update-ready` when a waiting worker exists; `applyUpdate()` posts `SKIP_WAITING` and reloads.
- Verified against the production preview (`vite preview`, port 4173): service worker reached `activated`, scope `http://127.0.0.1:4173/`, cache `foundyos-v2.0.0` created, page controlled after reload.

#### Engineering / quality
- ESLint 9 flat config (`eslint.config.js`) covering TS/TSX (recommended + React hooks rules), JS/MJS and the service worker; `npm run lint` passes with 0 problems.
- CI workflow `.github/workflows/ci.yml`: Node 22, `npm ci`, lint, typecheck, unit tests, build, install Chromium, E2E, upload Playwright report on failure. (Not executed on GitHub from this environment — only the local steps were run.)
- Docs: `README.md`, `CHANGELOG.md`, `CONTRIBUTING.md`, `SECURITY.md`, `docs/architecture.md`, `docs/filesystem.md`, `docs/app-development.md`, `docs/keyboard-shortcuts.md`, `docs/privacy.md`, `docs/roadmap.md`, this file.
- Error logging: `src/lib/errorLog.ts` installs `error` and `unhandledrejection` listeners and feeds the System Monitor error list.
- Screenshots: `artifacts/pass-*.png` regenerated from the 2.0 production preview (desktop, Command Center, search, 8 apps incl. Tasks, notifications, light theme Files/Settings, phone views), 0 console errors/warnings, 0 page errors.

### Not implemented (honest list — also in `docs/roadmap.md`)
- Additional spec apps: Foundy Notes (rich text/Markdown; Text Editor handles plain-text/Markdown source), Foundy Code (syntax highlighting, sandboxed preview), Foundy Paint, Foundy Media, Foundy Photos, Foundy Calendar, Foundy Browser.
- Foundy App Center (manifest pages, enable/disable, permissions UI, default app associations).
- Desktop widgets, draggable desktop icons persisted positions, virtual desktops/workspaces, lock screen, boot animation, onboarding, separate quick-settings panel.
- Local user profiles, optional auth/sync.
- IndexedDB storage (still localStorage), virtualised large lists, lazy-loaded apps/code splitting (single ~443 kB JS chunk).
- Files multi-selection / keyboard range selection; file “Recents” list; upload drag-and-drop onto window.
- Fuzzy (typo tolerant) search; Command Center is substring matching.
- Custom PWA install button (`beforeinstallprompt` not used; browser default install UI only).
- Content-Security-Policy; Firefox/WebKit Playwright projects; Prettier.

## Architectural decisions

- **Single store + pure libraries**: `src/store/useOS.ts` is the only stateful hub; `src/lib/*` stays pure and testable (vfs, storage, backup, terminal, errorLog, color, format, version, pwa).
- **Additive persistence**: keep `foundyos.state.v1` / `version: 1`; omit empty optional slices so the legacy key set (`fs`, `notifications`, `settings`, `snakeScores`, `version`) is unchanged until a feature is used. `updateSettings` deletes optional keys equal to defaults so snapshots match sanitize output.
- **Session is opt-in**: window layout writes only when `settings.sessionRestore === true`; the existing “shell changes never write storage” behaviour is preserved by default.
- **Trash on nodes**: trashed state is a `trashedAt` timestamp on the trashed root and inherited through ancestors; avoids a second storage structure and survives validation.
- **Backups are separate envelopes**: independent format/version from storage so corrupt or future backups are rejected with clear messages; accepted data is always re-sanitized.
- **Real metrics only**: System Monitor rewrite removed simulated CPU/RAM; existing simulated E2E tests were replaced with real-metric assertions.
- **Service worker hand-written** and registered only in production; no PWA plugin dependency.
- **CSS tokens + `overhaul.css`** imported last: adds all 2.0 styles without rewriting the existing token system; container queries continue to drive app-level responsiveness.
- **Version**: app `2.0.0`, codename “Glasswave”, `SHELL_VERSION = 1.1`.

## Verification results (run 21 Dec 2026 on this machine, headless Chromium)

| Check | Command | Result |
| --- | --- | --- |
| Lint | `npm run lint` | pass, 0 problems |
| TypeScript | `npm run typecheck` | pass, 0 errors |
| Unit tests | `npm test` | **262 passed** in 10 files (197 existing + 65 new) |
| End-to-end | `npm run test:e2e` | **60 passed**, 0 failed (~2.7 min) |
| Production build | `npm run build` | pass; `dist/index.html` 0.97 kB (0.50 kB gzip), CSS 102.03 kB (19.42 kB gzip), JS 443.27 kB (129.24 kB gzip); `dist/` includes manifest, `sw.js`, icons |
| Dependency audit | `npm audit --audit-level=high` | 0 vulnerabilities (after adding ESLint dev dependencies) |
| Preview smoke / screenshots | `FOUNDYOS_URL=http://127.0.0.1:4173 node scripts/browser-pass.mjs` | 19 screenshots written, `issues []` (no console errors/warnings, no page errors) |
| Service worker (preview) | headless script on `http://127.0.0.1:4173` | active + controlling; cache `foundyos-v2.0.0`; controlled after reload |
| Visual check | inspected desktop/System Monitor/Tasks/Settings screenshots | coherent layout, dock with 8 apps, no overlap observed in those views |

Not run: GitHub Actions workflow (no remote run), Firefox/WebKit browsers, real touch devices, Lighthouse/performance profiling, CSP validation.

### E2E coverage (60 tests, 16 spec files)
- `shell.spec.ts` (7) — shell basics, window drag/resize/min/max/close, clamping, storage untouched by window moves, desktop shortcuts and context menu.
- `start-menu.spec.ts` (7) — open/close, pinned apps, recent files, search/empty state/Enter, folder result, `Ctrl/Cmd+K`.
- `files.spec.ts` (5) — navigation, CRUD + validation, new file/context menu, search/list, persistence.
- `files-v2.spec.ts` (2) — Trash move/restore/delete forever/empty subtree; favorites, properties, sorting, search, text+image uploads, editor open and image preview.
- `terminal.spec.ts` (6) — welcome/prompt, core commands synced with Files/Editor, errors, help, clear/history, folders/tree/rm.
- `terminal-v2.spec.ts` (3) — tabs with independent cwd/output; cp/mv/grep/find/head/tail/wc/history/sysinfo/neofetch/theme and unsafe move errors; Tab completion and candidate listing.
- `editor.spec.ts` (3) — edit/save/persistence/notification, discard/Save as, switching with unsaved changes.
- `calculator.spec.ts` (3) — keypad/history, keyboard/expressions, divide-by-zero.
- `monitor-settings.spec.ts` (4) — System Monitor real internal metrics and browser-reported/empty-error states; Settings theme/accent/wallpaper, accessibility + persistence, reset + clear all.
- `notifications.spec.ts` (4) — unread/Escape/toggle, click-to-read/open app, mark all read + clear + reload, app actions.
- `snake.spec.ts` (3) — start/pause/resume/auto-pause/focus, deterministic game over, seeded scores + clear + reload.
- `responsive.spec.ts` (2) — 390 × 844 layout: dock/Start/editor fit; Files (sidebar hidden, CRUD), Calculator, Settings usable.
- `tasks.spec.ts` (2) — add/validate/filter/search/complete/clear/persist; reload persistence and delete.
- `windows-v2.spec.ts` (4) — keyboard snap/maximize/cycle/minimize; titlebar drag snap preview; opt-in session restore across reload (and default off); Command Center settings/actions and persistence error banner.
- `settings-v2.spec.ts` (2) — custom accent, wallpaper upload/validation/remove, dock size, interface scale, DND, clear notifications, storage breakdown; backup export (download + parse), import preview/cancel/confirm, invalid file error, crafted import + empty Trash.
- `pwa.spec.ts` (1) — manifest link + contents + all icons served, favicon, `sw.js` content, service-worker support.

Every E2E test fails on `console.error` or uncaught page errors via the auto fixture in `e2e/helpers.ts`.

### Unit tests (262 tests, 10 files)
- Existing: `calculator.test.ts`, `snake.test.ts`, `storage.test.ts`, `store.test.ts`, `terminal.test.ts`, `vfs.test.ts` (197, all still passing unchanged).
- New: `trash.test.ts` (trash/restore/auto-rename/delete/empty/copy/move/duplicate/sizes), `backup.test.ts` (envelope, preview, round-trip, legacy data, malformed/version/size rejection, sanitisation of hostile slices), `terminal-extra.test.ts` (new commands, flags, errors, sysinfo/theme/help, `completeInput`), `store-v2.test.ts` (snapping/cycling, openSettings, Trash/copy/move/favorites actions, tasks CRUD/cap/persistence, DND, session persistence + hydration, import filtering, save error reporting, optional settings sanitisation).

## Known bugs / quirks
- None known that fail tests. Quirks worth knowing:
  - `sanitizeSettings` clamps `interfaceScale` to 85–125 even if the saved value was invalid-but-numeric; non-numeric values fall back to default.
  - Files sort ties for `size-desc` fall back to name A–Z (all folders have size 0, so folders appear A–Z in that mode).
  - Settings sidebar subtitle truncates with ellipsis at default width (cosmetic).
  - Window animations briefly scale a window on open/restore; tests use stable bounding boxes.
  - The Start menu search matches substrings of concatenated label/keyword text, so a query like “toggle theme” does not match “Toggle light and dark theme”; use “theme” or “toggle light”.
  - Importing a file directly from another app’s temporary path shows that basename in the preview (expected File API behaviour).
- Repo state: all changes are uncommitted in the working tree; run `git status` / `git diff` before continuing.

## Recommended next steps
Follow `docs/roadmap.md`: (1) code splitting + bundle measurement; (2) Notes with sanitised Markdown preview; (3) Code editor with sandboxed preview after evaluating CodeMirror cost; (4) Calendar; (5) App Center metadata/enable-disable; (6) desktop icons/workspaces/quick settings; (7) local profiles; (8) IndexedDB migration for large files; (9) CSP, Firefox/WebKit projects, audit gate in CI; (10) Files multi-selection and virtualised lists. Bump to 2.1.0 for additive features, 3.0.0 if storage format or app runtime changes.

## Project map

```
index.html, public/                entry page, favicon, manifest.webmanifest, sw.js, icons/
src/main.tsx, src/App.tsx          bootstrap, error logging, SW registration, shell, global shortcuts, banners
src/types.ts                       shared domain types
src/config/apps.ts, layout.ts      app registry + work-area constants
src/store/useOS.ts                 Zustand store, window manager state, persistence + session hydration
src/lib/                           vfs, storage, backup, terminal, errorLog, pwa, version, color, format, defaultData, ids, calculator, snake
src/hooks/useResolvedTheme.ts      system theme resolution
src/components/                    TopBar, Dock, StartMenu (Command Center), NotificationCenter, DesktopIcons, WindowLayer, WindowFrame, AppIcon, BrandMark
src/apps/                          FileManager, Terminal, TextEditor, Calculator, SystemMonitor, Settings, Snake, Tasks
src/styles/                        base tokens, shell, apps, extra-apps, overhaul.css (2.0), responsive
tests/                             Vitest (10 files, 262 tests)
e2e/                               Playwright (16 spec files, 60 tests) + helpers
scripts/browser-pass.mjs           headless screenshot + console smoke helper → artifacts/pass-*.png
docs/                              architecture, filesystem, app-development, keyboard-shortcuts, privacy, roadmap
.github/workflows/ci.yml           CI workflow
eslint.config.js, playwright.config.ts, vite.config.ts, tsconfig.json
README.md, HANDOFF.md, CHANGELOG.md, CONTRIBUTING.md, SECURITY.md
```
