# Application development guide

FoundyOS apps are React components registered in one place and hosted inside the shared window frame. Follow the existing conventions instead of adding parallel infrastructure.

## Current app registry

`src/config/apps.ts` defines `APPS: Record<AppId, AppDefinition>` and `APP_ORDER`. An `AppDefinition` contains:

- `id` (same as the `AppId` union member in `src/types.ts`)
- `name`, `description`
- `icon` (lucide component), `tile` colour classes
- `defaultSize` and `minSize` (pixels)

`APP_ORDER` controls Start menu/Dock order. The current eight apps are Files, Terminal, Text Editor, Calculator, System Monitor, Settings, Snake and Tasks.

## Adding an app (checklist)

1. **Type** — add the id to `AppId` in `src/types.ts`. `APP_IDS` in `src/lib/storage.ts` is derived from the registry; keep them in sync. Add keywords to `APP_KEYWORDS` in `src/components/StartMenu.tsx` so the Command Center finds it.
2. **Registry** — add the definition to `APPS` and the id to `APP_ORDER` in `src/config/apps.ts` (icon from `lucide-react`, default and minimum window sizes that fit a 390 px viewport when clamped).
3. **Component** — create `src/apps/YourApp.tsx`. Read state with narrow Zustand selectors, for example:
   ```tsx
   const fs = useOS((state) => state.fs);
   const notify = useOS((state) => state.notify);
   ```
   Use store actions for anything durable. Do not call `localStorage` directly; persistence is centralized.
4. **Window frame** — add a `case 'yourapp':` to `renderApp` in `src/components/WindowFrame.tsx`.
5. **Dock** — apps appear in the dock automatically from `APP_ORDER`; check phone width CSS in `src/styles/overhaul.css` if you add more than eight icons.
6. **Styles** — add classes in `src/styles/` using tokens (`var(--surface-1)`, `var(--text)`, `var(--accent)` …). Include container-query/phone rules and test reduced motion, high contrast and reduced transparency.
7. **Tests** — add unit tests for pure logic under `tests/` and an E2E spec under `e2e/` using helpers from `e2e/helpers.ts` (`gotoDesktop`, `launchFromDock`, `readPersisted`, `stableBox`, …). Tests fail on any `console.error` or page error.
8. **Docs** — update README app table, HANDOFF and any relevant docs.

## Rules that keep the desktop coherent

- **No fake data.** Browser apps cannot read CPU, memory pressure or host processes. Show only real FoundyOS state or browser-reported values (and label them as browser-reported).
- **No silent data loss.** Destructive actions need confirmation, and deletions in Files go to Trash. Never overwrite persisted fields or change the storage key.
- **Use FoundyFS.** Files belong in the virtual filesystem via the store (`fsRead`, `fsWriteFile`, `fsCreateFile`, …). Use `getNodeByPath`, `getChildren`, `searchNodes` for reads.
- **Accessibility.** Every control needs an accessible name (`aria-label` or visible label), keyboard access, visible focus and pressed/checked state via ARIA. Dialogs use `role="dialog"`/`alertdialog`, `aria-modal` and respond to Escape. Respect `prefers-reduced-motion` through the shell’s reduce-motion attribute.
- **Empty, loading and error states.** Every list needs an empty state; every action that can fail needs a readable error (inline or toast).
- **Performance.** Select only the store slices you need. Clean up timers and event listeners in `useEffect` return functions. Avoid dependencies without measurable value.
- **Notifications.** Use `useOS.getState().notify({ title, body, appId })` sparingly; Do Not Disturb suppresses them automatically.
- **Launch data.** To open an app at a target (file, folder, settings section), use the existing launch data pattern (`openFileInEditor`, `openFolderInFiles`, `openSettings`) and read `launchData` in the app.

## Testing conventions

- Unit tests: `tests/*.test.ts` with Vitest and jsdom. Reset the store with `useOS.setState(...)` and `localStorage.clear()` in `beforeEach` (see `tests/store.test.ts` and `tests/store-v2.test.ts`).
- E2E tests: `e2e/*.spec.ts`, headless Chromium only, one worker, serial. Use stable test ids (`data-testid="app-thing"`), not CSS structure where possible. Persist assertions use `readPersisted(page)`.

## Not yet supported

There is no third-party app runtime, plugin sandbox, permission prompt or App Center. Adding untrusted code execution is intentionally out of scope; see `docs/roadmap.md`.
