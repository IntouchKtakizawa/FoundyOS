# Architecture

FoundyOS is a single-page React 19 + TypeScript application built by Vite 8. State lives in one Zustand store; pure logic lives in `src/lib`; the shell and apps are plain React components styled with hand-written CSS.

## Layers

| Layer | Location | Responsibility |
| --- | --- | --- |
| Entry | `index.html`, `src/main.tsx` | Mount React, install global error logging, register the service worker in production builds |
| Types | `src/types.ts` | Shared domain types: settings, FoundyFS nodes, windows, notifications, tasks, backup-related window snapshots |
| Config | `src/config/apps.ts`, `src/config/layout.ts` | App registry (name, icon, colours, default and minimum window size) and work-area constants |
| State | `src/store/useOS.ts` | One typed Zustand store: windows, settings, filesystem, notifications, favorites, tasks, snake scores, UI actions, persistence subscription |
| Services | `src/lib/vfs.ts`, `storage.ts`, `backup.ts`, `terminal.ts`, `errorLog.ts`, `pwa.ts`, `color.ts`, `defaultData.ts`, `ids.ts`, `format.ts`, `version.ts` | Pure, testable logic with no React dependency |
| Shell | `src/App.tsx`, `src/components/*` | Wallpaper, top bar, dock, Start menu / Command Center, notification centre, desktop icons, window layer and window frame, snap previews |
| Apps | `src/apps/*` | Files, Terminal, Text Editor, Calculator, System Monitor, Settings, Snake, Tasks |
| Styles | `src/styles/base.css`, `shell.css`, `apps.css`, `extra-apps.css`, `overhaul.css`, `responsive.css` | Design tokens and themes, shell layout, app styles, 2.0 additions, container/viewport queries |

## Store and window management

- `useOS` keeps `windows: WindowState[]` with `id === appId` (one window per app), `activeWindowId`, `nextZ`, and per-window `x, y, width, height, minimized, maximized, restoreRect, snapped, launchData`.
- Motion: `openApp`, `closeWindow`, `focusWindow`, `minimizeWindow`, `minimizeAll`, `toggleMaximize`, `snapWindow`, `cycleWindows`, `moveWindow`, `resizeWindow`, `syncWorkArea`. All geometry is clamped to the work area (`fitRect`) and re-clamped when the viewport changes.
- Snapping: `snapWindow(appId, 'left' | 'right', area)` fills half of the work area when `area.width >= 2 × min(width, area.width)`, otherwise fills the work area. `restoreRect` survives repeated snaps and is cleared by moving or resizing.
- Keyboard window management is handled in `App.tsx` (`Ctrl/Cmd + Alt + Arrow keys / Tab`). The active window is always `activeWindowId`; focus follows the top visible window when the active one is minimised or closed.

## Persistence

- Key: `foundyos.state.v1`; envelope `version: 1`. Older snapshots load unchanged because every new field is optional and omitted when unused/default.
- Durable slices: `settings`, `fs`, `notifications`, `snakeScores`, optional `favorites`, optional `tasks`, optional `session` (only when `settings.sessionRestore === true` and windows are open).
- `loadPersistedState()` / `parsePersistedState()` sanitize each slice independently, so a corrupt slice falls back to its default without discarding the others. Filesystem validation rejects parent cycles, dangling parents and invalid trash markers.
- The store subscription writes only when durable slices (or the session, if enabled) change. Failed saves are captured in `persistenceError` (`getSaveError()` / `describeSaveError()`) and shown in a shell banner; the next successful save clears it.
- See [filesystem.md](filesystem.md) for the FoundyFS API and backup format.

## Shell services

- **Command Center** (`StartMenu.tsx`): one search over apps, files, settings sections and actions. Results are substring matches over name/description/keywords; keyboard arrow navigation and Enter. Actions: toggle theme, next wallpaper, toggle DND, minimise all windows, open keyboard shortcuts.
- **Notifications**: store-backed with Do Not Disturb (`notify()` is a no-op while enabled), read state, clear history, 40-item cap and a 2.6 s toast pattern in apps.
- **Error log** (`errorLog.ts`): global `error` and `unhandledrejection` listeners feed a small store shown in System Monitor. Installed once in `main.tsx`.
- **PWA** (`pwa.ts`, `public/sw.js`): the service worker is registered only when `import.meta.env.PROD`. Navigations are network-first with a cache fallback; static assets are cache-first. A waiting worker posts `UPDATE_READY`; the shell shows a banner whose button sends `SKIP_WAITING` and reloads.
- **Backups** (`backup.ts`): separate envelope (`format: 'foundyos-backup'`, `version: 1`), exported with a Blob download, imported through a hidden file input plus confirmation preview.

## Design language

- Tokens in `src/styles/base.css`: colour, glass, spacing, radii, shadows, blur, focus ring, motion durations. Themes and accessibility flags are `data-*` attributes on `<html>` set by `App.tsx`.
- Accent colours: presets plus custom hex → `accentFromHex()` computes base/hover/soft/rgb variants.
- Interface scale sets the root `font-size` (16 px × scale, or 18 px with larger text); all sizing uses `rem`, so the whole shell scales.
- Reduced motion disables wallpaper drift and animation durations; high contrast strengthens borders/rings; reduced transparency replaces glass with solid surfaces.
- Phone layout: below ~440 px the dock shrinks to fit eight apps; the shell root uses `overflow: clip` so inner panels scroll, not the desktop.

## Performance notes

- The bundle is currently one main chunk (~440 kB JS, ~130 kB gzip at 2.0.0); code splitting by app is a roadmap item.
- Zustand selectors keep app re-renders scoped; the persistence subscription only serializes on durable changes.
- System Monitor measures only browser-reported values and FoundyFS statistics; no polling timers or animation loops were added beyond a 1 s uptime tick while the app is open.
