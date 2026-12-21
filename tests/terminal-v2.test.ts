import { describe, expect, it } from 'vitest';
import { createDefaultFileSystem } from '../src/lib/defaultData';
import { TERMINAL_COMMANDS, completionCandidates, executeCommand } from '../src/lib/terminal';
import type { ShellState } from '../src/lib/terminal';
import { HOME_PATH, createFile, getNodeByPath } from '../src/lib/vfs';

function shell(): ShellState {
  return { fs: createDefaultFileSystem(), cwd: HOME_PATH };
}

function session(lines: string[], start: ShellState = shell()) {
  let state = start;
  const results = lines.map((line) => {
    const result = executeCommand(line, state);
    state = result.state;
    return result;
  });
  return { state, results, last: results[results.length - 1] };
}

function out(result: { output: Array<{ text: string }> }): string {
  return result.output.map((entry) => entry.text).join('\n');
}

/** Seed files in the home folder directly, since `echo` has no newline escapes. */
function seed(state: ShellState, files: Record<string, string>): ShellState {
  const home = getNodeByPath(state.fs, HOME_PATH);
  if (!home) throw new Error('home missing');
  let fs = state.fs;
  for (const [name, content] of Object.entries(files)) {
    fs = createFile(fs, home.id, name, content).fs;
  }
  return { ...state, fs };
}

const run = (state: ShellState, line: string) => executeCommand(line, state);
const runOut = (state: ShellState, line: string) => out(executeCommand(line, state));

describe('foundysh v1.1 file commands', () => {
  it('lists the new commands in the registry and help', () => {
    for (const command of ['cp', 'mv', 'find', 'grep', 'head', 'tail', 'wc', 'history', 'alias', 'unalias', 'export', 'env']) {
      expect(TERMINAL_COMMANDS).toContain(command);
    }
    const help = runOut(shell(), 'help');
    expect(help).toContain('grep');
    expect(help).toContain('alias');
  });

  it('cp copies files and, with -r, folders without affecting the source', () => {
    const { state } = session([
      'mkdir work',
      'cd work',
      'echo "alpha" > a.txt',
      'cp a.txt b.txt',
      'echo "changed" > a.txt',
      'mkdir sub',
      'echo "inside" > sub/inner.txt',
    ]);
    expect(getNodeByPath(state.fs, `${HOME_PATH}/work/a.txt`)?.content).toBe('changed\n');
    expect(getNodeByPath(state.fs, `${HOME_PATH}/work/b.txt`)?.content).toBe('alpha\n');

    const copied = run(state, 'cp -r sub clone');
    expect(getNodeByPath(copied.state.fs, `${HOME_PATH}/work/clone/inner.txt`)?.content).toBe('inside\n');
    // Editing the clone does not touch the original folder.
    const edited = run(copied.state, 'echo "edited" > clone/inner.txt');
    expect(getNodeByPath(edited.state.fs, `${HOME_PATH}/work/sub/inner.txt`)?.content).toBe('inside\n');
    expect(getNodeByPath(edited.state.fs, `${HOME_PATH}/work/clone/inner.txt`)?.content).toBe('edited\n');
    // Copying onto an existing name reports an error rather than overwriting.
    const clash = run(state, 'cp a.txt b.txt');
    expect(clash.output[0].kind).toBe('error');
    expect(getNodeByPath(clash.state.fs, `${HOME_PATH}/work/b.txt`)?.content).toBe('alpha\n');
  });

  it('cp reports errors instead of throwing', () => {
    const missing = session(['cp missing.txt x.txt']);
    expect(out(missing.last)).toMatch(/cannot stat 'missing\.txt'/);
    expect(missing.last.output[0].kind).toBe('error');
    const folder = session(['mkdir folder', 'cp folder folder2']);
    expect(out(folder.last)).toMatch(/-r not specified/);
    const usage = session(['cp']);
    expect(usage.last.output[0].kind).toBe('error');
  });

  it('mv moves files and folders, including renames', () => {
    const { state } = session(['mkdir dest', 'echo "move me" > note.txt', 'mv note.txt dest/note.txt']);
    expect(getNodeByPath(state.fs, `${HOME_PATH}/note.txt`)).toBeUndefined();
    expect(getNodeByPath(state.fs, `${HOME_PATH}/dest/note.txt`)?.content).toBe('move me\n');
    const renamed = session(['cd dest', 'mv note.txt renamed.txt'], state);
    expect(getNodeByPath(renamed.state.fs, `${HOME_PATH}/dest/renamed.txt`)?.content).toBe('move me\n');
    expect(getNodeByPath(renamed.state.fs, `${HOME_PATH}/dest/note.txt`)).toBeUndefined();
    const moved = session(['cd ..', 'mv dest moved'], renamed.state);
    expect(getNodeByPath(moved.state.fs, `${HOME_PATH}/moved/renamed.txt`)?.content).toBe('move me\n');
    const error = session(['mv nothing.txt here.txt'], state);
    expect(out(error.last)).toMatch(/cannot stat/);
  });

  it('find searches by name pattern from a starting folder', () => {
    const { state } = session(['mkdir -p docs/deep', 'touch docs/notes.txt docs/deep/todo.txt docs/readme.md', 'touch top.txt']);
    const lines = runOut(state, 'find . -name "*.txt"').split('\n');
    expect(lines).toContain('/home/foundy/top.txt');
    expect(lines).toContain('/home/foundy/docs/notes.txt');
    expect(lines).toContain('/home/foundy/docs/deep/todo.txt');
    expect(lines.some((line) => line.endsWith('.md'))).toBe(false);
    // The search includes the starting folder itself, like real `find`.
    const scoped = runOut(state, 'find docs').split('\n');
    expect(scoped).toContain('/home/foundy/docs');
    expect(scoped).not.toContain('/home/foundy/top.txt');
    expect(runOut(state, 'find . -name "Welcome.md"')).toContain('Welcome.md');
    expect(runOut(state, 'find nowhere')).toMatch(/No such file or directory/);
  });

  it('grep supports patterns, -n, -i and multiple files', () => {
    const state = seed(shell(), {
      'food.txt': 'Apple pie\nbanana split\napple tart\n',
      'empty.txt': 'nothing here\n',
    });
    expect(runOut(state, 'grep apple food.txt')).toBe('apple tart');
    expect(runOut(state, 'grep -i apple food.txt')).toBe('Apple pie\napple tart');
    expect(runOut(state, 'grep -n apple food.txt')).toBe('3:apple tart');
    expect(runOut(state, 'grep -i -n apple food.txt empty.txt')).toBe('food.txt:1:Apple pie\nfood.txt:3:apple tart');
    expect(run(state, 'grep apple empty.txt').output).toEqual([]);
    expect(run(state, 'grep').output[0].text).toMatch(/missing pattern/);
    expect(runOut(state, 'grep "a.p" food.txt').split('\n')).toContain('apple tart');
  });

  it('head and tail read the first or last lines of files and pipes', () => {
    const state = seed(shell(), { 'numbers.txt': '1\n2\n3\n4\n5\n' });
    expect(runOut(state, 'head -n 2 numbers.txt')).toBe('1\n2');
    expect(runOut(state, 'head -2 numbers.txt')).toBe('1\n2');
    expect(runOut(state, 'tail -2 numbers.txt')).toBe('4\n5');
    expect(runOut(state, 'tail -n 1 numbers.txt')).toBe('5');
    expect(runOut(state, 'head numbers.txt')).toBe('1\n2\n3\n4\n5');
    expect(runOut(state, 'cat numbers.txt | tail -n 1')).toBe('5');
    expect(run(state, 'head missing.txt').output[0].kind).toBe('error');
  });

  it('wc counts lines, words and bytes', () => {
    const state = seed(shell(), { 'words.txt': 'one two three\nfour five\n' });
    expect(runOut(state, 'wc -l words.txt')).toBe('2 words.txt');
    expect(runOut(state, 'wc -w words.txt')).toBe('5 words.txt');
    expect(runOut(state, 'wc -c words.txt')).toBe('24 words.txt');
    expect(runOut(state, 'wc -l words.txt words.txt')).toBe('2 words.txt\n2 words.txt');
    expect(runOut(state, 'cat words.txt | wc -w')).toBe('5');
    expect(run(state, 'wc').output[0].kind).toBe('error');
  });
});

describe('foundysh v1.1 pipelines, aliases and environment', () => {
  it('pipes stdout between commands and stops on errors', () => {
    const state = seed(shell(), { 'list.txt': 'delta\nalpha\ncharlie\nalpha two\n' });
    expect(runOut(state, 'cat list.txt | grep alpha | wc -l')).toBe('2');
    expect(runOut(state, 'cat list.txt | grep alpha | head -n 1')).toBe('alpha');
    expect(runOut(state, 'echo hi |')).toMatch(/syntax error/);
    expect(runOut(state, '| wc -l')).toMatch(/syntax error/);
    const errorPipe = run(state, 'cat missing.txt | wc -l');
    expect(errorPipe.output[0].kind).toBe('error');
  });

  it('defines, expands, lists and removes aliases', () => {
    const listed = session(["alias ll='ls -l'", 'alias']);
    expect(out(listed.last)).toBe("ll='ls -l'");
    const used = session(['alias greet="echo hello"', 'greet world'], listed.state);
    expect(out(used.last)).toBe('hello world');
    const gone = session(['unalias greet', 'alias'], used.state);
    expect(out(gone.last)).toBe("ll='ls -l'");
    const allGone = session(['unalias ll', 'alias'], gone.state);
    expect(out(allGone.last)).toBe('No aliases defined.');
    expect(out(session(['unalias nope'], used.state).last)).toMatch(/not found/);
    // Aliases are expanded before execution, so an unknown target is reported clearly.
    expect(out(session(['alias broken="missing-cmd arg"', 'broken'], used.state).last)).toMatch(/command not found/);
    // An alias that refers to itself must not hang.
    expect(out(session(['alias loop="loop again"', 'loop'], used.state).last)).toMatch(/command not found|loop/i);
  });

  it('exports variables, expands them and lists the environment', () => {
    const { state } = session(['export PROJECT=Wavecrest', 'mkdir $PROJECT', 'cd $PROJECT', 'pwd', 'echo "Hello $PROJECT!"']);
    expect(runOut(shell(), 'export PROJECT=Wavecrest').length).toBeGreaterThanOrEqual(0);
    expect(out(session(['export PROJECT=Wavecrest', 'echo "Hello $PROJECT!"']).last)).toBe('Hello Wavecrest!');
    expect(getNodeByPath(state.fs, `${HOME_PATH}/Wavecrest`)).toBeDefined();
    expect(out(session(['pwd'], state).last)).toBe(`${HOME_PATH}/Wavecrest`);

    const env = out(session(['env'], state).last);
    expect(env).toContain('PROJECT=Wavecrest');
    expect(env).toMatch(/HOME=\/home\/foundy/);
    expect(env).toMatch(/USER=foundy/);
    // `export` without arguments lists the same environment.
    expect(out(session(['export'], state).last)).toBe(env);

    const bad = run(state, 'export 1BAD=x');
    expect(bad.output[0].kind).toBe('error');
    expect(bad.output[0].text).toMatch(/not a valid identifier/);
    // Unknown variables expand to an empty string rather than the literal text.
    expect(out(session(['echo "[$NOPE]"'], state).last)).toBe('[]');
    // Changes to an exported variable apply to later commands only.
    const chained = session(['export A=one', 'export B=$A-two', 'echo $B']);
    expect(out(chained.last)).toBe('one-two');
  });

  it('keeps history and clears it with history -c', () => {
    const history = ['pwd', 'ls'];
    const start: ShellState = { ...shell(), history };
    const shown = run(start, 'history');
    expect(shown.output.map((entry) => entry.text)).toEqual(['   1  pwd', '   2  ls']);
    expect(shown.state.history).toEqual(['pwd', 'ls']);
    const cleared = run(start, 'history -c');
    expect(cleared.state.history).toEqual([]);
    expect(out(run(cleared.state, 'history'))).toBe('No commands in history.');
    expect(out(run(shell(), 'history'))).toBe('No commands in history.');
  });

  it('completes commands, aliases, variables and paths', () => {
    const state: ShellState = { ...shell(), aliases: { ll: 'ls -l', greet: 'echo hi' }, env: { PROJECT: 'x' } };
    const commands = completionCandidates('gr', state);
    expect(commands).toContain('grep');
    expect(commands).toContain('greet');
    expect(commands).not.toContain('ls');
    expect(completionCandidates('al', state)).toEqual(['alias']);
    expect(completionCandidates('un', state)).toEqual(['unalias']);
    expect(completionCandidates('ll', state)).toContain('ll');
    expect(completionCandidates('export PR', state)).toEqual(['PROJECT']);
    expect(completionCandidates('cd Do', state)).toEqual(['Documents/', 'Downloads/']);
    const ls = completionCandidates('ls Documents/', state);
    expect(ls.length).toBeGreaterThan(0);
    expect(ls.every((name) => name.startsWith('Documents/'))).toBe(true);
    expect(completionCandidates('', state)).toEqual([...TERMINAL_COMMANDS]);
    expect(completionCandidates('echo hi', state)).toEqual([]);
  });
});

describe('foundysh neofetch identity', () => {
  it('reports FoundyOS 1.1 Wavecrest', () => {
    const text = runOut(shell(), 'neofetch');
    expect(text).toContain('FoundyOS 1.1');
    expect(text).toContain('Wavecrest');
  });
});
