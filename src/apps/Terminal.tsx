import { CornerDownLeft, Plus, Terminal as TerminalIcon, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent, MouseEvent } from 'react';
import { uid } from '../lib/ids';
import {
  completeInput,
  executeCommand,
  existingFolderPath,
} from '../lib/terminal';
import type { TerminalOutputKind } from '../lib/terminal';
import { SHELL_VERSION } from '../lib/version';
import { useOS } from '../store/useOS';

interface TerminalLine {
  id: string;
  kind: TerminalOutputKind | 'command';
  text: string;
  prompt?: string;
}

interface TerminalTab {
  id: string;
  cwd: string;
  lines: TerminalLine[];
  history: string[];
  historyIndex: number | null;
  input: string;
}

const MAX_TABS = 6;

function promptPath(cwd: string): string {
  if (cwd === '/home/foundy') return '~';
  if (cwd.startsWith('/home/foundy/')) return `~${cwd.slice('/home/foundy'.length)}`;
  return cwd;
}

function shortPrompt(cwd: string): string {
  return `foundy@foundyos ${promptPath(cwd)} $`;
}

function welcomeLines(): TerminalLine[] {
  return [
    { id: uid('line'), kind: 'system', text: `FoundyOS Terminal · foundysh ${SHELL_VERSION}` },
    {
      id: uid('line'),
      kind: 'system',
      text: 'Type "help" for commands, or try "ls", "neofetch", "sysinfo" and "tree". Tab completes commands and paths.',
    },
  ];
}

function createTab(cwd: string): TerminalTab {
  return { id: uid('tab'), cwd, lines: welcomeLines(), history: [], historyIndex: null, input: '' };
}

export function Terminal() {
  const launchData = useOS(
    (state) => state.windows.find((window) => window.appId === 'terminal')?.launchData ?? null,
  );
  const launchRequestId = launchData?.kind === 'terminal' ? launchData.requestId : null;
  const launchCwd = launchData?.kind === 'terminal' ? launchData.cwd : undefined;

  const [tabs, setTabs] = useState<TerminalTab[]>(() => [
    createTab(existingFolderPath(useOS.getState().fs, launchCwd)),
  ]);
  const [activeId, setActiveId] = useState<string>(() => tabs[0].id);
  const active = tabs.find((tab) => tab.id === activeId) ?? tabs[0];
  const lastLaunchRequest = useRef<number | null>(launchRequestId);
  const inputRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const updateActive = useCallback(
    (updater: (tab: TerminalTab) => TerminalTab) => {
      setTabs((previous) => previous.map((tab) => (tab.id === active.id ? updater(tab) : tab)));
    },
    [active.id],
  );

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: 'end' });
  }, [active.lines, active.id]);

  useEffect(() => {
    const timer = window.setTimeout(() => inputRef.current?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, [active.id]);

  // "Open Terminal Here" pushes a new working directory into the active tab.
  useEffect(() => {
    if (launchRequestId === null || launchRequestId === lastLaunchRequest.current) return;
    lastLaunchRequest.current = launchRequestId;
    if (!launchCwd) return;
    const nextCwd = existingFolderPath(useOS.getState().fs, launchCwd);
    updateActive((tab) => ({
      ...tab,
      cwd: nextCwd,
      lines: [...tab.lines, { id: uid('line'), kind: 'system', text: `Working folder changed to ${nextCwd}` }],
    }));
  }, [launchRequestId, launchCwd, updateActive]);

  const runCommand = useCallback(
    (raw: string) => {
      const command = raw.trim();
      const state = useOS.getState();
      const currentFs = state.fs;
      const result = executeCommand(command, {
        fs: currentFs,
        cwd: active.cwd,
        theme: state.settings.theme,
        history: active.history,
        env: {
          viewport: typeof window === 'undefined' ? undefined : `${window.innerWidth}×${window.innerHeight}`,
          online: typeof navigator === 'undefined' ? undefined : navigator.onLine,
        },
      });
      if (result.state.fs !== currentFs) {
        useOS.setState({ fs: result.state.fs });
      }
      if (result.settingsPatch) {
        useOS.getState().updateSettings(result.settingsPatch);
      }
      const prompt = shortPrompt(active.cwd);
      const nextHistory = command ? [...active.history, command].slice(-100) : active.history;
      updateActive((tab) => {
        const next: TerminalTab = {
          ...tab,
          cwd: result.state.cwd,
          history: nextHistory,
          historyIndex: null,
        };
        if (result.clear) return { ...next, lines: [] };
        return {
          ...next,
          lines: [
            ...tab.lines,
            { id: uid('line'), kind: 'command' as const, text: command, prompt },
            ...result.output.map((entry) => ({ id: uid('line'), kind: entry.kind, text: entry.text })),
          ].slice(-250),
        };
      });
    },
    [active.cwd, active.history, updateActive],
  );

  const submit = (event: FormEvent) => {
    event.preventDefault();
    runCommand(active.input);
    updateActive((tab) => ({ ...tab, input: '' }));
  };

  const setInput = (value: string) => updateActive((tab) => ({ ...tab, input: value }));

  const addTab = () => {
    if (tabs.length >= MAX_TABS) return;
    const tab = createTab('/home/foundy');
    setTabs((previous) => [...previous, tab]);
    setActiveId(tab.id);
  };

  const closeTab = (id: string) => {
    if (tabs.length <= 1) return;
    const index = tabs.findIndex((tab) => tab.id === id);
    const remaining = tabs.filter((tab) => tab.id !== id);
    setTabs(remaining);
    if (id === active.id) {
      const next = remaining[Math.min(index, remaining.length - 1)];
      if (next) setActiveId(next.id);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (active.history.length === 0) return;
      const nextIndex =
        active.historyIndex === null ? active.history.length - 1 : Math.max(0, active.historyIndex - 1);
      updateActive((tab) => ({ ...tab, historyIndex: nextIndex, input: tab.history[nextIndex] ?? '' }));
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (active.historyIndex === null) return;
      const nextIndex = active.historyIndex + 1;
      if (nextIndex >= active.history.length) {
        updateActive((tab) => ({ ...tab, historyIndex: null, input: '' }));
      } else {
        updateActive((tab) => ({ ...tab, historyIndex: nextIndex, input: tab.history[nextIndex] ?? '' }));
      }
      return;
    }
    if (event.key === 'Tab') {
      event.preventDefault();
      const completion = completeInput(useOS.getState().fs, active.cwd, active.input);
      if (completion.completed) {
        setInput(completion.value);
      } else if (completion.candidates.length > 1) {
        updateActive((tab) => ({
          ...tab,
          lines: [
            ...tab.lines,
            { id: uid('line'), kind: 'command', text: tab.input, prompt: shortPrompt(tab.cwd) },
            { id: uid('line'), kind: 'system', text: completion.candidates.join('   ') },
          ],
        }));
      }
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'l') {
      event.preventDefault();
      updateActive((tab) => ({ ...tab, lines: [] }));
    }
  };

  const focusInput = (event: MouseEvent<HTMLDivElement>) => {
    const selection = window.getSelection?.()?.toString();
    if (selection) return;
    if ((event.target as HTMLElement).closest('button')) return;
    inputRef.current?.focus();
  };

  return (
    <div className="terminal" data-testid="terminal-app">
      <div className="terminal__tabs" role="tablist" aria-label="Terminal tabs">
        {tabs.map((tab, index) => {
          const selected = tab.id === active.id;
          return (
            <div key={tab.id} className={`terminal__tab ${selected ? 'is-active' : ''}`}>
              <button
                type="button"
                role="tab"
                aria-selected={selected}
                tabIndex={selected ? 0 : -1}
                className="terminal__tab-label"
                onClick={() => setActiveId(tab.id)}
                title={promptPath(tab.cwd)}
                data-testid={`terminal-tab-${index}`}
              >
                {`Tab ${index + 1}`}
              </button>
              {tabs.length > 1 && (
                <button
                  type="button"
                  className="terminal__tab-close"
                  onClick={() => closeTab(tab.id)}
                  aria-label={`Close tab ${index + 1}`}
                  title="Close tab"
                  data-testid={`terminal-tab-close-${index}`}
                >
                  <X size={11} aria-hidden="true" />
                </button>
              )}
            </div>
          );
        })}
        <button
          type="button"
          className="terminal__tab-add"
          onClick={addTab}
          disabled={tabs.length >= MAX_TABS}
          aria-label="New terminal tab"
          title="New tab"
          data-testid="terminal-new-tab"
        >
          <Plus size={14} aria-hidden="true" />
        </button>
      </div>
      <div className="terminal__screen" onClick={focusInput}>
        <div className="terminal__output" aria-live="polite" data-testid="terminal-output">
          {active.lines.map((line) =>
            line.kind === 'command' ? (
              <div className="terminal__line terminal__line--command" key={line.id}>
                <span className="terminal__prompt">{line.prompt}</span>
                <span className="terminal__command-text">{line.text}</span>
              </div>
            ) : (
              <div className={`terminal__line terminal__line--${line.kind}`} key={line.id}>
                {line.text || '\u00a0'}
              </div>
            ),
          )}
        </div>
        <form className="terminal__form" onSubmit={submit}>
          <label className="terminal__prompt" htmlFor="terminal-command-input">
            {shortPrompt(active.cwd)}
          </label>
          <input
            id="terminal-command-input"
            ref={inputRef}
            className="terminal__input"
            type="text"
            value={active.input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={handleKeyDown}
            aria-label="Terminal command input"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            autoFocus
            data-testid="terminal-input"
          />
          <button type="submit" className="terminal__send" aria-label="Run command" title="Run command">
            <CornerDownLeft size={15} />
          </button>
        </form>
        <div ref={endRef} />
      </div>
      <div className="terminal__status">
        <span className="terminal__status-left">
          <TerminalIcon size={13} aria-hidden="true" />
          foundysh {SHELL_VERSION}
        </span>
        <span className="terminal__status-hint">
          Tab completes commands and paths · ↑↓ history · Ctrl+L clears
        </span>
      </div>
    </div>
  );
}
