# Contributing to FoundyOS

Thanks for improving FoundyOS. Keep changes small, typed and tested.

## Setup

```bash
git clone https://github.com/IntouchKtakizawa/FoundyOS.git
cd FoundyOS
npm install
npm run dev
```

Node.js 20.19+ or 22.12+ is required.

## Before you open a pull request

Run the same checks as CI:

```bash
npm run lint
npm run typecheck
npm test
npm run build
npm run test:e2e
```

Playwright uses headless Chromium; install it once with `npx playwright install chromium`. The E2E config starts or reuses a dev server on `127.0.0.1:5173`.

## Guidelines

- **Preserve user data.** The persisted envelope is `foundyos.state.v1` with `version: 1`. Add new fields as optional slices and sanitize them on read; never change or delete existing fields or keys.
- **No fake behaviour.** If something cannot be measured or performed in a browser, label it clearly or do not build it. Never add placeholder buttons or fabricated metrics.
- **No new runtime dependencies** unless they provide clear value; prefer existing libraries.
- **TypeScript strict** — no `any` unless justified, no unused code. ESLint must pass with 0 warnings.
- **Accessibility** — every interactive control needs an accessible name, visible focus and keyboard support. Dialogs must be reachable and Escape-closable.
- **Tests** — add unit tests for pure logic and E2E tests for user journeys. Every E2E test fails on `console.error` or uncaught errors, so fix the cause instead of silencing it.
- **Styling** — use design tokens from `src/styles/base.css` and add new rules to a relevant stylesheet; keep glass surfaces consistent and respect reduced motion, high contrast and reduced transparency.
- **Privacy** — no network calls, analytics, accounts or secrets.

## Where things live

See [docs/architecture.md](docs/architecture.md) and [docs/app-development.md](docs/app-development.md). For the API surface see [docs/filesystem.md](docs/filesystem.md).

## Commit messages

Short imperative subject, explain the “why” in the body when useful. One logical change per commit. Do not commit generated output (`dist/`, `artifacts/test-results/`, reports, logs).
