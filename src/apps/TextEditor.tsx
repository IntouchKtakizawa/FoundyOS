import {
  ChevronDown,
  FilePlus,
  FileText,
  FolderOpen,
  Save,
  TriangleAlert,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { FormEvent, KeyboardEvent } from 'react';
import { HOME_PATH, getNodeByPath, getNodePath } from '../lib/vfs';
import { useOS } from '../store/useOS';
import type { FSNode } from '../types';

interface PendingAction {
  type: 'new' | 'open';
  fileId?: string;
}

interface ToastState {
  message: string;
  tone: 'success' | 'error';
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong.';
}

function defaultSaveFolder(): string {
  const fs = useOS.getState().fs;
  for (const path of [`${HOME_PATH}/Documents`, HOME_PATH]) {
    const node = getNodeByPath(fs, path);
    if (node?.type === 'folder') return node.id;
  }
  return fs.rootId;
}

export function TextEditor() {
  const fs = useOS((state) => state.fs);
  const launchData = useOS(
    (state) => state.windows.find((window) => window.appId === 'editor')?.launchData ?? null,
  );
  const launchRequestId = launchData?.kind === 'editor' ? launchData.requestId : null;
  const launchFileId = launchData?.kind === 'editor' ? launchData.fileId : undefined;

  const initialFile = launchFileId ? fs.nodes[launchFileId] : undefined;
  const initialContent = initialFile?.type === 'file' ? initialFile.content : '';

  const [fileId, setFileId] = useState<string | null>(initialFile?.type === 'file' ? initialFile.id : null);
  const [content, setContent] = useState(initialContent);
  const [savedContent, setSavedContent] = useState(initialContent);
  const [openMenu, setOpenMenu] = useState(false);
  const [saveAsOpen, setSaveAsOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [saveAsError, setSaveAsError] = useState<string | null>(null);
  const lastLaunchRequest = useRef<number | null>(launchRequestId);
  const toastTimer = useRef<number | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);

  const dirty = content !== savedContent;
  const currentNode = fileId ? fs.nodes[fileId] : undefined;
  const fileMissing = fileId !== null && !currentNode;
  const currentFile = currentNode?.type === 'file' ? currentNode : undefined;

  const files = useMemo(
    () =>
      Object.values(fs.nodes)
        .filter((node) => node.type === 'file')
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true })),
    [fs],
  );

  const folders = useMemo(
    () =>
      Object.values(fs.nodes)
        .filter((node) => node.type === 'folder')
        .map((node) => ({ id: node.id, path: getNodePath(fs, node.id) }))
        .sort((a, b) => a.path.localeCompare(b.path)),
    [fs],
  );

  const showToast = useCallback((message: string, tone: ToastState['tone'] = 'success') => {
    setToast({ message, tone });
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  useEffect(
    () => () => {
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    },
    [],
  );

  const loadFile = useCallback((id: string) => {
    const node = useOS.getState().fs.nodes[id];
    if (!node || node.type !== 'file') {
      showToast('That file no longer exists.', 'error');
      return false;
    }
    setFileId(node.id);
    setContent(node.content);
    setSavedContent(node.content);
    setOpenMenu(false);
    setSaveAsOpen(false);
    window.setTimeout(() => textareaRef.current?.focus(), 0);
    return true;
  }, [showToast]);

  const startNewDocument = useCallback(() => {
    setFileId(null);
    setContent('');
    setSavedContent('');
    setOpenMenu(false);
    setSaveAsOpen(false);
    window.setTimeout(() => textareaRef.current?.focus(), 0);
  }, []);

  const requestOpenFile = useCallback(
    (id: string) => {
      if (id === fileId) {
        setOpenMenu(false);
        return;
      }
      const node = useOS.getState().fs.nodes[id];
      if (!node || node.type !== 'file') {
        showToast('That file no longer exists.', 'error');
        return;
      }
      if (dirty) {
        setOpenMenu(false);
        setPendingAction({ type: 'open', fileId: id });
        return;
      }
      loadFile(id);
    },
    [dirty, fileId, loadFile, showToast],
  );

  // Load files opened from Files, the desktop, or Start menu results.
  useEffect(() => {
    if (launchRequestId === null || launchRequestId === lastLaunchRequest.current) return;
    lastLaunchRequest.current = launchRequestId;
    if (!launchFileId) return;
    const node = useOS.getState().fs.nodes[launchFileId];
    if (!node || node.type !== 'file') {
      showToast('That file no longer exists.', 'error');
      return;
    }
    if (dirty && launchFileId !== fileId) {
      setPendingAction({ type: 'open', fileId: launchFileId });
      return;
    }
    loadFile(launchFileId);
  }, [launchRequestId, launchFileId, dirty, fileId, loadFile, showToast]);

  const saveCurrent = useCallback(() => {
    if (fileMissing || !fileId) {
      setSaveAsError(null);
      setSaveAsOpen(true);
      return;
    }
    const node = useOS.getState().fs.nodes[fileId];
    if (!node || node.type !== 'file') {
      setSaveAsError(null);
      setSaveAsOpen(true);
      return;
    }
    if (content === savedContent) return;
    try {
      useOS.getState().fsWriteFile(fileId, content);
      setSavedContent(content);
      showToast(`Saved ${node.name}`);
      useOS.getState().notify({
        title: 'File saved',
        body: `"${node.name}" was saved in Text Editor.`,
        appId: 'editor',
      });
    } catch (error) {
      showToast(messageOf(error), 'error');
    }
  }, [content, fileId, fileMissing, savedContent, showToast]);

  const handleSaveAs = (name: string, folderId: string) => {
    try {
      const node = useOS.getState().fsCreateFile(folderId, name.trim(), content);
      setFileId(node.id);
      setSavedContent(content);
      setSaveAsOpen(false);
      setSaveAsError(null);
      showToast(`Saved as "${node.name}"`);
      useOS.getState().notify({
        title: 'File saved',
        body: `"${node.name}" was created in ${getNodePath(useOS.getState().fs, folderId)}.`,
        appId: 'editor',
      });
      window.setTimeout(() => textareaRef.current?.focus(), 0);
    } catch (error) {
      setSaveAsError(messageOf(error));
    }
  };

  const confirmDiscard = () => {
    if (!pendingAction) return;
    if (pendingAction.type === 'new') {
      startNewDocument();
    } else if (pendingAction.fileId) {
      loadFile(pendingAction.fileId);
    }
    setPendingAction(null);
  };

  const handleRootKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      saveCurrent();
    }
  };

  const handleTextareaKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Tab') {
      event.preventDefault();
      const target = event.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      target.setRangeText('  ', start, end, 'end');
      setContent(target.value);
    }
  };

  const syncScroll = () => {
    if (gutterRef.current && textareaRef.current) {
      gutterRef.current.scrollTop = textareaRef.current.scrollTop;
    }
  };

  const lineCount = content.split('\n').length;
  const words = content.trim() ? content.trim().split(/\s+/).length : 0;
  const title = currentFile?.name ?? (fileId ? 'Missing file' : 'Untitled document');
  const pathLabel = currentFile ? getNodePath(fs, currentFile.id) : 'Not saved yet';

  return (
    <div className="editor" data-testid="editor-app" onKeyDown={handleRootKeyDown}>
      <div className="editor__toolbar">
        <div className="editor__toolbar-group">
          <button
            type="button"
            className="soft-button"
            onClick={() => (dirty ? setPendingAction({ type: 'new' }) : startNewDocument())}
            title="New document"
            data-testid="editor-new"
          >
            <FilePlus size={16} aria-hidden="true" />
            <span>New</span>
          </button>
          <div className="editor__open-wrap">
            <button
              type="button"
              className="soft-button"
              onClick={() => setOpenMenu((open) => !open)}
              aria-haspopup="menu"
              aria-expanded={openMenu}
              title="Open a file"
              data-testid="editor-open"
            >
              <FolderOpen size={16} aria-hidden="true" />
              <span>Open</span>
              <ChevronDown size={14} aria-hidden="true" />
            </button>
            {openMenu && (
              <>
                <div className="editor__click-catcher" onClick={() => setOpenMenu(false)} />
                <div className="editor__open-menu" role="menu" aria-label="Files">
                  <div className="editor__open-menu-title">Open a file</div>
                  {files.length === 0 ? (
                    <div className="editor__open-menu-empty">No files yet. Save this document first.</div>
                  ) : (
                    files.map((file) => (
                      <button
                        key={file.id}
                        type="button"
                        role="menuitem"
                        className={`editor__open-item ${file.id === fileId ? 'is-current' : ''}`}
                        onClick={() => requestOpenFile(file.id)}
                        data-testid={`editor-open-${file.name}`}
                      >
                        <FileText size={16} aria-hidden="true" />
                        <span className="editor__open-item-text">
                          <strong>{file.name}</strong>
                          <small>{getNodePath(fs, file.id)}</small>
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </>
            )}
          </div>
          <button
            type="button"
            className={`soft-button ${dirty ? 'soft-button--accent' : ''}`}
            onClick={saveCurrent}
            title="Save (Ctrl/Cmd + S)"
            data-testid="editor-save"
          >
            <Save size={16} aria-hidden="true" />
            <span>Save</span>
          </button>
          <button
            type="button"
            className="soft-button"
            onClick={() => {
              setSaveAsError(null);
              setSaveAsOpen(true);
            }}
            title="Save as a new file"
            data-testid="editor-save-as"
          >
            <span>Save as</span>
          </button>
        </div>

        <div className="editor__doc" title={pathLabel}>
          <FileText size={15} aria-hidden="true" />
          <span className="editor__doc-name">{title}</span>
          {dirty && <span className="editor__dirty-dot" aria-label="Unsaved changes" />}
        </div>
      </div>

      {fileMissing && (
        <div className="editor__banner" role="status">
          <TriangleAlert size={16} aria-hidden="true" />
          <span>This file was removed from the filesystem. Use Save as to keep your draft.</span>
        </div>
      )}

      <div className="editor__surface">
        <div className="editor__gutter" ref={gutterRef} aria-hidden="true">
          {Array.from({ length: lineCount }, (_, index) => (
            <div key={index}>{index + 1}</div>
          ))}
        </div>
        <textarea
          ref={textareaRef}
          className="editor__textarea"
          value={content}
          onChange={(event) => setContent(event.target.value)}
          onKeyDown={handleTextareaKeyDown}
          onScroll={syncScroll}
          placeholder="Start writing…  Use Ctrl/Cmd + S to save."
          aria-label="Document text"
          spellCheck={false}
          wrap="off"
          data-testid="editor-textarea"
        />
      </div>

      <div className="editor__status">
        <span className="editor__status-path" title={pathLabel}>
          {pathLabel}
        </span>
        <span className="editor__status-stats">
          {dirty ? 'Unsaved changes' : fileId ? 'All changes saved' : 'Draft'} · {lineCount} line
          {lineCount === 1 ? '' : 's'} · {words} word{words === 1 ? '' : 's'} · {content.length} char
          {content.length === 1 ? '' : 's'}
        </span>
      </div>

      {toast && (
        <div className={`editor__toast editor__toast--${toast.tone}`} role="status">
          {toast.message}
        </div>
      )}

      {saveAsOpen && (
        <SaveAsDialog
          key={fileId ?? 'untitled'}
          initialName={currentFile ? currentFile.name : 'untitled.txt'}
          initialFolder={
            currentFile?.parentId && fs.nodes[currentFile.parentId]?.type === 'folder'
              ? currentFile.parentId
              : defaultSaveFolder()
          }
          folders={folders}
          error={saveAsError}
          onCancel={() => {
            setSaveAsOpen(false);
            setSaveAsError(null);
          }}
          onSubmit={handleSaveAs}
        />
      )}

      {pendingAction && (
        <div className="dialog-backdrop">
          <div className="dialog" role="alertdialog" aria-modal="true" aria-labelledby="editor-discard-title">
            <div className="dialog__icon dialog__icon--danger">
              <TriangleAlert size={22} />
            </div>
            <h3 id="editor-discard-title">Discard unsaved changes?</h3>
            <p>
              “{title}” has changes that have not been saved yet. If you continue, those changes will be
              lost.
            </p>
            <div className="dialog__actions">
              <button type="button" className="soft-button" onClick={() => setPendingAction(null)}>
                Keep editing
              </button>
              <button
                type="button"
                className="primary-button primary-button--danger"
                onClick={confirmDiscard}
                data-testid="editor-discard-confirm"
              >
                Discard changes
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

interface SaveAsDialogProps {
  initialName: string;
  initialFolder: string;
  folders: Array<{ id: string; path: string }>;
  error: string | null;
  onCancel: () => void;
  onSubmit: (name: string, folderId: string) => void;
}

function SaveAsDialog({
  initialName,
  initialFolder,
  folders,
  error,
  onCancel,
  onSubmit,
}: SaveAsDialogProps) {
  const [name, setName] = useState(initialName);
  const [folderId, setFolderId] = useState(initialFolder);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 30);
    return () => window.clearTimeout(timer);
  }, []);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit(name, folderId);
  };

  return (
    <div className="dialog-backdrop">
      <form className="dialog" role="dialog" aria-modal="true" aria-labelledby="save-as-title" onSubmit={submit}>
        <div className="dialog__icon">
          <Save size={21} />
        </div>
        <h3 id="save-as-title">Save as</h3>
        <p>Choose a name and a folder in your virtual filesystem.</p>
        <label className="dialog__field">
          <span>File name</span>
          <input
            ref={inputRef}
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={80}
            autoComplete="off"
            spellCheck={false}
            aria-invalid={Boolean(error)}
            data-testid="editor-saveas-name"
          />
        </label>
        <label className="dialog__field">
          <span>Folder</span>
          <select
            value={folderId}
            onChange={(event) => setFolderId(event.target.value)}
            data-testid="editor-saveas-folder"
          >
            {folders.map((folder) => (
              <option key={folder.id} value={folder.id}>
                {folder.path}
              </option>
            ))}
          </select>
        </label>
        {error && (
          <div className="dialog__error" role="alert">
            {error}
          </div>
        )}
        <div className="dialog__actions">
          <button type="button" className="soft-button" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="primary-button" data-testid="editor-saveas-submit">
            Save file
          </button>
        </div>
      </form>
    </div>
  );
}

export type { FSNode };
