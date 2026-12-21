import { describe, expect, it } from 'vitest';
import { createDefaultFileSystem } from '../src/lib/defaultData';
import { completeInput, executeCommand, TERMINAL_COMMANDS } from '../src/lib/terminal';
import type { ShellState } from '../src/lib/terminal';
import { HOME_PATH, getNodeByPath } from '../src/lib/vfs';

function shell(extra: Partial<ShellState> = {}): ShellState {
  return { fs: createDefaultFileSystem(), cwd: HOME_PATH, ...extra };
}

function run(state: ShellState, line: string) {
  return executeCommand(line, state);
}

function text(state: ShellState, line: string): string {
  return run(state, line)
    .output.map((entry) => entry.text)
    .join('\n');
}

function session(lines: string[], start: ShellState = shell()) {
  let state = start;
  const results = [];
  for (const line of lines) {
    const result = executeCommand(line, state);
    state = result.state;
    results.push(result);
  }
  return { state, results, last: results[results.length - 1] };
}

describe('cp', () => {
  it('copies files into folders and to new names', () => {
    const state = shell();
    const first = run(state, 'cp Projects/hello.txt Documents');
    expect(first.output).toEqual([{ kind: 'success', text: "Copied 'Projects/hello.txt' to 'Documents'" }]);
    expect(getNodeByPath(first.state.fs, '/home/foundy/Documents/hello.txt')?.content).toBe('Hello from FoundyOS!\n');
    expect(getNodeByPath(first.state.fs, '/home/foundy/Projects/hello.txt')).toBeDefined();

    const renamed = run(first.state, 'cp Documents/hello.txt Documents/copy.txt');
    expect(getNodeByPath(renamed.state.fs, '/home/foundy/Documents/copy.txt')?.content).toBe('Hello from FoundyOS!\n');
    expect(renamed.output[0].kind).toBe('success');
  });

  it('requires -r for folders and copies their contents with it', () => {
    const state = shell();
    const refused = run(state, 'cp Documents Backup');
    expect(refused.output[0]).toEqual({ kind: 'error', text: "cp: -r not specified; omitting directory 'Documents'" });
    expect(refused.state.fs).toBe(state.fs);

    const copied = run(state, 'cp -r Documents Backup');
    expect(copied.output[0].kind).toBe('success');
    expect(getNodeByPath(copied.state.fs, '/home/foundy/Backup/Ideas.txt')?.content).toContain('Weekend project ideas');
  });

  it('reports missing sources, existing targets and bad operands', () => {
    const state = shell();
    expect(run(state, 'cp').output[0].text).toBe('cp: missing destination file operand');
    expect(run(state, 'cp nope.txt Documents').output[0]).toEqual({
      kind: 'error',
      text: "cp: cannot stat 'nope.txt': No such file or directory",
    });
    expect(run(state, 'cp Projects/hello.txt Documents/Ideas.txt').output[0]).toEqual({
      kind: 'error',
      text: "cp: cannot create regular file 'Documents/Ideas.txt': File exists",
    });
    expect(run(state, 'cp Projects/hello.txt Documents Ideas.txt').output[0].text).toBe(
      "cp: target 'Ideas.txt' is not a directory",
    );
  });
});

describe('mv', () => {
  it('moves and renames files and folders', () => {
    const state = shell();
    const moved = run(state, 'mv Projects/hello.txt Documents');
    expect(moved.output).toEqual([{ kind: 'success', text: "Moved 'Projects/hello.txt' to 'Documents'" }]);
    expect(getNodeByPath(moved.state.fs, '/home/foundy/Projects/hello.txt')).toBeUndefined();
    expect(getNodeByPath(moved.state.fs, '/home/foundy/Documents/hello.txt')).toBeDefined();

    const renamed = run(moved.state, 'mv Documents/hello.txt Documents/greeting.txt');
    expect(getNodeByPath(renamed.state.fs, '/home/foundy/Documents/greeting.txt')).toBeDefined();

    const folder = run(renamed.state, 'mv Projects Archive');
    expect(getNodeByPath(folder.state.fs, '/home/foundy/Archive')).toBeDefined();
    expect(getNodeByPath(folder.state.fs, '/home/foundy/Projects')).toBeUndefined();
  });

  it('prevents moving a folder into itself and rejects invalid moves', () => {
    const state = shell();
    expect(run(state, 'mv').output[0].text).toBe('mv: missing destination file operand');
    expect(run(state, 'mv -f a b').output[0].text).toBe('mv: invalid option: -f');
    expect(run(state, 'mv nope.txt Documents').output[0]).toEqual({
      kind: 'error',
      text: "mv: cannot stat 'nope.txt': No such file or directory",
    });
    expect(run(state, 'mv Projects/hello.txt Documents/Ideas.txt').output[0]).toEqual({
      kind: 'error',
      text: "mv: cannot move 'Projects/hello.txt' to 'Documents/Ideas.txt': File exists",
    });
    const cycle = run(state, 'mv Documents Documents/Inner');
    expect(cycle.output[0].kind).toBe('error');
    expect(cycle.output[0].text).toContain('cannot be moved into itself');
    expect(getNodeByPath(cycle.state.fs, '/home/foundy/Documents')).toBeDefined();
  });
});

describe('grep, find, head, tail, wc', () => {
  it('greps lines with flags and prefixes file names for several files', () => {
    const state = shell();
    expect(text(state, 'grep Welcome Documents/Ideas.txt')).toBe('');
    expect(text(state, 'grep -n ideas Documents/Ideas.txt')).toBe('1:Weekend project ideas');
    expect(text(state, 'grep -i WEEKEND Documents/Ideas.txt')).toBe('Weekend project ideas');
    expect(text(state, 'grep -in hello Projects/hello.txt Documents/Ideas.txt')).toBe('Projects/hello.txt:1:Hello from FoundyOS!');
    expect(run(state, 'grep').output[0].text).toBe('grep: usage: grep [-in] <pattern> <file...>');
    expect(run(state, 'grep x nope.txt').output[0]).toEqual({ kind: 'error', text: 'grep: nope.txt: No such file or directory' });
    expect(run(state, 'grep x Documents').output[0]).toEqual({ kind: 'error', text: 'grep: Documents: Is a directory' });
  });

  it('finds paths by substring, wildcard and -name', () => {
    const state = shell();
    const all = text(state, 'find Documents').split('\n');
    expect(all[0]).toBe('/home/foundy/Documents');
    expect(all).toContain('/home/foundy/Documents/Ideas.txt');
    expect(all).toContain('/home/foundy/Documents/Getting Started.txt');

    expect(text(state, 'find Documents txt').split('\n')).toEqual([
      '/home/foundy/Documents/Getting Started.txt',
      '/home/foundy/Documents/Ideas.txt',
    ]);
    expect(text(state, 'find -name "*.md"')).toBe('/home/foundy/Desktop/Welcome.md');
    expect(text(state, 'find . hello')).toBe('/home/foundy/Projects/hello.txt');
    expect(text(state, 'find Projects/hello.txt')).toBe('/home/foundy/Projects/hello.txt');
    expect(run(state, 'find Nope').output[0].text).toBe("find: 'Nope': No such file or directory");
    expect(run(state, 'find -x').output[0].text).toBe('find: unknown option: -x');
  });

  it('prints the first and last lines with head and tail', () => {
    const state = shell();
    const welcome = 'Desktop/Welcome.md';
    expect(text(state, `head -n 1 ${welcome}`)).toBe('# Welcome to FoundyOS');
    expect(text(state, `tail -n 1 ${welcome}`)).toBe('Nothing leaves your device.');
    const lines = text(state, `head ${welcome}`).split('\n');
    expect(lines).toHaveLength(10);
    expect(text(state, `head -n 0 ${welcome}`)).toBe('');
    expect(run(state, `head -n x ${welcome}`).output[0].text).toBe("head: invalid number of lines: 'x'");
    expect(run(state, 'head').output[0].text).toBe('head: missing file operand');
    expect(run(state, 'tail nope.txt').output[0].text).toBe(
      "tail: cannot open 'nope.txt' for reading: No such file or directory",
    );
    expect(run(state, 'head Documents').output[0].text).toBe(
      "head: cannot open 'Documents' for reading: Is a directory",
    );
  });

  it('counts lines, words and bytes with wc', () => {
    const state = shell();
    expect(text(state, 'wc Projects/hello.txt')).toBe('1 3 21 Projects/hello.txt');
    const multi = text(state, 'wc Projects/hello.txt Documents/Ideas.txt').split('\n');
    expect(multi).toHaveLength(3);
    expect(multi[2]).toMatch(/ total$/);
    expect(run(state, 'wc').output[0].text).toBe('wc: missing file operand');
    expect(run(state, 'wc nope.txt').output[0].text).toBe('wc: nope.txt: No such file or directory');
    expect(run(state, 'wc Documents').output[0].text).toBe('wc: Documents: Is a directory');
  });
});

describe('history, sysinfo and theme', () => {
  it('lists history from the shell state', () => {
    expect(text(shell(), 'history')).toBe('No commands in history yet.');
    expect(text(shell({ history: ['ls', 'pwd'] }), 'history')).toBe('   1  ls\n   2  pwd');
  });

  it('reports FoundyOS internal and browser-reported system information', () => {
    const info = text(shell({ theme: 'light', env: { viewport: '1440×900', online: true } }), 'sysinfo');
    expect(info).toContain('FoundyOS 2.0.0');
    expect(info).toContain('Files: 6');
    expect(info).toContain('Folders: 8');
    expect(info).toContain('In Trash: 0');
    expect(info).toContain('Theme: light');
    expect(info).toContain('Viewport: 1440×900 (browser-reported)');
    expect(info).toContain('does not control your real device');
  });

  it('shows and changes the theme through settingsPatch', () => {
    const state = shell({ theme: 'dark' });
    expect(text(state, 'theme')).toBe('Current theme: dark\nUsage: theme <dark|light|system>');
    const changed = run(state, 'theme light');
    expect(changed.settingsPatch).toEqual({ theme: 'light' });
    expect(changed.output).toEqual([{ kind: 'success', text: 'Theme set to light.' }]);
    expect(run(state, 'theme system').settingsPatch).toEqual({ theme: 'system' });
    expect(run(state, 'theme neon').output[0]).toEqual({
      kind: 'error',
      text: "theme: unknown theme 'neon'. Use dark, light or system.",
    });
    expect(run(state, 'theme dark light').output[0].text).toBe('theme: too many arguments');
  });

  it('documents every new command in help', () => {
    const help = text(shell(), 'help');
    for (const command of TERMINAL_COMMANDS) expect(help).toContain(command);
    for (const command of ['cp', 'mv', 'grep', 'find', 'head', 'tail', 'wc', 'history', 'sysinfo', 'theme']) {
      expect(TERMINAL_COMMANDS).toContain(command);
    }
  });
});

describe('completeInput', () => {
  it('completes a unique command name and lists ambiguous ones', () => {
    const fs = createDefaultFileSystem();
    expect(completeInput(fs, HOME_PATH, 'ec')).toEqual({ value: 'echo ', candidates: ['echo'], completed: true });
    const ambiguous = completeInput(fs, HOME_PATH, 'c');
    expect(ambiguous.completed).toBe(false);
    expect(ambiguous.candidates).toEqual(expect.arrayContaining(['cat', 'cd', 'cp', 'clear']));
    expect(completeInput(fs, HOME_PATH, 'zzz')).toEqual({ value: 'zzz', candidates: [], completed: false });
  });

  it('completes file and folder paths', () => {
    const fs = createDefaultFileSystem();
    expect(completeInput(fs, HOME_PATH, 'cat Wel')).toEqual({ value: 'cat Wel', candidates: [], completed: false });
    expect(completeInput(fs, HOME_PATH, 'cat Desktop/Wel')).toEqual({
      value: 'cat Desktop/Welcome.md ',
      candidates: ['Welcome.md'],
      completed: true,
    });
    expect(completeInput(fs, HOME_PATH, 'cd Doc')).toEqual({
      value: 'cd Documents/',
      candidates: ['Documents/'],
      completed: true,
    });
    const folderChildren = completeInput(fs, HOME_PATH, 'ls Documents/');
    expect(folderChildren.candidates).toEqual(
      expect.arrayContaining(['Getting Started.txt', 'Ideas.txt']),
    );
    expect(folderChildren.completed).toBe(false);
    expect(completeInput(fs, HOME_PATH, 'ls Nope/').candidates).toEqual([]);
  });
});

describe('aborting copy cycles in sessions', () => {
  it('keeps the filesystem unchanged after failed cp and mv commands', () => {
    const { state, results } = session(['mkdir -p A/B', 'cp -r A A/B']);
    expect(results[1].output[0].kind).toBe('error');
    expect(JSON.stringify(state.fs)).toBe(JSON.stringify(results[0].state.fs));
  });
});
