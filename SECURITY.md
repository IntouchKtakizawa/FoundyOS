# Security Policy

## Reporting a vulnerability

Please do not open a public issue for security problems. Report them privately to the maintainers through GitHub’s security advisory feature on the repository (Security → Report a vulnerability) or contact DevFoundy directly. Include a short description, reproduction steps and the affected version. We aim to respond within a few days.

## Scope

FoundyOS is a static, client-side web application. It has no backend, no accounts and no server-side code. In scope:

- Cross-site scripting through files, names, uploads, backups, notifications or settings.
- Data loss or corruption through persistence, Trash, restore or backup import.
- Service-worker cache poisoning or update issues.
- Dependency vulnerabilities shipped in the production bundle.
- Privacy issues (unexpected network requests or data exposure).

Out of scope: limitations that are inherent to browsers (for example, a user with full access to their own browser profile can edit `localStorage`), and self-XSS.

## Security model and measures

- All user-provided text is rendered through React (no `dangerouslySetInnerHTML`).
- Stored data and backups are defensively validated: backup files are limited to 2,000,000 bytes and every slice is re-sanitized with the storage sanitizers; filesystem validation rejects cycles, dangling parents and invalid trash markers.
- Custom wallpapers must be `data:image/*` URLs up to 1.5 MB of characters; custom accent colours must match `#rrggbb`. CSS url() values are built only from validated data URLs.
- Terminal commands operate only on the virtual FoundyFS. There is no host command execution, no `eval` of shell input and no network access from the shell.
- No secrets, API keys or credentials exist in this repository or in the frontend bundle.
- `npm audit` is run before releases; the CI workflow runs lint, types, unit tests, build and end-to-end tests.

## Known gaps

- No Content-Security-Policy is set in `index.html` yet (the dev server and inline style attributes make a strict policy a separate task). This is listed on the roadmap.
- User-uploaded files are stored as text/data URLs; they are never executed, but very large images should not be stored (limits are enforced).
- Browser extension or compromised-dependency risks are outside the project’s control.
