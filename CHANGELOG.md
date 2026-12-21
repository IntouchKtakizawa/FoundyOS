# Changelog

All notable changes to FoundyOS are recorded here.

## [1.1.0] — "Wavecrest" — 2026-12-21

The second major release turns the seven-app desktop simulator into a fuller local-first desktop environment:
ten new apps, a real virtual filesystem workflow, a richer terminal, far more personalisation, an installable
offline PWA, and split storage that preserves v1.0 data. Still no accounts, servers, paid APIs or network calls
at runtime.

### Added — desktop shell

- **Boot splash and optional lock screen.** A short non-interactive boot splash on start; `Ctrl/Cmd + Shift + L`
  locks the desktop behind an unlock button, and the `lockOnStart` preference locks it on launch.
- **Window snapping and layouts.** `Ctrl/Cmd + Alt + arrows` snap the active window to halves, quarters, top
  (maximise) and bottom; the title-bar layout menu snaps, maximises, moves the window to another workspace and
  restores the previous size.
- **Workspaces.** Four workspaces (`Ctrl/Cmd + Alt + 1…4`), a workspace switcher in the top bar, and a layout-menu
  action to move the focused window to another workspace. Windows remember their workspace.
- **Alt + Tab app switcher.** Hold `Alt` and tap `Tab` to cycle open windows; releasing `Alt` focuses the selection.
- **Dock personalisation.** Drag to reorder, context menu to move an app left/right, remove it or open its Settings
  page; core apps cannot be removed. All 17 apps sit on the dock by default; on narrow screens only the seven
  original apps remain on the dock and every app stays in the Start menu.
- **Desktop context menu extensions.** Next wallpaper, Settings sections, display/fullscreen, lock and minimise all.
- **PWA manifest shortcuts.** `/?app=terminal` (and `files`, `settings`) opens that app once and cleans the URL; other
  query parameters are kept and unknown `?app=` values are ignored.
- **Optional session restore.** Off by default. When "Restore windows" is enabled in Settings, the open windows,
  their geometry, workspace and focus are restored on reload; the restored active window is guaranteed to be on top.

### Added — Files (v1.1)

- **Uploads and binary storage.** Upload files or a whole folder; images, audio, video and other binary files are
  stored in IndexedDB (`foundyos-blobs`) and referenced from the virtual filesystem. Text files stay inline in the
  versioned v1 state.
- **Inline previews.** Text, images, audio and video preview inside Files, including custom audio/video player
  controls.
- **Clipboard and moving.** Copy, cut, paste, duplicate (`Name (2)` scheme) and move items between folders; moving a
  folder into its own subtree is rejected; binary blobs follow their nodes.
- **Recycle Bin.** Deleting items moves them to a Recycle Bin view with restore, delete forever, empty bin, and a
  capped history (200 entries). Restoring brings back folders with their whole subtree and de-duplicates clashing
  names. Emptying the bin from Settings is also supported.
- **Multi-select, properties, sort and filter.** Ctrl/Cmd-click and Shift-click selection drive a selection bar;
  properties show kind, size, location and timestamps; sort by name/date/size in either direction; filter by kind;
  grid and list views.
- **Downloads.** Download a single file with its content, or a folder as a `.zip` archive generated locally.

### Added — Terminal v2 (`foundysh`)

- **File commands:** `cp [-r]`, `mv`, `find`, `grep [-n] [-i]`, `head`, `tail`, `wc`.
- **Pipelines:** stdout of one command feeds the next (`cat notes.txt | grep alpha | wc -l`); a failing stage stops
  the pipeline with a clear error.
- **Shell state:** `alias`, `unalias`, `export`, `env`, with `$VAR` / `${VAR}` expansion and quoting. Aliases and
  variables live for the lifetime of the Terminal window.
- **History and completion:** `history` numbers every command and `history -c` clears it; Tab completes commands,
  aliases, paths and exported variable names.

### Added — Settings v1.1

Settings now has eleven sections: Appearance, Personalization, Accessibility, Storage, Applications, Notifications,
Keyboard shortcuts, Privacy, Backup and recovery, Performance and About.

- **Custom wallpapers** (Appearance). Upload an image (stored in IndexedDB), fit cover/contain, persist across
  reloads and replace with a built-in wallpaper or remove it; non-image files are rejected politely.
- **Storage.** Live counts of filesystem items, stored binary files and Recycle Bin entries, with "Empty Recycle Bin".
- **Backup & recovery.** Export a single JSON backup containing the filesystem, preferences, trash, per-app data and
  stored binary files; import validates the format, shows what will be replaced, asks for confirmation, restores
  everything and reloads. Invalid backups are rejected without touching existing data.
- **Notifications.** Per-item and bulk read state, clear all, and honest browser Notification permission reporting;
  a separate **Privacy** section clears stored notification history.
- **Applications.** Remove non-core apps and install them again without touching their data; core apps stay.
- **Personalization.** Reorder desktop shortcuts, toggle dock apps, dock magnification, icon size, startup
  preferences (restore windows, lock on start), and reset personalization to defaults.
- **Keyboard shortcuts, Performance and About.** A searchable shortcut reference, live browser values (window size,
  pixel ratio, online state, install mode, offline cache state, motion preference) and version/credits.

### Added — ten new apps

| App | Highlights |
| --- | --- |
| **Foundy Notes** | Folders, rich-text toolbar (bold/italic/underline), live search, autosave to a per-app slice, export a copy to Documents, delete. |
| **Foundy Tasks** | Add tasks with priority and due date, complete, filter, search, clear completed. |
| **Foundy Calendar** | Month navigation, events with time, notes and reminders, pick any day, delete events. |
| **Foundy Clock** | Live clock, stopwatch with laps, multiple timers that notify on completion. |
| **Foundy Store** | Browse, search and filter all 17 apps by category; remove and reinstall non-core apps. |
| **Foundy Help** | Searchable help topics, shortcut reference and actions that open the relevant app or Settings section. |
| **Foundy Photos** | Upload images, view them large with previous/next and slideshow, download, set as wallpaper, move to Recycle Bin. |
| **Foundy Media** | Audio and video library with custom player controls, seek, volume and next/previous. |
| **Foundy Code** | Syntax-highlighted editor over virtual files with tabs, language indicator, save, download and creating files in Projects. |
| **Foundy Paint** | Canvas drawing with brush colour and size, layers, undo/redo, clear, and saving a PNG to Pictures. |

### Added — PWA and offline

- `manifest.webmanifest` with icons (192, 512, maskable, apple-touch), standalone display and three shortcuts.
- A production-only service worker (`public/sw.js`) precaches the complete built app shell — HTML, CSS, the main
  bundle, all ten lazily-loaded app chunks, icons and manifest — so the desktop reloads and every app opens with no
  network. User data is never stored in Cache Storage.
- A safe update handshake: a new build installs and waits; an "Update ready" banner appears and nothing reloads
  until "Reload to update" is pressed. The old cache is deleted only after the new worker activates.
- Verified by `scripts/verify-pwa.mjs` (21 checks) against a real production build.

### Added — storage v2 and interoperability

- **Split slices.** v2 data lives beside the unchanged v1 state in its own keys: `foundyos.prefs.v2`,
  `foundyos.trash.v2`, `foundyos.app.<appId>.v2`, `foundyos.session.v2`, plus IndexedDB blobs. A corrupt slice cannot
  damage the others, and downgrading to v1.0 leaves files, settings, notifications and Snake scores intact.
- **Cross-app opening.** Files opens photos in Photos and text in the editor; Notes exports to Documents; Help and
  Store jump to apps and Settings sections; desktop shortcuts are reorderable.
- **App isolation.** Each app window is wrapped in an error boundary; a crash or a failed lazy import shows a
  recoverable panel in that window only.

### Changed

- Package version, page title, manifest, boot/start branding, `neofetch` and About now report **1.1.0 "Wavecrest"**.
- The top bar shows the current workspace label/switcher; the Start menu lists all 17 apps and searches them.
- Settings was rebuilt from three sections into eleven, while keeping the v1.0 settings tests passing.

### Fixed

- **Recycle Bin restore failed** because the trash entry stored a generated id instead of the deleted root node's
  id, so `restoreSubtree` could not find the root. Trash entries now use the root node id and de-duplicate by id.
- **Backup export hung forever when any binary file was stored.** `exportBlobs` awaited a `FileReader` inside an
  IndexedDB cursor callback; the transaction auto-committed and `cursor.continue()` threw
  `TransactionInactiveError`. It now reads all keys and blobs in one transaction and encodes them after it commits.
- **Session restore could show the active window underneath another window** because z-order followed the saved
  list's creation order. The restored active window is now moved to the top of the stack.
- **`Ctrl/Cmd + K` and other shell shortcuts no longer open the Start menu, notification centre, desktop menu or
  app switcher while the lock screen is showing.**
- Media uploads aggregate into one library entry instead of replacing it; Code's toolbar toggles report
  `aria-pressed` correctly to assistive technology.
- **Uploads failed in WebKit/Safari** because some WebKit builds reject storing `Blob` values in IndexedDB
  ("Error preparing Blob/File data to be stored in object store"). Blobs are now saved as a plain
  `{ type, ArrayBuffer }` record and converted back to a `Blob` on read; existing records written as `Blob` are
  still read, so no migration is needed. A failed IndexedDB open is no longer cached, so a transient failure does
  not disable blob storage until reload.

### Testing

- Unit tests: **264 passed** in 10 Vitest files (v1.0 baseline was 197 in 6 files). New files cover vfs v2, terminal
  v2, shared v2 libs (zip, file kinds, bus, snap/workspaces/shortcuts, syntax highlighter) and preferences v2.
- End-to-end tests: **90 Playwright tests in the chromium project** (v1.0 baseline was 46), plus tablet (834×1112)
  and mobile (390×844, touch) responsive projects; WebKit also runs the 90-test suite (see the verification table in
  [HANDOFF.md](HANDOFF.md) for the exact results and any environment limitations).
- PWA: `node scripts/verify-pwa.mjs` — 21/21 checks against the production preview build.

### Known limitations

- Firefox could not be launched by Playwright in the development environment ("Could not find profile folder"); it
  is left as a documented environment limitation, not an app failure.
- No ESLint/Prettier configuration is included; strict `tsc` and the test suites are the quality gate.
- System Monitor figures, decorative top-bar status icons and the terminal's process model remain simulations and
  are labelled as such in the UI. Notifications are in-app only; browser notifications appear only if the user
  explicitly grants permission in Settings.
