# Roadmap

This is the honest state after the 2.0 “Glasswave” overhaul. Completed items are in [CHANGELOG.md](../CHANGELOG.md).

## Done in 2.0

- Window snapping, keyboard window management, window cycling, opt-in session restore.
- FoundyFS Trash/restore, copy/move/duplicate, favorites, byte accounting.
- Files: Trash mode, favorites, properties, previews, uploads, sorting, drag-to-move, mobile drawer.
- Terminal: multiple tabs, new commands, completion, history, sysinfo, themes.
- Tasks app.
- Settings rewrite with eight sections, custom accent, custom wallpaper, dock size, interface scale, DND, notifications, storage, backup/restore, shortcuts, about.
- Versioned backup export/import with preview and validation.
- System Monitor rebuilt on real internal and browser-reported metrics; error log.
- Command Center settings and action results.
- PWA manifest, icons, service worker, update banner, relative build base.
- ESLint, CI workflow, documentation set, 262 unit tests and 60 E2E tests.

## Next priorities (recommended order)

1. **Code splitting and performance**
   - Lazy-load app components with `React.lazy` / dynamic imports so the initial bundle is smaller.
   - Measure with the Vite build report and Lighthouse before/after; only keep changes that measurably help.
   - Virtualise very large Files folders and the Command Center result list.
2. **Foundy Notes** (rich text + Markdown)
   - Reuse FoundyFS `.md` files; add Markdown preview in a sandboxed renderer (no raw HTML unless sanitised), autosave and export.
3. **Foundy Code**
   - Syntax highlighting for common languages, tabs, line numbers, find/replace, auto-indent and sandboxed HTML/CSS/JS preview (`iframe sandbox="allow-scripts"` with `srcdoc`, no same-origin).
   - Evaluate a lightweight editor (CodeMirror) versus bundle cost before adding a dependency.
4. **Foundy Calendar** and a desktop/Start menu upcoming-events widget.
   - Monthly/weekly views, local event persistence alongside Tasks.
5. **Foundy Paint / Photos / Media**
   - Canvas paint with PNG export to FoundyFS; gallery with zoom/rotate/slideshow using uploaded images; audio/video playback from user-selected files only (no bundled media).
6. **Foundy App Center**
   - App metadata pages from the registry (version, description, file types, window defaults), enable/disable optional apps, default associations. No untrusted third-party code execution.
7. **Desktop extras**
   - Draggable desktop icons with persisted positions and arrangement options.
   - Virtual desktops/workspaces with per-workspace windows.
   - Lock screen (local PIN-less “lock” is only a privacy screen, must be labelled honestly) and optional boot animation with reduced-motion respect.
   - Quick settings panel from the top bar (theme, DND, wallpaper, volume-free).
8. **Foundy Browser** (limited)
   - URL bar with explicit external-navigation fallback and iframe-friendly sites only; bookmarks/history in localStorage. Must respect `X-Frame-Options`/CSP and state the limits clearly.
9. **Local user profiles**
   - Multiple local profiles with independent state namespaces and a migration path. No cloud sync or accounts without a separately documented backend decision.
10. **Files polish**
    - Multi-selection with keyboard range selection, drag out to download, recent locations list, upload drag-and-drop onto the window.
11. **Storage and resilience**
    - Consider IndexedDB for large files with a migration strategy from `foundyos.state.v1` (preserving data, including export fallback).
    - Quota estimate refresh, storage usage per top-level folder.
12. **Security and quality**
    - Content-Security-Policy for production builds (accounting for inline style attributes; test in preview and dev separately).
    - Cross-browser Playwright projects (Firefox, WebKit) once CI time allows; real touch-device checks.
    - `npm audit` gate in CI and Dependabot.
    - Prettier or consistent formatting check (optional; ESLint already passes).
13. **Testing depth**
    - Component-level tests for complex dialogs; download content checks for Files; axe-based accessibility smoke test (respecting contrast and focus); screenshot refresh via `scripts/browser-pass.mjs` against the production preview.

## Known missing versus the 2.0 specification

- Notes, Code, Paint, Media, Photos, Calendar and Browser apps are not built. Text Editor covers plain-text/Markdown source editing with tabs.
- App Center, application permissions UI, and default-app associations are not built.
- Desktop widgets, draggable desktop icons, virtual desktops/workspaces, lock screen, boot animation and onboarding are not built.
- Local user profiles and any sync are not built.
- FoundyFS uses localStorage, not IndexedDB. Virtualised lists are not implemented.
- Files does not yet support multi-selection or keyboard range navigation.
- Fuzzy (typo-tolerant) search is not implemented; Command Center matching is substring-based.
- PWA install prompt uses the browser’s built-in UI; no custom install button is added yet.
- No CSP header/meta yet.
- E2E runs on Chromium only.
