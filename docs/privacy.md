# Privacy

FoundyOS is local-first. It has no accounts, no server, no analytics, no telemetry and no third-party network requests at runtime.

## What is stored, and where

Everything is stored in this browser profile under the localStorage key `foundyos.state.v1`:

- **Settings**: theme, wallpaper (including an uploaded custom wallpaper as a data URL), preset or custom accent colour, accessibility toggles, interface scale, dock size, session restore, Do Not Disturb.
- **FoundyFS**: your virtual files and folders (including the Trash), file names, text content and uploaded images as data URLs, timestamps and favorites.
- **Notifications**: in-app notification history (up to 40 entries).
- **Tasks**: titles, priority, category, due date and completion state (up to 500 entries).
- **Snake scores**: top ten scores and dates.
- **Session** (only when session restore is enabled): open window ids, positions, sizes and snapped/minimised/maximised flags.

Browser-provided storage quota may also be cached by the browser. Uninstalling the PWA or clearing site data removes everything permanently.

## What leaves the browser

Nothing. There is no backend, no external script, no font download and no external image. Backups are created as local Blob downloads and read locally with the File API. The only network requests are the static files that serve the app itself.

When hosted as a PWA, the service worker caches the app shell and static assets in the browser’s Cache Storage so the app can open offline. It does not cache or transmit your user data.

## Permissions

FoundyOS does not request geolocation, camera, microphone, notifications (OS-level), clipboard read, or any other browser permission. File uploads use the standard file picker. Session restore, Do Not Disturb and custom wallpapers are opt-in and fully reversible in Settings.

## Removing your data

- **Clear all FoundyOS data**: Settings → About & system → Clear all data (requires confirmation; deletes the localStorage key and reloads).
- **Individual items**: delete files to Trash, then Delete forever or Empty Trash; reset settings to defaults; clear notification history; clear Snake scores.
- **Everything at once**: clear site data for the FoundyOS origin in your browser settings, or uninstall the installed PWA.

## System Monitor honesty

System Monitor shows only FoundyOS-internal statistics (open windows, filesystem counts, session uptime, in-app errors) and values reported by the browser (`navigator` / Performance API, storage estimate, viewport). It never measures hardware sensors, network traffic or real CPU/RAM usage, and it says so in the UI.
