import { CornerDownLeft, Terminal as TerminalIcon } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent, MouseEvent } from 'react';
import { uid } from '../lib/ids';
import {
  completionCandidates,
  executeCommand,
  existingFolderPath,
} from '../lib/terminal';
import type { TerminalOutputKind } from '../lib/terminal';
import { useOS } from '../store/useOS';

interface TerminalLine {
  id: string;
  kind: TerminalOutputKind | 'command';
  text: string;
  prompt?: string;
}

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
    { id: uid('line'), kind: 'system', text: 'FoundyOS Terminal · foundysh 1.1' },
    {
      id: uid('line'),
      kind: 'system',
      text: 'Type "help" for commands, or try "ls", "neofetch" and "tree".',
    },
  ];
}

export function Terminal() {
  const launchData = useOS(
    (state) => state.windows.find((window) => window.appId === 'terminal')?.launchData ?? null,
  );
  const launchRequestId = launchData?.kind === 'terminal' ? launchData.requestId : null;
  const launchCwd = launchData?.kind === 'terminal' ? launchData.cwd : undefined;

  const [cwd, setCwd] = useState(() => existingFolderPath(useOS.getState().fs, launchCwd));
  const [lines, setLines] = useState<TerminalLine[]>(welcomeLines);
  const [input, setInput] = useState('');
  const [history, setHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState<number | null>(null);
  const lastLaunchRequest = useRef<number | null>(launchRequestId);
  const shellExtras = useRef<{ env?: Record<string, string>; aliases?: Record<string, string> }>({});
  const inputRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: 'end' });
  }, [lines]);

  // "Open Terminal Here" pushes a new working directory into the running session.
  useEffect(() => {
    if (launchRequestId === null || launchRequestId === lastLaunchRequest.current) return;
    lastLaunchRequest.current = launchRequestId;
    if (!launchCwd) return;
    const nextCwd = existingFolderPath(useOS.getState().fs, launchCwd);
    setCwd(nextCwd);
    setLines((previous) => [
      ...previous,
      { id: uid('line'), kind: 'system', text: `Working folder changed to ${nextCwd}` },
    ]);
  }, [launchRequestId, launchCwd]);

  const runCommand = useCallback(
    (raw: string) => {
      const command = raw.trim();
      const currentFs = useOS.getState().fs;
      const priorHistory = command === 'history -c' ? [] : history;
      const result = executeCommand(command, {
        fs: currentFs,
        cwd,
        ...shellExtras.current,
        history: priorHistory,
      });
      if (result.state.fs !== currentFs) {
        useOS.setState({ fs: result.state.fs });
      }
      shellExtras.current = { env: result.state.env, aliases: result.state.aliases };
      const nextHistory = command === 'history -c' ? [] : [...history, command].slice(-100);
      setCwd(result.state.cwd);
      setHistoryIndex(null);
      if (command) setHistory(nextHistory);
      if (result.clear) {
        setLines([]);
        return;
      }
      const prompt = shortPrompt(cwd);
      setLines((previous) =>
        [
          ...previous,
          { id: uid('line'), kind: 'command' as const, text: command, prompt },
          ...result.output.map((entry) => ({ id: uid('line'), kind: entry.kind, text: entry.text })),
        ].slice(-250),
      );
    },
    [cwd, history],
  );

  const submit = (event: FormEvent) => {
    event.preventDefault();
    runCommand(input);
    setInput('');
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (history.length === 0) return;
      const nextIndex = historyIndex === null ? history.length - 1 : Math.max(0, historyIndex - 1);
      setHistoryIndex(nextIndex);
      setInput(history[nextIndex] ?? '');
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (historyIndex === null) return;
      const nextIndex = historyIndex + 1;
      if (nextIndex >= history.length) {
        setHistoryIndex(null);
        setInput('');
      } else {
        setHistoryIndex(nextIndex);
        setInput(history[nextIndex] ?? '');
      }
      return;
    }
    if (event.key === 'Tab') {
      event.preventDefault();
      const matches = completionCandidates(input, {
        fs: useOS.getState().fs,
        cwd,
        ...shellExtras.current,
      });
      if (matches.length === 0) return;
      if (matches.length === 1) {
        const endsWithSpace = /\s$/.test(input);
        const parts = input.trimStart().split(/\s+/);
        const next = endsWithSpace
          ? `${input}${matches[0]}`
          : `${parts.slice(0, -1).join(' ')}${parts.length > 1 ? ' ' : ''}${matches[0]}`;
        setInput(next.endsWith('/') ? next : `${next} `);
      } else {
        // Complete the longest shared prefix, then show all possibilities like a real shell.
        const prefix = matches.reduce((shared, candidate) => {
          let index = 0;
          while (index < shared.length && shared[index] === candidate[index]) index += 1;
          return shared.slice(0, index);
        });
        const endsWithSpace = /\s$/.test(input);
        const parts = input.trimStart().split(/\s+/);
        if (prefix.length > 0) {
          const next = endsWithSpace ? `${input}${prefix}` : `${parts.slice(0, -1).join(' ')}${parts.length > 1 ? ' ' : ''}${prefix}`;
          setInput(next);
        }
        setLines((previous) => [
          ...previous,
          { id: uid('line'), kind: 'command', text: input, prompt: shortPrompt(cwd) },
          { id: uid('line'), kind: 'system', text: matches.join('   ') },
        ]);
      }
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'l') {
      event.preventDefault();
      setLines([]);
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
      <div className="terminal__screen" onClick={focusInput}>
        <div className="terminal__output" aria-live="polite" data-testid="terminal-output">
          {lines.map((line) =>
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
            {shortPrompt(cwd)}
          </label>
          <input
            id="terminal-command-input"
            ref={inputRef}
            className="terminal__input"
            type="text"
            value={input}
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
          foundysh 1.1
        </span>
        <span className="terminal__status-hint">
          Tab completes commands · ↑↓ history · Ctrl+L clears
        </span>
      </div>
    </div>
  );
}
