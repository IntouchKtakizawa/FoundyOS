import { Bold, FileDown, FolderPlus, Italic, Plus, Search, StickyNote, Trash2, Underline } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useAppState, timestampLabel } from '../hooks/useAppState';
import { findChild, uniqueName } from '../lib/vfs';
import { useOS } from '../store/useOS';

interface Note {
  id: string;
  title: string;
  body: string;
  folder: string;
  updatedAt: number;
}

interface NotesData {
  notes: Note[];
  folders: string[];
  activeId: string | null;
}

const DEFAULT_DATA: NotesData = {
  folders: ['Personal', 'Work', 'Ideas'],
  activeId: 'note-welcome',
  notes: [
    {
      id: 'note-welcome',
      title: 'Welcome to Foundy Notes',
      body: '<h2>Your thoughts, kept locally</h2><p>Select this text and try <b>bold</b>, <i>italic</i> or <u>underline</u> from the toolbar.</p><p>Notes save automatically to this browser. Use <b>Export</b> to copy a note into your FoundyOS files.</p>',
      folder: 'Personal',
      updatedAt: Date.now(),
    },
  ],
};

const stripHtml = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const makeId = () => `note-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

export function Notes() {
  const [data, setData] = useAppState<NotesData>('notes', DEFAULT_DATA);
  const [query, setQuery] = useState('');
  const [folderFilter, setFolderFilter] = useState('All');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftFolder, setDraftFolder] = useState('Personal');
  const editorRef = useRef<HTMLDivElement>(null);
  const draftBody = useRef('');
  const saveTimer = useRef<number | null>(null);
  const activeIdRef = useRef<string | null>(data.activeId);

  const active = useMemo(() => data.notes.find((note) => note.id === data.activeId) ?? null, [data.notes, data.activeId]);
  activeIdRef.current = active?.id ?? null;

  // Load a note into the editor only when the selection changes (not on each autosave).
  useEffect(() => {
    if (!active) {
      setDraftTitle('');
      return;
    }
    setDraftTitle(active.title);
    setDraftFolder(active.folder);
    draftBody.current = active.body;
    if (editorRef.current) editorRef.current.innerHTML = active.body;
    setConfirmDelete(false);
    setSavedAt(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id]);

  useEffect(() => () => { if (saveTimer.current) window.clearTimeout(saveTimer.current); }, []);

  const commit = (patch?: Partial<Note>) => {
    const id = activeIdRef.current;
    if (!id) return;
    const title = patch?.title ?? draftTitle;
    const body = patch?.body ?? draftBody.current;
    const folder = patch?.folder ?? draftFolder;
    setData((previous) => ({
      ...previous,
      notes: previous.notes.map((note) =>
        note.id === id ? { ...note, ...patch, title, body, folder, updatedAt: Date.now() } : note,
      ),
    }));
    setSavedAt(Date.now());
  };

  const scheduleCommit = (patch?: Partial<Note>) => {
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => commit(patch), 350);
  };

  const selectNote = (id: string) => {
    if (saveTimer.current) {
      window.clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    setData((previous) => ({ ...previous, activeId: id }));
  };

  const createNote = () => {
    const folder = folderFilter === 'All' ? data.folders[0] ?? 'Personal' : folderFilter;
    const note: Note = { id: makeId(), title: 'Untitled note', body: '', folder, updatedAt: Date.now() };
    setData((previous) => ({ ...previous, notes: [note, ...previous.notes], activeId: note.id }));
  };

  const deleteNote = () => {
    if (!active) return;
    setData((previous) => {
      const notes = previous.notes.filter((note) => note.id !== active.id);
      return { ...previous, notes, activeId: notes[0]?.id ?? null };
    });
    setConfirmDelete(false);
  };

  const addFolder = () => {
    const name = window.prompt('New folder name');
    if (!name?.trim()) return;
    const clean = name.trim().slice(0, 30);
    setData((previous) => ({
      ...previous,
      folders: previous.folders.some((folder) => folder.toLowerCase() === clean.toLowerCase())
        ? previous.folders
        : [...previous.folders, clean],
    }));
  };

  const exportNote = () => {
    if (!active) return;
    const os = useOS.getState();
    const documents = os.fs.nodes['documents'];
    let safeTitle = (draftTitle.trim() || 'Untitled note').replace(/[\\/:*?"<>|]/g, '-').slice(0, 50);
    safeTitle = `${safeTitle}.html`;
    const content = `<!doctype html><html><head><meta charset="utf-8"><title>${draftTitle}</title></head><body><h1>${draftTitle}</h1>${draftBody.current}</body></html>`;
    try {
      const folder = os.fs.nodes['documents'];
      if (!folder) throw new Error('Documents folder missing');
      const name = findChild(os.fs, folder.id, safeTitle) ? uniqueName(os.fs, folder.id, safeTitle, 'file') : safeTitle;
      os.fsCreateFile(folder.id, name, content, { mime: 'text/html' });
      os.notify({ title: 'Note exported', body: `"${name}" was saved to Documents.`, appId: 'notes' });
    } catch (error) {
      os.notify({ title: 'Export failed', body: error instanceof Error ? error.message : 'Unable to export note.', appId: 'notes' });
    }
  };

  const filtered = data.notes
    .filter((note) => folderFilter === 'All' || note.folder === folderFilter)
    .filter((note) => {
      const needle = query.trim().toLowerCase();
      return !needle || `${note.title} ${stripHtml(note.body)}`.toLowerCase().includes(needle);
    })
    .sort((a, b) => b.updatedAt - a.updatedAt);

  return (
    <div className="notes-app app-surface" data-testid="notes-app">
      <aside className="notes__sidebar">
        <div className="notes__sidebar-head">
          <span className="notes__brand"><StickyNote size={16} /> Notes</span>
          <button type="button" className="icon-button" onClick={createNote} aria-label="New note" title="New note" data-testid="notes-new">
            <Plus size={17} />
          </button>
        </div>
        <label className="app-search">
          <Search size={14} aria-hidden="true" />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search notes" aria-label="Search notes" data-testid="notes-search" />
        </label>
        <div className="notes__folders" role="group" aria-label="Note folders">
          {['All', ...data.folders].map((folder) => (
            <button
              key={folder}
              type="button"
              className={`chip ${folderFilter === folder ? 'is-active' : ''}`}
              onClick={() => setFolderFilter(folder)}
              data-testid={`notes-folder-${folder.toLowerCase()}`}
            >
              {folder}
            </button>
          ))}
          <button type="button" className="chip chip--ghost" onClick={addFolder} title="Add folder" aria-label="Add folder">
            <FolderPlus size={13} />
          </button>
        </div>
        <div className="notes__list" role="list">
          {filtered.length === 0 && <p className="app-empty">No notes here yet. Create one with the + button.</p>}
          {filtered.map((note) => (
            <button
              key={note.id}
              type="button"
              role="listitem"
              className={`notes__item ${note.id === data.activeId ? 'is-active' : ''}`}
              onClick={() => selectNote(note.id)}
              data-testid={`notes-item-${note.id}`}
            >
              <strong>{note.title || 'Untitled note'}</strong>
              <span>{stripHtml(note.body).slice(0, 64) || 'Empty note'}</span>
              <small>{note.folder} · {timestampLabel(note.updatedAt)}</small>
            </button>
          ))}
        </div>
      </aside>

      <section className="notes__main">
        {active ? (
          <>
            <div className="notes__toolbar" role="toolbar" aria-label="Formatting">
              <button type="button" className="icon-button" title="Bold" aria-label="Bold" onMouseDown={(e) => { e.preventDefault(); document.execCommand('bold'); editorRef.current?.focus(); }}><Bold size={15} /></button>
              <button type="button" className="icon-button" title="Italic" aria-label="Italic" onMouseDown={(e) => { e.preventDefault(); document.execCommand('italic'); editorRef.current?.focus(); }}><Italic size={15} /></button>
              <button type="button" className="icon-button" title="Underline" aria-label="Underline" onMouseDown={(e) => { e.preventDefault(); document.execCommand('underline'); editorRef.current?.focus(); }}><Underline size={15} /></button>
              <span className="toolbar-divider" />
              <label className="notes__folder-select">
                <span className="sr-only">Folder</span>
                <select value={draftFolder} onChange={(event) => { setDraftFolder(event.target.value); scheduleCommit({ folder: event.target.value }); }} aria-label="Note folder" data-testid="notes-note-folder">
                  {data.folders.map((folder) => <option key={folder} value={folder}>{folder}</option>)}
                </select>
              </label>
              <span className="notes__status" data-testid="notes-status">{savedAt ? `Saved ${new Date(savedAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', second: '2-digit' })}` : 'Autosave on'}</span>
              <button type="button" className="soft-button" onClick={exportNote} title="Save a copy to Documents" data-testid="notes-export"><FileDown size={14} /> Export</button>
              <button
                type="button"
                className={`soft-button soft-button--danger ${confirmDelete ? 'is-confirming' : ''}`}
                onClick={() => { if (confirmDelete) deleteNote(); else setConfirmDelete(true); }}
                data-testid="notes-delete"
              >
                <Trash2 size={14} /> {confirmDelete ? 'Confirm delete' : 'Delete'}
              </button>
            </div>
            <input
              className="notes__title"
              value={draftTitle}
              onChange={(event) => { setDraftTitle(event.target.value); scheduleCommit({ title: event.target.value }); }}
              onBlur={() => commit()}
              placeholder="Note title"
              aria-label="Note title"
              data-testid="notes-title"
            />
            <div
              ref={editorRef}
              className="notes__editor"
              contentEditable
              role="textbox"
              aria-multiline="true"
              aria-label="Note content"
              data-testid="notes-editor"
              suppressContentEditableWarning
              onInput={(event) => { draftBody.current = event.currentTarget.innerHTML; scheduleCommit(); }}
              onBlur={() => { if (saveTimer.current) { window.clearTimeout(saveTimer.current); saveTimer.current = null; } commit(); }}
            />
          </>
        ) : (
          <div className="app-empty app-empty--center">
            <StickyNote size={36} />
            <h3>No note selected</h3>
            <p>Create a note to start writing. Everything is stored locally on this device.</p>
            <button type="button" className="primary-button" onClick={createNote}><Plus size={15} /> New note</button>
          </div>
        )}
      </section>
    </div>
  );
}
