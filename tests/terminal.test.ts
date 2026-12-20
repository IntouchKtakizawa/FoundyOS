import { describe, expect, it } from 'vitest';
import { createDefaultFileSystem } from '../src/lib/defaultData';
import {
  TERMINAL_COMMANDS,
  TerminalSyntaxError,
  childNamesFor,
  executeCommand,
  existingFolderPath,
  tokenize,
} from '../src/lib/terminal';
import type { ShellState } from '../src/lib/terminal';
import { HOME_PATH, getChildren, getNodeByPath } from '../src/lib/vfs';

function shell(): ShellState {
  return { fs: createDefaultFileSystem(), cwd: HOME_PATH };
}

function run(state: ShellState, line: string) {
  return executeCommand(line, state);
}

function text(state: ShellState, line: string): string {
  return run(state, line)
    .output.map((entry) => entry.text)
    .join('\n');
}

/** Run a sequence of commands, threading the shell state through each one. */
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

describe('tokenize', () => {
  it('splits on whitespace and keeps quoted text together', () => {
    expect(tokenize('echo hello world')).toEqual(['echo', 'hello', 'world']);
    expect(tokenize('echo "hello world" > note.txt')).toEqual(['echo', 'hello world', '>', 'note.txt']);
    expect(tokenize("echo 'single quoted' >> note.txt")).toEqual(['echo', 'single quoted', '>>', 'note.txt']);
  });

  it('keeps empty quoted strings as arguments', () => {
    expect(tokenize('echo ""')).toEqual(['echo', '']);
    expect(tokenize('echo "a"b')).toEqual(['echo', 'ab']);
  });

  it('supports backslash escapes', () => {
    expect(tokenize('echo hello\\ world')).toEqual(['echo', 'hello world']);
    expect(tokenize('echo "say \\"hi\\""')).toEqual(['echo', 'say "hi"']);
    expect(tokenize('echo trailing\\')).toEqual(['echo', 'trailing\\']);
  });

  it('separates redirection operators without surrounding spaces', () => {
    expect(tokenize('echo hi>note.txt')).toEqual(['echo', 'hi', '>', 'note.txt']);
    expect(tokenize('echo hi>>note.txt')).toEqual(['echo', 'hi', '>>', 'note.txt']);
  });

  it('returns an empty list for blank input', () => {
    expect(tokenize('   ')).toEqual([]);
  });

  it('throws for unterminated quotes', () => {
    expect(() => tokenize('echo "unterminated')).toThrow(TerminalSyntaxError);
    expect(() => tokenize("echo 'unterminated")).toThrow('unexpected EOF');
  });
});

describe('executeCommand basics', () => {
  it('ignores empty input and returns the same state', () => {
    const state = shell();
    const result = run(state, '    ');
    expect(result.state).toBe(state);
    expect(result.output).toEqual([]);
    expect(result.clear).toBe(false);
  });

  it('documents every command in help', () => {
    const state = shell();
    const output = text(state, 'help');
    for (const command of TERMINAL_COMMANDS) {
      expect(output).toContain(command);
    }
  });

  it('reports unknown commands without changing state', () => {
    const state = shell();
    const result = run(state, 'banana');
    expect(result.state).toBe(state);
    expect(result.output).toEqual([
      {
        kind: 'error',
        text: 'foundysh: command not found: banana. Type "help" for a list of commands.',
      },
    ]);
  });

  it('reports unterminated quotes as a syntax error', () => {
    const state = shell();
    const result = run(state, 'echo "oops');
    expect(result.state).toBe(state);
    expect(result.output[0].kind).toBe('error');
    expect(result.output[0].text).toMatch(/^foundysh: unexpected EOF/);
  });

  it('handles clear, pwd, whoami, date and neofetch', () => {
    const state = shell();
    expect(run(state, 'clear')).toEqual({ state, output: [], clear: true });
    expect(text(state, 'pwd')).toBe('/home/foundy');
    expect(text(state, 'whoami')).toBe('foundy');
    expect(text(state, 'date')).toBe(new Date(text(state, 'date')).toString());
    const fetch = text(state, 'neofetch');
    expect(fetch).toContain('FoundyOS');
    expect(fetch).toContain('foundysh');
  });
});

describe('cd', () => {
  it('changes into relative, absolute and tilde folders', () => {
    const state = shell();
    expect(run(state, 'cd Desktop').state.cwd).toBe('/home/foundy/Desktop');
    expect(run(state, 'cd /home/foundy/Projects').state.cwd).toBe('/home/foundy/Projects');
    expect(run(state, 'cd ~/Documents').state.cwd).toBe('/home/foundy/Documents');
    expect(run(state, 'cd /').state.cwd).toBe('/');
  });

  it('goes home with no argument or a bare tilde', () => {
    const desktop = run(shell(), 'cd Desktop').state;
    expect(run(desktop, 'cd').state.cwd).toBe('/home/foundy');
    expect(run(desktop, 'cd ~').state.cwd).toBe('/home/foundy');
  });

  it('walks up with ..', () => {
    const desktop = run(shell(), 'cd Desktop').state;
    expect(run(desktop, 'cd ..').state.cwd).toBe('/home/foundy');
    expect(run(desktop, 'cd ../Pictures').state.cwd).toBe('/home/foundy/Pictures');
  });

  it('rejects files, missing folders and extra arguments', () => {
    const state = shell();
    expect(run(state, 'cd Desktop/Welcome.md').output[0]).toEqual({
      kind: 'error',
      text: 'cd: not a directory: Desktop/Welcome.md',
    });
    expect(run(state, 'cd Nowhere').output[0].text).toBe('cd: no such file or directory: Nowhere');
    expect(run(state, 'cd Desktop Documents').output[0].text).toBe('cd: too many arguments');
    expect(run(state, 'cd Nowhere').state).toBe(state);
  });
});

describe('ls', () => {
  it('lists folders first with trailing slashes', () => {
    expect(text(shell(), 'ls')).toBe(
      'Desktop/   Documents/   Downloads/   Music/   Pictures/   Projects/',
    );
    expect(text(shell(), 'ls Desktop')).toBe('To do.txt   Welcome.md');
    expect(text(shell(), 'ls /home/foundy/Projects')).toBe('hello.txt');
  });

  it('prints a file name when given a file', () => {
    const desktop = run(shell(), 'cd Desktop').state;
    expect(text(desktop, 'ls Welcome.md')).toBe('Welcome.md');
  });

  it('hides dotfiles unless -a is passed', () => {
    const created = run(shell(), 'touch .secret').state;
    expect(text(created, 'ls')).not.toContain('.secret');
    expect(text(created, 'ls -a')).toContain('.secret');
    expect(text(created, 'ls -la')).toContain('.secret');
  });

  it('reports missing paths and too many arguments', () => {
    const state = shell();
    expect(run(state, 'ls nope').output[0]).toEqual({
      kind: 'error',
      text: "ls: cannot access 'nope': No such file or directory",
    });
    expect(run(state, 'ls a b').output[0].text).toContain('too many arguments');
  });
});

describe('mkdir', () => {
  it('creates folders and supports several operands', () => {
    const { state, last } = session(['mkdir Notes', 'mkdir a b']);
    expect(last.output).toEqual([]);
    expect(getNodeByPath(state.fs, '/home/foundy/Notes')?.type).toBe('folder');
    expect(getNodeByPath(state.fs, '/home/foundy/a')?.type).toBe('folder');
    expect(getNodeByPath(state.fs, '/home/foundy/b')?.type).toBe('folder');
  });

  it('creates parent folders only with -p', () => {
    const withoutP = run(shell(), 'mkdir x/y');
    expect(withoutP.output[0].kind).toBe('error');
    expect(withoutP.output[0].text).toContain('No such file or directory');
    expect(getNodeByPath(withoutP.state.fs, '/home/foundy/x')).toBeUndefined();

    const withP = run(shell(), 'mkdir -p x/y/z');
    expect(withP.output).toEqual([]);
    expect(getNodeByPath(withP.state.fs, '/home/foundy/x/y/z')?.type).toBe('folder');

    const again = run(withP.state, 'mkdir -p x/y/z');
    expect(again.output).toEqual([]);
  });

  it('reports duplicates and missing operands', () => {
    const state = run(shell(), 'mkdir Notes').state;
    expect(run(state, 'mkdir Notes').output[0].text).toBe(
      "mkdir: cannot create directory 'Notes': File exists",
    );
    expect(run(state, 'mkdir').output[0].text).toBe('mkdir: missing operand');
    expect(run(state, 'mkdir -p').output[0].text).toBe('mkdir: missing operand');
  });
});

describe('touch', () => {
  it('creates empty files, including nested quoted names', () => {
    const { state, last } = session(['touch notes.txt', 'touch "My File.md"', 'touch Docs/New.txt']);
    expect(last.output[0].text).toContain("touch: cannot touch 'Docs/New.txt': No such file or directory");
    expect(getNodeByPath(state.fs, '/home/foundy/notes.txt')).toMatchObject({ type: 'file', content: '' });
    expect(getNodeByPath(state.fs, '/home/foundy/My File.md')).toMatchObject({ type: 'file', content: '' });
  });

  it('updates the timestamp of an existing file without duplicating it', () => {
    const first = run(shell(), 'touch Desktop/Welcome.md');
    expect(first.output).toEqual([]);
    const before = first.state.fs.nodes['file-welcome'];
    const second = run(first.state, 'touch Desktop/Welcome.md');
    const after = second.state.fs.nodes['file-welcome'];
    expect(after.updatedAt).toBeGreaterThanOrEqual(before.updatedAt);
    expect(getChildren(second.state.fs, 'desktop')).toHaveLength(2);
  });

  it('reports missing operands and folders', () => {
    const state = shell();
    expect(run(state, 'touch').output[0].text).toBe('touch: missing file operand');
    expect(run(state, 'touch Documents').output[0].text).toBe(
      "touch: cannot touch 'Documents': Is a directory",
    );
  });
});

describe('echo and redirection', () => {
  it('prints text when no redirection is used', () => {
    expect(run(shell(), 'echo hello world').output).toEqual([{ kind: 'output', text: 'hello world' }]);
    expect(run(shell(), 'echo').output).toEqual([{ kind: 'output', text: '' }]);
    expect(run(shell(), 'echo "a   b"').output).toEqual([{ kind: 'output', text: 'a   b' }]);
  });

  it('creates files with > and overwrites existing content', () => {
    const created = run(shell(), 'echo Hello FoundyOS > note.txt');
    expect(created.output).toEqual([]);
    expect(getNodeByPath(created.state.fs, '/home/foundy/note.txt')?.content).toBe('Hello FoundyOS\n');

    const overwritten = run(created.state, 'echo Second line > note.txt');
    expect(getNodeByPath(overwritten.state.fs, '/home/foundy/note.txt')?.content).toBe('Second line\n');
  });

  it('appends with >>', () => {
    const { state } = session(['echo first > list.txt', 'echo second >> list.txt', 'echo "third item" >> list.txt']);
    expect(getNodeByPath(state.fs, '/home/foundy/list.txt')?.content).toBe('first\nsecond\nthird item\n');
  });

  it('writes to existing seeded files', () => {
    const result = run(shell(), 'echo bye > Desktop/Welcome.md');
    expect(result.state.fs.nodes['file-welcome'].content).toBe('bye\n');
    expect(result.state.fs.nodes['file-welcome'].name).toBe('Welcome.md');
  });

  it('writes into nested folders and creates a file there', () => {
    const result = run(shell(), 'echo note > Documents/sub/note.txt');
    // Documents/sub does not exist yet.
    expect(result.output[0].text).toContain('No such file or directory');

    const { state, last } = session(['mkdir Documents/sub', 'echo note > Documents/sub/note.txt']);
    expect(last.output).toEqual([]);
    expect(getNodeByPath(state.fs, '/home/foundy/Documents/sub/note.txt')?.content).toBe('note\n');
  });

  it('reports redirection errors', () => {
    const state = shell();
    expect(run(state, 'echo hi > Documents').output[0].text).toBe('echo: Documents: Is a directory');
    expect(run(state, 'echo hi >').output[0].text).toBe(
      "echo: syntax error near unexpected token 'newline'",
    );
    expect(run(state, 'echo hi > a.txt b.txt').output[0].text).toBe(
      "echo: syntax error near unexpected token 'b.txt'",
    );
    expect(run(state, 'echo hi > Missing/a.txt').output[0].text).toContain('No such file or directory');
  });
});

describe('cat', () => {
  it('prints file contents without the trailing newline', () => {
    const state = shell();
    expect(text(state, 'cat Projects/hello.txt')).toBe('Hello from FoundyOS!');
    expect(run(state, 'cat Desktop/Welcome.md').output[0].text.startsWith('# Welcome to FoundyOS')).toBe(true);
    expect(run(state, 'cat Desktop/Welcome.md').output[0].text.endsWith('\n')).toBe(false);
  });

  it('preserves inner blank lines and prints several files in order', () => {
    const { state } = session(['echo first > a.txt', 'echo second >> a.txt', 'echo other > b.txt']);
    const result = run(state, 'cat a.txt b.txt');
    expect(result.output).toEqual([
      { kind: 'output', text: 'first\nsecond' },
      { kind: 'output', text: 'other' },
    ]);
  });

  it('reports missing files, directories and missing operands per argument', () => {
    const state = shell();
    const result = run(state, 'cat nope.txt Documents Projects/hello.txt');
    expect(result.output.map((entry) => [entry.kind, entry.text])).toEqual([
      ['error', 'cat: nope.txt: No such file or directory'],
      ['error', 'cat: Documents: Is a directory'],
      ['output', 'Hello from FoundyOS!'],
    ]);
    expect(run(state, 'cat').output[0].text).toBe('cat: missing file operand');
  });
});

describe('rm and rmdir', () => {
  it('removes files and reports success', () => {
    const { state, last } = session(['touch temp.txt', 'rm temp.txt']);
    expect(last.output).toEqual([{ kind: 'success', text: "Removed 'temp.txt'" }]);
    expect(getNodeByPath(state.fs, '/home/foundy/temp.txt')).toBeUndefined();
  });

  it('refuses folders without -r and removes their contents with it', () => {
    const state = run(shell(), 'mkdir -p Work/2026').state;
    const refused = run(state, 'rm Work');
    expect(refused.output[0].text).toBe("rm: cannot remove 'Work': Is a directory (use -r)");
    expect(getNodeByPath(refused.state.fs, '/home/foundy/Work')).toBeDefined();

    const removed = run(refused.state, 'rm -r Work');
    expect(removed.output).toEqual([{ kind: 'success', text: "Removed 'Work'" }]);
    expect(getNodeByPath(removed.state.fs, '/home/foundy/Work')).toBeUndefined();
    expect(getNodeByPath(removed.state.fs, '/home/foundy/Work/2026')).toBeUndefined();
  });

  it('removes seeded nested folders with rm -rf', () => {
    const result = run(shell(), 'rm -rf Documents');
    expect(getNodeByPath(result.state.fs, '/home/foundy/Documents')).toBeUndefined();
    expect(result.state.fs.nodes['file-ideas']).toBeUndefined();
    expect(result.state.fs.nodes['file-getting-started']).toBeUndefined();
  });

  it('handles missing paths, the force flag and the root', () => {
    const state = shell();
    expect(run(state, 'rm nope.txt').output[0]).toEqual({
      kind: 'error',
      text: "rm: cannot remove 'nope.txt': No such file or directory",
    });
    const forced = run(state, 'rm -f nope.txt');
    expect(forced.output).toEqual([]);
    expect(forced.state.fs).toBe(state.fs);
    expect(forced.state.cwd).toBe(state.cwd);
    expect(run(state, 'rm').output[0].text).toBe('rm: missing operand');
    expect(run(state, 'rm -rf /').output[0].text).toBe("rm: cannot remove '/': Permission denied");
  });

  it('rmdir removes only empty folders', () => {
    const { state } = session(['mkdir Empty', 'mkdir Full', 'touch Full/a.txt']);
    const nonEmpty = run(state, 'rmdir Full');
    expect(nonEmpty.output[0].text).toBe("rmdir: failed to remove 'Full': Directory not empty");
    expect(getNodeByPath(nonEmpty.state.fs, '/home/foundy/Full')).toBeDefined();

    const empty = run(state, 'rmdir Empty');
    expect(empty.output).toEqual([{ kind: 'success', text: "Removed 'Empty'" }]);
    expect(getNodeByPath(empty.state.fs, '/home/foundy/Empty')).toBeUndefined();
  });

  it('rmdir rejects files, missing paths, the root and missing operands', () => {
    const state = shell();
    expect(run(state, 'rmdir Projects/hello.txt').output[0].text).toBe(
      "rmdir: failed to remove 'Projects/hello.txt': Not a directory",
    );
    expect(run(state, 'rmdir Nope').output[0].text).toBe(
      "rmdir: failed to remove 'Nope': No such file or directory",
    );
    expect(run(state, 'rmdir /').output[0].text).toBe(
      "rmdir: failed to remove '/': Permission denied",
    );
    expect(run(state, 'rmdir').output[0].text).toBe('rmdir: missing operand');
  });
});

describe('tree', () => {
  it('draws the folder hierarchy from the current directory', () => {
    const output = text(shell(), 'tree Projects');
    expect(output.split('\n')).toEqual(['Projects', '└── hello.txt']);

    const home = text(shell(), 'tree');
    const lines = home.split('\n');
    expect(lines[0]).toBe('foundy');
    expect(lines).toContain('├── Desktop/');
    expect(lines).toContain('│   ├── To do.txt');
    expect(lines).toContain('│   └── Welcome.md');
    expect(lines).toContain('└── Projects/');
    expect(lines).toContain('    └── hello.txt');
  });

  it('nests deeper levels and prints a file name for files', () => {
    const { state } = session(['mkdir -p a/b', 'touch a/b/c.txt']);
    expect(text(state, 'tree a').split('\n')).toEqual(['a', '└── b/', '    └── c.txt']);
    expect(text(state, 'tree /home/foundy/Projects').split('\n')).toEqual(['Projects', '└── hello.txt']);
    expect(text(state, 'tree Projects/hello.txt')).toBe('hello.txt');
    expect(run(state, 'tree nope').output[0].text).toBe('tree: nope: No such file or directory');
  });
});

describe('purity and helper exports', () => {
  it('never mutates the input filesystem across a session', () => {
    const initial = shell();
    const before = JSON.stringify(initial.fs);
    const initialNodeCount = Object.keys(initial.fs.nodes).length;

    const { state } = session(
      [
        'mkdir -p Work/2026',
        'cd Work/2026',
        'echo Q1 > plan.txt',
        'echo Q2 >> plan.txt',
        'cd ../..',
        'rm -rf Work',
        'rm Projects/hello.txt',
        'cd Desktop',
      ],
      initial,
    );

    expect(JSON.stringify(initial.fs)).toBe(before);
    expect(Object.keys(initial.fs.nodes)).toHaveLength(initialNodeCount);
    expect(initial.cwd).toBe('/home/foundy');
    expect(state.cwd).toBe('/home/foundy/Desktop');
    expect(getNodeByPath(state.fs, '/home/foundy/Work')).toBeUndefined();
    expect(getNodeByPath(state.fs, '/home/foundy/Projects/hello.txt')).toBeUndefined();
    expect(state.fs).not.toBe(initial.fs);
  });

  it('works end to end: create, edit, read and clean up', () => {
    const { state, last } = session([
      'mkdir -p Notes/2026',
      'cd Notes/2026',
      'pwd',
      'echo "FoundyOS notes" > notes.md',
      'echo "Line two" >> notes.md',
      'cat notes.md',
    ]);
    expect(last.output).toEqual([{ kind: 'output', text: 'FoundyOS notes\nLine two' }]);
    expect(state.cwd).toBe('/home/foundy/Notes/2026');
    expect(getNodeByPath(state.fs, '/home/foundy/Notes/2026/notes.md')?.content).toBe(
      'FoundyOS notes\nLine two\n',
    );
  });

  it('finds the deepest existing folder for a launch path', () => {
    const fs = createDefaultFileSystem();
    expect(existingFolderPath(fs, undefined)).toBe('/home/foundy');
    expect(existingFolderPath(fs, '/home/foundy/Projects')).toBe('/home/foundy/Projects');
    expect(existingFolderPath(fs, '/home/foundy/Projects/hello.txt')).toBe('/home/foundy');
    expect(existingFolderPath(fs, '/nowhere')).toBe('/home/foundy');
  });

  it('lists child names with folder markers', () => {
    const fs = createDefaultFileSystem();
    expect(childNamesFor(fs, '/home/foundy/Desktop')).toEqual(['To do.txt', 'Welcome.md']);
    expect(childNamesFor(fs, '/home/foundy')).toContain('Projects/');
    expect(childNamesFor(fs, '/home/foundy/missing')).toEqual([]);
  });
});
