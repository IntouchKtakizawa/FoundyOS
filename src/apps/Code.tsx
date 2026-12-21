import { codeToHtml } from '../lib/highlight';
import { Check, Code2, Download, FileCode2, FilePlus2, FolderGit2, Save, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { downloadBlob, useLaunchFileId } from '../hooks/useAppState';
import { fileCategory } from '../lib/fileKinds';
import { getNodePath } from '../lib/vfs';
import { useOS } from '../store/useOS';
import type { FSNode } from '../types';

function languageFor(node: FSNode): string {
  const ext = node.name.split('.').pop()?.toLowerCase() ?? '';
  const map: Record<string, string> = { js: 'JavaScript', jsx: 'React JSX', ts: 'TypeScript', tsx: 'React TSX', json: 'JSON', html: 'HTML', htm: 'HTML', css: 'CSS', md: 'Markdown', py: 'Python', sh: 'Shell', svg: 'SVG', xml: 'XML', yml: 'YAML', yaml: 'YAML' };
  return map[ext] ?? 'Plain text';
}

function isCodeCandidate(node: FSNode): boolean {
  if (node.type !== 'file' || node.storage === 'idb') return false;
  const category = fileCategory(node);
  const ext = node.name.split('.').pop()?.toLowerCase() ?? '';
  return category === 'code' || category === 'text' || ext === 'md' || ext === 'csv';
}

export function Code() {
  const fs = useOS((state) => state.fs);
  const launchFileId = useLaunchFileId('code');
  const files = useMemo(
    () => Object.values(fs.nodes).filter(isCodeCandidate).sort((a, b) => {
      const projectA = getNodePath(fs, a.id).includes('/Projects/') ? 0 : 1;
      const projectB = getNodePath(fs, b.id).includes('/Projects/') ? 0 : 1;
      if (projectA !== projectB) return projectA - projectB;
      return getNodePath(fs, a.id).localeCompare(getNodePath(fs, b.id));
    }),
    [fs],
  );
  const [tabs, setTabs] = useState<string[]>(() => (launchFileId ? [launchFileId] : []));
  const [activeId, setActiveId] = useState<string | null>(launchFileId ?? null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState<Record<string, boolean>>({});
  const [projectOnly, setProjectOnly] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [message, setMessage] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const preRef = useRef<HTMLPreElement>(null);
  const gutterRef = useRef<HTMLPreElement>(null);

  const active = activeId ? fs.nodes[activeId] : undefined;
  const value = active ? drafts[active.id] ?? active.content : '';
  const isDirty = active ? Boolean(dirty[active.id]) : false;

  const openFile = (id: string) => {
    setTabs((previous) => (previous.includes(id) ? previous : [...previous, id].slice(-8)));
    setActiveId(id);
    setCreating(false);
    setMessage('');
  };

  useEffect(() => {
    if (launchFileId && fs.nodes[launchFileId]) {
      setTabs((previous) => (previous.includes(launchFileId) ? previous : [...previous, launchFileId].slice(-8)));
      setActiveId(launchFileId);
    }
  }, [launchFileId, fs.nodes]);

  // Drop tabs whose files were removed elsewhere.
  useEffect(() => {
    setTabs((previous) => {
      const next = previous.filter((id) => fs.nodes[id]);
      return next.length === previous.length ? previous : next;
    });
    if (activeId && !fs.nodes[activeId]) setActiveId(null);
  }, [fs.nodes, activeId]);

  const closeTab = (id: string) => {
    setTabs((previous) => {
      const index = previous.indexOf(id);
      const next = previous.filter((tab) => tab !== id);
      if (id === activeId) setActiveId(next[Math.min(index, next.length - 1)] ?? null);
      return next;
    });
    setDrafts((previous) => { const next = { ...previous }; delete next[id]; return next; });
    setDirty((previous) => { const next = { ...previous }; delete next[id]; return next; });
  };

  const updateValue = (next: string) => {
    if (!active) return;
    setDrafts((previous) => ({ ...previous, [active.id]: next }));
    setDirty((previous) => ({ ...previous, [active.id]: next !== active.content }));
  };

  const save = () => {
    if (!active) return;
    useOS.getState().fsWriteFile(active.id, value);
    setDirty((previous) => ({ ...previous, [active.id]: false }));
    setDrafts((previous) => { const next = { ...previous }; delete next[active.id]; return next; });
    setMessage(`Saved ${active.name}`);
    window.setTimeout(() => setMessage(''), 2200);
  };

  const createFile = () => {
    const clean = newName.trim();
    if (!clean) return;
    try {
      const node = useOS.getState().fsCreateFile('projects', clean, '');
      setNewName('');
      setCreating(false);
      setProjectOnly(true);
      setTabs((previous) => (previous.includes(node.id) ? previous : [...previous, node.id].slice(-8)));
      setActiveId(node.id);
      setMessage(`Created ${clean} in Projects`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not create file.');
    }
  };

  const download = () => {
    if (!active) return;
    downloadBlob(new Blob([value], { type: active.mime ?? 'text/plain' }), active.name);
  };

  const handleEditorKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      save();
      return;
    }
    if (event.key === 'Tab' && !event.shiftKey) {
      event.preventDefault();
      const target = event.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      updateValue(`${value.slice(0, start)}  ${value.slice(end)}`);
      requestAnimationFrame(() => { target.selectionStart = target.selectionEnd = start + 2; });
    }
  };

  const syncScroll = () => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    if (preRef.current) {
      preRef.current.scrollTop = textarea.scrollTop;
      preRef.current.scrollLeft = textarea.scrollLeft;
    }
    if (gutterRef.current) gutterRef.current.scrollTop = textarea.scrollTop;
  };

  const visibleFiles = files.filter((node) => !projectOnly || getNodePath(fs, node.id).includes('/Projects/'));
  const lineCount = value.split('\n').length;

  return (
    <div className="code-app app-surface" data-testid="code-app">
      <aside className="code__sidebar">
        <div className="code__sidebar-head">
          <span><Code2 size={16} /> Explorer</span>
          <button type="button" className="icon-button" title="New file in Projects" aria-label="New file in Projects" onClick={() => setCreating((value) => !value)} data-testid="code-new"><FilePlus2 size={16} /></button>
        </div>
        {creating && (
          <form className="code__new-form" onSubmit={(event) => { event.preventDefault(); createFile(); }}>
            <input autoFocus value={newName} onChange={(event) => setNewName(event.target.value)} placeholder="app.js" aria-label="New file name" data-testid="code-new-name" />
            <button type="submit" className="soft-button">Create</button>
          </form>
        )}
        <button type="button" className={`code__project ${projectOnly ? 'is-active' : ''}`} aria-pressed={projectOnly} onClick={() => setProjectOnly((value) => !value)} data-testid="code-project-filter">
          <FolderGit2 size={15} /> Projects only
        </button>
        <div className="code__tree" role="list" aria-label="Project files">
          {visibleFiles.length === 0 && <p className="app-empty">No code files here yet. Create one with the + button.</p>}
          {visibleFiles.map((node) => (
            <button key={node.id} type="button" role="listitem" className={`code__file ${node.id === activeId ? 'is-active' : ''}`} onClick={() => openFile(node.id)} title={getNodePath(fs, node.id)} data-testid={`code-file-${node.id}`}>
              <FileCode2 size={14} />
              <span><strong>{node.name}</strong><small>{getNodePath(fs, node.id).replace('/home/foundy', '~')}</small></span>
            </button>
          ))}
        </div>
      </aside>

      <section className="code__main">
        <div className="code__tabs" role="tablist" aria-label="Open files" data-testid="code-tabs">
          {tabs.map((id) => {
            const node = fs.nodes[id];
            if (!node) return null;
            return (
              <div key={id} className={`code__tab ${id === activeId ? 'is-active' : ''}`} role="tab" aria-selected={id === activeId}>
                <button type="button" className="code__tab-label" onClick={() => setActiveId(id)} data-testid={`code-tab-${id}`}>
                  {dirty[id] && <i className="code__dirty" aria-label="Unsaved changes" />}
                  {node.name}
                </button>
                <button type="button" className="code__tab-close" onClick={() => closeTab(id)} aria-label={`Close ${node.name}`}><X size={12} /></button>
              </div>
            );
          })}
          {tabs.length === 0 && <span className="code__tabs-empty">No open files</span>}
        </div>

        <div className="code__toolbar">
          <span className="code__language" data-testid="code-language">{active ? languageFor(active) : 'No file open'}</span>
          {active && <small className="code__path">{getNodePath(fs, active.id)}</small>}
          <span className="code__toolbar-spacer" />
          {message && <span className="code__message" role="status">{message}</span>}
          <button type="button" className="soft-button" onClick={() => save()} disabled={!active || !isDirty} data-testid="code-save"><Save size={14} /> Save</button>
          <button type="button" className="soft-button" onClick={download} disabled={!active} data-testid="code-download"><Download size={14} /> Download</button>
        </div>

        {active ? (
          <div className="code__workspace">
            <pre ref={gutterRef} className="code__gutter" aria-hidden="true">
              {Array.from({ length: lineCount }, (_, index) => index + 1).join('\n')}
            </pre>
            <div className="code__editor-wrap">
              <pre ref={preRef} className="code__highlight" aria-hidden="true" data-testid="code-highlight">
                <code dangerouslySetInnerHTML={{ __html: `${codeToHtml(value, active.name)}\n` }} />
              </pre>
              <textarea
                ref={textareaRef}
                className="code__editor"
                value={value}
                onChange={(event) => updateValue(event.target.value)}
                onKeyDown={handleEditorKeyDown}
                onScroll={syncScroll}
                spellCheck={false}
                autoCapitalize="off"
                autoComplete="off"
                aria-label={`Editing ${active.name}`}
                data-testid="code-editor"
              />
            </div>
          </div>
        ) : (
          <div className="app-empty app-empty--center">
            <Code2 size={38} />
            <h3>Pick a file to start coding</h3>
            <p>Choose a text or code file on the left, or create a new one in Projects. Syntax highlighting, tabs and saves work entirely offline.</p>
          </div>
        )}

        <footer className="code__status">
          <span>{active ? `Ln ${value.slice(0, textareaRef.current?.selectionStart ?? 0).split('\n').length}, Col 1` : 'Ready'}</span>
          <span>{lineCount} lines · {value.length} characters</span>
          <span>{isDirty ? <><i className="code__dirty" /> Unsaved</> : <><Check size={12} /> Saved</>}</span>
        </footer>
      </section>
    </div>
  );
}
