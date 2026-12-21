import type { FileSystemState, FSNode, Settings } from '../types';

export const DEFAULT_SETTINGS: Settings = {
  theme: 'dark',
  wallpaper: 'aurora',
  accent: 'violet',
  reduceMotion: false,
  highContrast: false,
  largeText: false,
  reduceTransparency: false,
};

export const DEFAULT_INTERFACE_SCALE = 100;
export const DEFAULT_DOCK_SIZE = 'medium' as const;
export const INTERFACE_SCALE_MIN = 85;
export const INTERFACE_SCALE_MAX = 125;

const BASE_TIME = Date.UTC(2026, 0, 12, 9, 30, 0);

interface SeedFile {
  id: string;
  name: string;
  parentId: string;
  content: string;
}

const SEED_FOLDERS: Array<{ id: string; name: string; parentId: string }> = [
  { id: 'root', name: '/', parentId: '' },
  { id: 'home', name: 'home', parentId: 'root' },
  { id: 'user', name: 'foundy', parentId: 'home' },
  { id: 'desktop', name: 'Desktop', parentId: 'user' },
  { id: 'documents', name: 'Documents', parentId: 'user' },
  { id: 'downloads', name: 'Downloads', parentId: 'user' },
  { id: 'pictures', name: 'Pictures', parentId: 'user' },
  { id: 'projects', name: 'Projects', parentId: 'user' },
  { id: 'music', name: 'Music', parentId: 'user' },
];

const SEED_FILES: SeedFile[] = [
  {
    id: 'file-welcome',
    name: 'Welcome.md',
    parentId: 'desktop',
    content: `# Welcome to FoundyOS

You are exploring a complete desktop environment that runs entirely in your browser.

## Things to try
- Open Files and organize the folders on the left.
- Double-click this file from the desktop to edit it.
- Launch Terminal and run "help" to see every command.
- Open Settings to change the wallpaper, accent colour and accessibility options.
- Play Snake and save a new high score.

Everything you create is stored safely in this browser's local storage.
Nothing leaves your device.`,
  },
  {
    id: 'file-getting-started',
    name: 'Getting Started.txt',
    parentId: 'documents',
    content: `FOUNDYOS QUICK START
====================

1. Desktop
   Double-click desktop shortcuts to open them. Right-click the wallpaper
   for a quick menu.

2. Windows
   Drag the title bar to move a window. Drag any edge or corner to resize.
   Use the red, amber and green controls to close, minimise or maximise.

3. Start menu
   Click the FoundyOS mark in the top bar, or press Ctrl/Cmd + K, to search
   applications and files.

4. Terminal
   Type "help" to list commands. Try:
     ls
     mkdir MyFolder
     cd MyFolder
     echo Hello FoundyOS > note.txt
     cat note.txt

5. Make it yours
   Open Settings to choose a theme, animated wallpaper and accent colour.
`,
  },
  {
    id: 'file-ideas',
    name: 'Ideas.txt',
    parentId: 'documents',
    content: `Weekend project ideas
---------------------
- Build a tiny weather journal
- Sketch a pixel-art garden
- Write a short story about a city in the clouds
- Learn three new keyboard shortcuts
`,
  },
  {
    id: 'file-hello',
    name: 'hello.txt',
    parentId: 'projects',
    content: 'Hello from FoundyOS!\n',
  },
  {
    id: 'file-palette',
    name: 'Palette.txt',
    parentId: 'pictures',
    content: `FoundyOS wallpaper palette notes

Aurora   midnight blue, cyan, violet, rose
Sunset   plum, coral, amber, pink
Ocean    deep teal, sky blue, aqua
Forest   pine, emerald, lime, warm gold
`,
  },
  {
    id: 'file-todo',
    name: 'To do.txt',
    parentId: 'desktop',
    content: `Today
[x] Take FoundyOS for a spin
[ ] Try the Terminal
[ ] Beat the Snake high score
[ ] Pick a new wallpaper
`,
  },
];

/** Build a fresh default virtual filesystem with deterministic ids for tests. */
export function createDefaultFileSystem(): FileSystemState {
  const nodes: Record<string, FSNode> = {};
  SEED_FOLDERS.forEach((folder, index) => {
    const time = BASE_TIME + index * 1000;
    nodes[folder.id] = {
      id: folder.id,
      name: folder.name,
      type: 'folder',
      parentId: folder.parentId || null,
      content: '',
      createdAt: time,
      updatedAt: time,
    };
  });
  SEED_FILES.forEach((file, index) => {
    const time = BASE_TIME + (SEED_FOLDERS.length + index) * 1000;
    nodes[file.id] = {
      id: file.id,
      name: file.name,
      type: 'file',
      parentId: file.parentId,
      content: file.content,
      createdAt: time,
      updatedAt: time,
    };
  });
  return { nodes, rootId: 'root' };
}
