# Changelog

All notable changes to FoundyOS. Format loosely follows Keep a Changelog; versions follow semantic versioning.

## [2.0.0] — “Glasswave” — 2026-12-21

### Highlights
- Major overhaul of the shell, window manager, FoundyFS, Settings, Terminal, Files and System Monitor.
- New **Tasks** app (eighth app), versioned backup export/import with preview, Trash with restore, favorites, opt-in session restore, window snapping and keyboard window management.
- Progressive Web App: relative build base, web manifest, SVG + PNG + maskable icons, hand-written service worker with update detection banner.
- Tooling and docs: ESLint 9 flat config, CI workflow, full documentation set, CHANGELOG, CONTRIBUTING, SECURITY, roadmap.

### Added
- **Shell**: Command Center search results for settings pages and actions (toggle theme, next wallpaper, toggle DND, minimise all, keyboard shortcuts); real online/offline indicator; Do Not Disturb indicator and muted notifications; persistence-failure banner; update-ready banner with reload action; desktop brand “Glasswave · 2.0”.
- **Window manager**: snap left/right (half of the work area, or fill when too narrow), drag-to-edge snap preview portal, double-click/button maximise, `Ctrl/Cmd + Alt + Arrow keys` and `Tab` shortcuts, window cycling that skips minimised windows, snapped state persisted in sessions.
- **Session restore**: optional setting that writes window layout to `foundyos.state.v1` under `session` and rehydrates it clamped to the work area.
- **Settings**: rewritten with eight sections (Appearance, Desktop & dock, Display, Accessibility, Notifications, Storage, Backup & recovery, About & system). New controls for custom accent colour, custom wallpaper upload/remove (1.1 MB limit), dock size, interface scale (90–125%), session restore, Do Not Disturb, notification history clearing, storage breakdown, browser storage estimate, Trash emptying, backup export/import, shortcut reference and system info.
- **FoundyFS**: `trashNode`, `restoreFromTrash` (auto-renames on collision), `deleteFromTrash`, `emptyTrash`, trash-aware reads/search/rename/write, `copyNode` (with cycle checks and auto-rename), `duplicateNode`, `moveNode`, `nodeByteSize`/`totalContentBytes`.
- **Files (Foundy Explorer)**: Trash mode, delete → Trash with “Move to Trash” confirmation, favorites sidebar, properties dialog with download, image preview dialog, upload (text/images up to 1.2 MB), sorting, drag-to-move onto folders, mobile Places drawer.
- **Terminal**: multi-tab interface, new commands `cp`, `mv`, `grep`, `find`, `head`, `tail`, `wc`, `history`, `sysinfo`, `theme`, path and command completion helper, per-tab history/input, status bar.
- **Tasks app**: task creation with priority/category/due date, completion toggle, filters (status, priority, category), search, clear completed, delete, persistence with validation and a 500-task cap.
- **System Monitor**: replaced simulated charts with truthful metrics — open windows with Close/Restart, FoundyFS statistics, session uptime, browser-reported environment (viewport, online, CPU cores, device memory, storage estimate, navigation timing) and the in-app error log.
- **PWA**: `public/manifest.webmanifest`, `public/sw.js`, `public/icons/*`, `src/lib/pwa.ts`; registration only in production builds; `base: './'` in Vite for static/GitHub Pages hosting.
- **Libraries**: `src/lib/backup.ts` (versioned backup envelope, parse/validate/preview, download helper, 2 MB limit), `src/lib/errorLog.ts` (global error capture + store for System Monitor), `src/lib/version.ts`, `formatBytesSafe`, `accentFromHex`.
- **Tests**: new unit suites `tests/trash.test.ts`, `tests/backup.test.ts`, `tests/terminal-extra.test.ts`, `tests/store-v2.test.ts`; new E2E specs `tasks`, `files-v2`, `windows-v2`, `settings-v2`, `terminal-v2`, `pwa`; existing System Monitor E2E replaced by real-metrics assertions.

### Changed
- Version bumped to `2.0.0`; shell version `1.1`; app codename “Glasswave”.
- Storage envelope stays `version: 1` under `foundyos.state.v1`; new fields (`favorites`, `tasks`, `session`, optional settings) are additive and omitted until used, so older snapshots load and existing data is preserved.
- Files UI delete now moves items to Trash (permanent delete via Trash, Settings storage, or `rm` in Terminal). Terminal `rm` stays permanent and unchanged.
- `updateSettings` removes optional settings equal to their defaults to keep snapshots minimal.
- Desktop dock stays inside narrow phone viewports with 8 apps; the shell root can no longer scroll programmatically (`overflow: clip`), fixing a phone-width horizontal shift.
- Top bar decorative sound/battery icons removed.

### Fixed
- `find . <pattern>` incorrectly treated `<pattern>` as the path when `.` was passed explicitly.
- Phone-width (390 px) layout shift after opening the Start menu or windows caused by dock overflow scrolling the shell root.
- Dead `OPERATOR_LABELS` constant removed from Calculator.

### Security
- Backup imports are size-limited and fully re-validated with the same sanitizers as stored state (no trusted payload slices).
- Custom wallpapers must be `data:image/*` URLs under 1.5 M characters; custom accents must be `#rrggbb`.
- Added global `error` / `unhandledrejection` capture for the in-app error log.
- `npm install` reported 0 known vulnerabilities (see HANDOFF for the date).

## [1.0.0] — 2026-12-20

Initial public baseline: glass desktop shell, seven apps (Files, Terminal, Text Editor, Calculator, System Monitor with simulated data, Settings, Snake), Start menu, notification centre, themes, localStorage persistence, 197 unit tests and 46 Playwright tests.
