# FoundyOS 1.1 “Wavecrest” — Development Progress

Living record of the v1.1 work: what is done, how it was verified, what remains, and where to start next.
Newest state is always at the top of each section. All test results below are copied from real runs — nothing is
estimated.

_Last updated: 21 Dec 2026._

## Current phase

**Phase G — QA, documentation and release hygiene (complete locally; push / PR blocked).**

Phases A–F (core architecture, VFS + Terminal v2, desktop experience, the ten new apps, Settings, PWA/offline) are
implemented and verified: unit tests, typecheck, production build, PWA/offline checks, Chromium and WebKit full
suites, tablet + mobile projects, refreshed screenshots and version 1.1.0. The work is committed locally on `main`
in verified batches. It could not be pushed and no pull request could be opened because the GitHub CLI is not
authenticated in this environment (see Blockers). Firefox E2E could not run here (browser launch failure, also under
Blockers).

## Phase checklist

| Phase | Scope | Status |
| --- | --- | --- |
| A | Core architecture: split storage slices v2, app registry with lazy loading + error boundaries, shared libs (zip, highlight, file kinds, bus, snap, workspaces, shortcuts), preferences/session/trash/app-data persistence, backup/restore | Done |
| B | VFS + Terminal v2: uploads → IndexedDB blobs, inline previews, clipboard/copy/move/duplicate, Recycle Bin, multi-select, properties, sort/filter, downloads (file + folder zip); 12 new terminal commands, pipelines, aliases/env, history, completion | Done |
| C | Desktop experience: boot splash, lock screen + lockOnStart, snap layouts + shortcuts, 4 workspaces, Alt+Tab switcher, dock customisation, desktop menu, app switcher, `?app=` shortcuts, optional session restore, custom wallpapers | Done |
| D | Ten new apps: Notes, Code, Paint, Media, Photos, Calendar, Tasks, Clock, Store, Help | Done |
| E | Settings: 11 sections — appearance/custom wallpaper, personalization, accessibility, storage, applications, notifications, shortcuts, privacy, backup, performance, about | Done |
| F | PWA + offline: manifest, icons, stamped service worker with full precache, safe update banner, production verification script | Done |
| G | QA, docs, screenshots, version bump, commits, PR | Done except remote push / PR (no GitHub auth) |

## Completed

- **Recovered the interrupted work** from the previous session and established the rule that all v1.1 work lives in
  this checkout; the old scratch checkout was never edited.
- **Fixed real app bugs found by tests** (details below): Recycle Bin restore id, backup export hang, session-restore
  active-window z-order, shell shortcuts while locked, Media upload aggregation, Code `aria-pressed`.
- **Wrote new E2E coverage** for every v1.1 area: `v11-shell` (10), `v11-apps` (13), `v11-files` (7),
  `v11-terminal` (6), `v11-settings` (8), `v11-responsive` (4 tablet + 4 mobile).
- **Extended unit tests**: `tests/store.test.ts` Recycle Bin describe block (3 tests); v2 suites
  (`vfs-v2`, `terminal-v2`, `libs-v2`, `preferences-v2`).
- **PWA verification script** `scripts/verify-pwa.mjs` — 21 checks, starts its own preview server, restores
  `dist/sw.js` after the simulated-deploy check.
- **Screenshot helper** `scripts/browser-pass.mjs` extended to all 17 apps and v1.1 views.
- **Docs**: `README.md`, `HANDOFF.md`, `CHANGELOG.md`, `docs/ARCHITECTURE.md`, this file.

## Verification results (real runs)

| Check | Command / log | Result |
| --- | --- | --- |
| TypeScript | `npm run typecheck` → `/tmp/tc.log` | exit 0 |
| Unit tests | `vitest run` → `/tmp/vitest.log` | **10 files, 264 tests passed** (v1.0 baseline: 6 files, 197) |
| Build | `npm run build` → `/tmp/build-1.log` | exit 0; 1716 modules; `dist/sw.js` stamped (build id + 21 precache entries, no placeholders); Vite warns `INEFFECTIVE_DYNAMIC_IMPORT` for `blobStore` and `useAppState` (non-fatal) |
| PWA / offline / update | `node scripts/verify-pwa.mjs` → `/tmp/pwa-verify-4.log` | **21/21 checks passed** (exit 0) |
| E2E chromium (full) | `PW_PORT=5188 playwright test --project=chromium` → `/tmp/e2e-chromium-4.log` | **90 passed** (4.2 m), exit 0 — re-run after the WebKit blob-store change |
| E2E webkit (full) | `PW_PORT=5188 playwright test --project=webkit` → `/tmp/e2e-webkit-4.log` | **90 passed** (4.8 m), exit 0 — first run was 81 passed / 9 failed (`/tmp/e2e-webkit-1.log`), all traced to one blob-storage bug; the 28 affected tests passed after the fix (`/tmp/e2e-webkit-2.log`) |
| E2E tablet + mobile | `PW_PORT=5190 playwright test --project=tablet --project=mobile` → `/tmp/e2e-responsive-3.log` | **8 passed** (4 + 4, 18.3 s), exit 0 |
| E2E firefox | `PW_PORT=5189 playwright test --project=firefox e2e/calculator.spec.ts` → `/tmp/e2e-firefox-3.log` | 3/3 failed at `browserType.launch`: `Failed to launch the browser process … Could not find profile folder` — environment limitation, no test body ran |
| Screenshots | preview on 4390 + `FOUNDYOS_URL=http://127.0.0.1:4390 node scripts/browser-pass.mjs` → `/tmp/browser-pass-3.log` | 35 PNGs in `artifacts/pass-*.png`, `issues []` |
| Build #2 (after blob fix) | `npm run build` → `/tmp/build-2.log` | exit 0; 1716 modules; 21 precache entries; no placeholders |
| PWA #2 (after blob fix) | `node scripts/verify-pwa.mjs` → `/tmp/pwa-verify-5.log` | **21/21 checks passed**, exit 0 |

### Per-spec history during this recovery (all headless, `PW_PORT=5188`)

| Spec | Log | Outcome |
| --- | --- | --- |
| `e2e/v11-files.spec.ts` (7) | `/tmp/e2e-files-1.log` → `-2.log` → `-2b.log` | 4/7 → 6/7 (fixed wrong byte-count expectation) → 7/7 |
| `e2e/v11-terminal.spec.ts` (6) | `/tmp/e2e-terminal-1.log` → `-2.log` → `-2b.log` | 3/6 → 5/6 (fixed grep slice) → 6/6 |
| `e2e/v11-settings.spec.ts` (8) | `/tmp/e2e-settings-1.log` → `-2.log` → `-2b.log` → `-2c.log` → `-3.log` | 5/8 → fixed `exportBlobs` hang, test assumptions (core flags, dock defaults, session snapshot trigger) and `restoreWindows` z-order → **8/8** |
| `e2e/v11-shell.spec.ts` (10) | `/tmp/e2e-shell-3.log` (`--repeat-each=2`) | **20/20** after `stableBox` now waits for CSS entrance animations |
| Full chromium run #1 (90) | `/tmp/e2e-chromium-1.log` | 89 passed, 1 failed (`v11-shell` session restore: 13.65 px mid-animation measurement, not an app bug) → fixed `stableBox` → run #2 |
| Full chromium run #2 (90) | `/tmp/e2e-chromium-2.log` | 90 passed, exit 0 |
| Full webkit run #1 (90) | `/tmp/e2e-webkit-1.log` | 81 passed, 9 failed — Photos, Media, Paint, files uploads + audio/video preview + filter/sort, custom wallpaper, storage stats, backup. All showed “Browser blob storage is unavailable” or missing uploaded items |
| WebKit blob probe | `scripts/_probe_idb.mjs` (temporary, deleted) | Raw IndexedDB open works in WebKit, but `store.put(blob, key)` → `UnknownError: Error preparing Blob/File data to be stored in object store` → rewrote `putBlob`/`getBlob`/`exportBlobs` to use `{ type, ArrayBuffer }` records |
| WebKit re-run of the 3 affected specs (28) | `/tmp/e2e-webkit-2.log` | **28 passed** (1.7 m), exit 0 |
| Parallel chromium + webkit attempt | `/tmp/e2e-chromium-3.log`, `/tmp/e2e-webkit-3.log` | aborted: two Playwright runs sharing `artifacts/test-results` collided (`ENOENT … .playwright-artifacts-0`), and two Vite dev servers in one checkout conflict. Lesson: run Playwright projects sequentially on one checkout |
| Full webkit run #2 (90) | `/tmp/e2e-webkit-4.log` | **90 passed** (4.8 m), exit 0 |
| Full chromium run #3 (90) | `/tmp/e2e-chromium-4.log` | **90 passed** (4.2 m), exit 0 (after blob-store change) |
| Firefox probe | `/tmp/e2e-firefox-3.log` | launch fails: `Could not find profile folder` (see Blockers) |
| Screenshot pass v1.1 | `/tmp/browser-pass-2.log` → `-3.log` | first run timed out opening Notes from the dock at tablet width (extra apps live in Start there, not the dock) → switched to `openFromStart` → 35 shots, `issues []` |

## Remaining

Nothing required for the v1.1 release is open in the working tree. Blocked on the environment only:

1. Push the local commits and open a pull request — `gh` is not authenticated. From a machine with credentials:
   `git push -u origin main` (or push a feature branch and open the PR).
2. Run the `firefox` Playwright project where Firefox can launch (on this machine it exits with
   `Could not find profile folder`).
3. Optional follow-ups listed under “Recommended next steps (v2.0)” in `HANDOFF.md`.

## Planned commit batches (local `main`, no remote push)

1. `Recover FoundyOS v1.1 Wavecrest implementation` — the main v1.1 source, config, styles, PWA assets and app
   registry as recovered (everything that passes typecheck/unit/e2e as a whole).
2. `Fix Recycle Bin restore ids, backup blob export hang and session-restore z-order` — if the relevant hunks can be
   separated cleanly from the recovered baseline (otherwise this is covered by batch 1 and only the test additions
   are separate).
3. `Add v1.1 unit and end-to-end test coverage` — new `tests/*-v2.test.ts`, `tests/store.test.ts` additions,
   `e2e/v11-*.spec.ts`, `e2e/helpers.ts` animation-aware `stableBox`, `e2e/shell.spec.ts` snap update.
4. `Add PWA verification and screenshot scripts` — `scripts/verify-pwa.mjs`, `scripts/browser-pass.mjs`,
   `scripts/make-icons.mjs`.
5. `Document FoundyOS 1.1 and bump version to 1.1.0` — `README.md`, `HANDOFF.md`, `CHANGELOG.md`,
   `DEVELOPMENT_PROGRESS.md`, `docs/ARCHITECTURE.md`, `package.json`, `package-lock.json`.

## Modified / added files (working tree vs. `main` @ 6bb279d)

**Modified (tracked):** `index.html`, `playwright.config.ts`, `vite.config.ts`, `src/App.tsx`, `src/types.ts`,
`src/config/apps.ts`, `src/store/useOS.ts`, `src/lib/terminal.ts`, `src/lib/vfs.ts`,
`src/apps/FileManager.tsx`, `src/apps/Settings.tsx`, `src/apps/Terminal.tsx`, `src/components/Dock.tsx`,
`src/components/DesktopIcons.tsx`, `src/components/StartMenu.tsx`, `src/components/TopBar.tsx`,
`src/components/WindowFrame.tsx`, `src/components/WindowLayer.tsx`, `src/styles/index.css`, `e2e/shell.spec.ts`,
`e2e/helpers.ts`, `tests/store.test.ts`, `package.json`, `package-lock.json`.

**Added:** `public/manifest.webmanifest`, `public/sw.js`, `public/icons/*` (4 PNGs),
`src/apps/{Notes,Code,Paint,Media,Photos,Calendar,Tasks,Clock,Store,Help,registry,AppErrorBoundary}.tsx`,
`src/components/UpdateBanner.tsx`, `src/hooks/{useAppState,useBlobUrl}.ts`,
`src/lib/{blobStore,bus,fileKinds,highlight,preferences,pwa,shortcuts,snap,workspaces,zip}.ts`,
`src/styles/foundy-{shell,files-settings,apps}-v1.1.css`,
`tests/{vfs-v2,terminal-v2,libs-v2,preferences-v2}.test.ts`,
`e2e/v11-{shell,apps,files,terminal,settings,responsive}.spec.ts`,
`scripts/{verify-pwa,browser-pass,make-icons}.mjs`, `docs/ARCHITECTURE.md`, `CHANGELOG.md`,
`DEVELOPMENT_PROGRESS.md`.

**Removed (scratch probes from the interrupted session):** `scripts/_cache.mjs`, `scripts/_dbg.mjs`,
`scripts/_debug.mjs`, `scripts/_ff.mjs`, `scripts/_offline.mjs`, `scripts/_offline2.mjs`, `scripts/_offline3.mjs`,
`scripts/_probe.mjs`, `scripts/_update.mjs` (all untracked; never committed).

## Real bugs found and fixed during v1.1 verification

| Bug | Root cause | Fix | Covered by |
| --- | --- | --- | --- |
| Recycle Bin restore did nothing | Trash entry stored a fresh id; `restoreSubtree(state.fs, entry.id, …)` needs the deleted root node | Entry id = root node id; dedupe by id, newest first, cap 200 (`src/store/useOS.ts`) | `tests/store.test.ts` “Recycle Bin actions” (3), `e2e/v11-files.spec.ts` |
| Backup export never downloaded when a binary file was stored | `FileReader` awaited inside an IndexedDB `openCursor` callback → transaction auto-committed → `cursor.continue()` threw `TransactionInactiveError` | `exportBlobs` reads `getAllKeys()` + `getAll()` in one transaction, encodes after `oncomplete` (`src/lib/blobStore.ts`) | `e2e/v11-settings.spec.ts` backup test |
| Restored active window could render underneath another window | `restoreWindows` assigned z by saved array order (creation order) | Active window moved to the end of the stack (`src/store/useOS.ts`) | `e2e/v11-settings.spec.ts` personalization test, `e2e/v11-shell.spec.ts` session restore |
| `Ctrl/Cmd + K` and overlays while locked | Global shortcut handler did not bail out when locked | Guard on `locked` for shortcuts and overlay rendering (`src/App.tsx`) | covered by lock tests |
| Media uploads replaced the library instead of adding | Upload handler overwrote the list | Aggregate uploaded items into the library (`src/apps/Media.tsx`) | `e2e/v11-apps.spec.ts` Media |
| WebKit: uploads, Photos/Media/Paint saves, custom wallpaper all failed with “blob storage is unavailable” | This WebKit build rejects raw `Blob` values in IndexedDB (`Error preparing Blob/File data to be stored in object store`); a failed open was also cached forever | Store `{ __foundyBlob: 1, type, buffer: ArrayBuffer }`, rebuild the `Blob` on read, keep reading legacy `Blob` records; don't cache failed opens (`src/lib/blobStore.ts`) | WebKit run of `v11-apps`, `v11-files`, `v11-settings` (28/28) and the full WebKit suite |
| Code toolbar toggles not announced as pressed | Missing `aria-pressed` | Added `aria-pressed` (`src/apps/Code.tsx`) | `e2e/v11-apps.spec.ts` Code |

Test-side corrections (not app bugs): core-app list in Settings (`files, terminal, editor, calculator, monitor,
settings, store, help`; Snake is removable), all 17 apps on the dock by default, session snapshot only written on
window/focus/workspace changes while restore is enabled, `stableBox` waiting for entrance animations, macOS
`Meta` instead of `Control` for multi-select, `head`/`tail`/`grep` output-line shapes, PWA port 4190 blocked by
Node's `fetch` (switched to 4390).

## Known bugs / open issues

- None known in app behaviour at the time of writing: Chromium 90/90, WebKit 90/90, tablet + mobile 8/8, unit
  264/264, PWA 21/21.
- WebKit stores blobs as `{ type: ArrayBuffer }` records; Chromium stores the same new format from now on. Both
  read the legacy raw-`Blob` records, so profiles from earlier v1.1 builds keep working without migration.
- `exportBlobs` / `importBlobs` are exercised by the Settings backup E2E in Chromium and WebKit; there is no unit
  test for `blobStore.ts` itself (it needs a real IndexedDB, which jsdom lacks here) — a v2.0 item if
  `fake-indexeddb` is added.
- `npm run build` prints two `INEFFECTIVE_DYNAMIC_IMPORT` warnings (blobStore, useAppState are both statically and
  dynamically imported). Harmless, tracked as cleanup for v2.0.
- Vite main chunk ~493 kB raw / ~144 kB gzip; acceptable for a desktop shell, noted as a v2.0 optimisation.

## Blockers / environment limitations

- **Firefox**: Playwright fails to launch Firefox on this machine — `browserType.launch: Failed to launch the
  browser process`, browser log `Could not find profile folder` (probed with `e2e/calculator.spec.ts`, 3/3 failed
  before any page opened). Environment issue; documented in `HANDOFF.md`.
- **GitHub CLI**: `gh` is not authenticated → cannot push or open a pull request. All commits stay local on `main`.
- Port 5173 was occupied by a different checkout; all runs use `PW_PORT=5188` (Playwright config forces its own
  fresh dev server with `reuseExistingServer: false`).

## Exact next task

None in the working tree. To ship: from an authenticated machine run `git push -u origin main` (or push the local
`main` to a feature branch and open a PR) and, if a working Firefox is available, run
`PW_PORT=5188 npx playwright test --project=firefox`.

## Latest commit

See `git log --oneline -6`: the five v1.1 batches listed above sit on top of `6bb279d` (remote `main`, FoundyOS
1.0.0 baseline). They are local only — nothing was pushed and no PR was opened because `gh` is unauthenticated.
