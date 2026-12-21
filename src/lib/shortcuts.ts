export interface ShortcutDef {
  keys: string;
  action: string;
  group: 'Desktop' | 'Windows' | 'Apps';
}

/** Single source of truth for the Help guide and Settings → Keyboard shortcuts. */
export const SHORTCUTS: ShortcutDef[] = [
  { keys: 'Ctrl/Cmd + K', action: 'Open or close the Start menu search', group: 'Desktop' },
  { keys: 'Escape', action: 'Close menus, dialogs and overlays', group: 'Desktop' },
  { keys: 'Alt + Tab', action: 'Cycle through windows in the current workspace', group: 'Windows' },
  { keys: 'Ctrl/Cmd + Alt + 1…4', action: 'Switch workspace (1–4)', group: 'Desktop' },
  { keys: 'Ctrl/Cmd + Alt + ↑', action: 'Snap the active window to the top half / maximize', group: 'Windows' },
  { keys: 'Ctrl/Cmd + Alt + ↓', action: 'Snap the active window to the bottom half', group: 'Windows' },
  { keys: 'Ctrl/Cmd + Alt + ← / →', action: 'Snap the active window to the left / right half', group: 'Windows' },
  { keys: 'Ctrl/Cmd + Alt + F (or F11)', action: 'Toggle fullscreen desktop mode', group: 'Windows' },
  { keys: 'Ctrl/Cmd + Shift + L', action: 'Lock the desktop', group: 'Desktop' },
  { keys: 'Tab / Shift + Tab', action: 'Move focus between controls (menus support arrow keys)', group: 'Desktop' },
  { keys: 'Ctrl/Cmd + L', action: 'Clear the Terminal screen (when Terminal is focused)', group: 'Apps' },
  { keys: 'Tab in Terminal', action: 'Complete commands and file paths', group: 'Apps' },
  { keys: '↑ / ↓ in Terminal', action: 'Browse command history', group: 'Apps' },
  { keys: 'Space in Snake', action: 'Pause or resume the game', group: 'Apps' },
];
