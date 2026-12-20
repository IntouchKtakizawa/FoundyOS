import { CheckSquare, FileText, FolderOpen } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { HOME_PATH, getNodeByPath } from '../lib/vfs';
import { useOS } from '../store/useOS';
import type { AppId } from '../types';

interface DesktopIconsProps {
  onLaunch: (appId: AppId) => void;
}

interface Shortcut {
  id: string;
  label: string;
  hint: string;
  tone: 'amber' | 'blue' | 'rose' | 'teal';
  icon: typeof FolderOpen;
  open: () => void;
}

export function DesktopIcons({ onLaunch }: DesktopIconsProps) {
  const fs = useOS((state) => state.fs);
  const [selected, setSelected] = useState<string | null>(null);

  const shortcuts = useMemo<Shortcut[]>(() => {
    const list: Shortcut[] = [
      {
        id: 'files',
        label: 'Files',
        hint: 'Open your home folder',
        tone: 'amber',
        icon: FolderOpen,
        open: () => onLaunch('files'),
      },
    ];
    const projects = getNodeByPath(fs, `${HOME_PATH}/Projects`);
    if (projects?.type === 'folder') {
      list.push({
        id: 'projects',
        label: 'Projects',
        hint: 'Open Projects in Files',
        tone: 'teal',
        icon: FolderOpen,
        open: () => useOS.getState().openFolderInFiles(projects.id),
      });
    }
    const welcome = fs.nodes['file-welcome'];
    if (welcome?.type === 'file') {
      list.push({
        id: 'welcome',
        label: 'Welcome.md',
        hint: 'Read and edit the welcome guide',
        tone: 'blue',
        icon: FileText,
        open: () => useOS.getState().openFileInEditor(welcome.id),
      });
    }
    const todo = fs.nodes['file-todo'];
    if (todo?.type === 'file') {
      list.push({
        id: 'todo',
        label: 'To do.txt',
        hint: 'Open your to-do list',
        tone: 'rose',
        icon: CheckSquare,
        open: () => useOS.getState().openFileInEditor(todo.id),
      });
    }
    return list;
  }, [fs, onLaunch]);

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, shortcut: Shortcut) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      shortcut.open();
    }
  };

  return (
    <div className="desktop-icons" role="list" aria-label="Desktop shortcuts" data-testid="desktop-icons">
      {shortcuts.map((shortcut) => {
        const Icon = shortcut.icon;
        const isSelected = selected === shortcut.id;
        return (
          <button
            key={shortcut.id}
            type="button"
            role="listitem"
            className={`desktop-icon ${isSelected ? 'is-selected' : ''}`}
            onClick={(event) => {
              event.stopPropagation();
              setSelected(shortcut.id);
            }}
            onDoubleClick={(event) => {
              event.stopPropagation();
              shortcut.open();
            }}
            onKeyDown={(event) => handleKeyDown(event, shortcut)}
            onBlur={() => setSelected((current) => (current === shortcut.id ? null : current))}
            aria-label={shortcut.label}
            title={`${shortcut.hint} — double-click to open`}
            data-testid={`desktop-icon-${shortcut.id}`}
          >
            <span className={`desktop-icon__tile desktop-icon__tile--${shortcut.tone}`} aria-hidden="true">
              <Icon size={27} strokeWidth={1.7} />
            </span>
            <span className="desktop-icon__label">{shortcut.label}</span>
          </button>
        );
      })}
    </div>
  );
}
