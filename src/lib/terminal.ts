import type { FileSystemState, FSNode } from '../types';
import {
  FileSystemError,
  baseName,
  copyNode,
  createFile,
  createFolderAtPath,
  deleteNode,
  ensureFileAtPath,
  findChild,
  getChildren,
  getNodeByPath,
  getNodePath,
  moveNode,
  normalizePath,
  parentPath,
  resolveParent,
  resolvePath,
  writeFile,
} from './vfs';

export type TerminalOutputKind = 'output' | 'error' | 'success' | 'system';

export interface TerminalOutput {
  kind: TerminalOutputKind;
  text: string;
}

export interface ShellState {
  fs: FileSystemState;
  cwd: string;
  /** Optional v1.1 shell variables, aliases and history. Older callers can omit them. */
  env?: Record<string, string>;
  aliases?: Record<string, string>;
  history?: string[];
}

export interface CommandResult {
  state: ShellState;
  output: TerminalOutput[];
  clear: boolean;
}

export class TerminalSyntaxError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TerminalSyntaxError';
  }
}

export const TERMINAL_COMMANDS = [
  'help',
  'ls',
  'cd',
  'pwd',
  'mkdir',
  'touch',
  'echo',
  'cat',
  'rm',
  'rmdir',
  'tree',
  'clear',
  'whoami',
  'date',
  'neofetch',
  'cp',
  'mv',
  'find',
  'grep',
  'head',
  'tail',
  'wc',
  'history',
  'alias',
  'unalias',
  'export',
  'env',
] as const;

const HELP_TEXT = `FoundyOS Shell — available commands

  help                  Show this help text
  ls [path]             List the contents of a folder
  cd [path]             Change the current folder (no path goes home)
  pwd                   Print the current folder
  mkdir [-p] <name>     Create a folder (-p creates parent folders)
  touch <file>          Create an empty file (or update its timestamp)
  echo <text>           Print text; use > or >> to write to a file
  cat <file>            Print a file's contents (or copy standard input)
  rm [-rf] <path>       Remove files or, with -r, folders
  rmdir <path>          Remove an empty folder
  tree [path]           Show a folder as a tree
  cp [-r] <src> <dest>  Copy files or folders
  mv <src> <dest>       Move or rename files and folders
  find [path] [-name p] Find files and folders by name
  grep [-in] <pattern> [files...]
                        Search files or piped text for matching lines
  head [-n N] [files...] Show the first N lines (default 10)
  tail [-n N] [files...] Show the last N lines (default 10)
  wc [-lwc] [files...]  Count lines, words and bytes
  history [-c]          Show or clear this session's command history
  alias [name=value]    List or define a command shortcut
  unalias <name>        Remove a command shortcut
  export [NAME=value]   Set or list environment variables
  env                   Print environment variables
  clear                 Clear the terminal screen
  whoami                Show the current user
  date                  Show the current date and time
  neofetch              Show FoundyOS information

Paths can be absolute (/home/foundy), relative (../Documents) or use ~.
Use | to pipe output, for example: cat notes.txt | grep todo | wc -l
Use $NAME to expand variables, such as $HOME or $USER.
Use the Up and Down arrow keys to browse command history.`;

const NEOFETCH = `        ██████  FoundyOS 1.1 "Wavecrest"
      ██      ██  -------------------------
    ██    ██    ██  OS:      FoundyOS (browser edition)
    ██  ██      ██  Shell:   foundysh 1.1
    ██    ██    ██  Desktop: Glass
      ██      ██  Theme:   Your choice
        ██████  Files:   Virtual, stored locally

Type "help" to explore the available commands.`;

const DEFAULT_ENV: Record<string, string> = {
  HOME: '/home/foundy',
  USER: 'foundy',
};

function envFor(state: ShellState): Record<string, string> {
  return { ...DEFAULT_ENV, PWD: state.cwd, ...(state.env ?? {}) };
}

function ok(state: ShellState, output: TerminalOutput[] = []): CommandResult {
  return { state, output, clear: false };
}

function fail(state: ShellState, text: string): CommandResult {
  return { state, output: [{ kind: 'error', text }], clear: false };
}

/** Split a command line into arguments, keeping quoted text together and separating > / >> and |. */
export function tokenize(line: string): string[] {
  const tokens: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;
  let escaping = false;
  let forceToken = false;

  const push = () => {
    if (current.length > 0 || forceToken) {
      tokens.push(current);
      current = '';
      forceToken = false;
    }
  };

  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (escaping) {
      current += char;
      escaping = false;
      continue;
    }
    if (quote) {
      if (char === '\\' && quote === '"') {
        escaping = true;
        continue;
      }
      if (char === quote) {
        quote = null;
        continue;
      }
      current += char;
      continue;
    }
    if (char === '\\') {
      escaping = true;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      forceToken = true;
      continue;
    }
    if (char === '>') {
      push();
      if (line[index + 1] === '>') {
        tokens.push('>>');
        index += 1;
      } else {
        tokens.push('>');
      }
      continue;
    }
    if (char === '|') {
      push();
      tokens.push('|');
      continue;
    }
    if (/\s/.test(char)) {
      push();
      continue;
    }
    current += char;
  }
  if (quote) throw new TerminalSyntaxError(`unexpected EOF while looking for matching ${quote}`);
  if (escaping) current += '\\';
  push();
  return tokens;
}

/** Expand $VAR and ${VAR} references in argument tokens (quotes were already stripped). */
function expandVariables(tokens: string[], env: Record<string, string>): string[] {
  return tokens.map((token) => {
    if (token === '>' || token === '>>' || token === '|') return token;
    return token.replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}|\$([A-Za-z_][A-Za-z0-9_]*)/g, (_match, braced, bare) => {
      const name = String(braced ?? bare);
      return env[name] ?? '';
    });
  });
}

function relativeDisplay(cwd: string, target: string): string {
  if (!target) return cwd;
  return target;
}

function commandCd(state: ShellState, args: string[]): CommandResult {
  if (args.length > 1) return fail(state, 'cd: too many arguments');
  const target = args[0] ?? '~';
  const path = resolvePath(state.cwd, target);
  const node = getNodeByPath(state.fs, path);
  if (!node) return fail(state, `cd: no such file or directory: ${target}`);
  if (node.type !== 'folder') return fail(state, `cd: not a directory: ${target}`);
  return ok({ ...state, cwd: getNodePath(state.fs, node.id) });
}

function commandLs(state: ShellState, args: string[]): CommandResult {
  const flags = args.filter((arg) => arg.startsWith('-')).join('');
  const paths = args.filter((arg) => !arg.startsWith('-'));
  if (paths.length > 1) return fail(state, 'ls: too many arguments (expected one path)');
  const input = paths[0] ?? '.';
  const path = resolvePath(state.cwd, input);
  const node = getNodeByPath(state.fs, path);
  if (!node) return fail(state, `ls: cannot access '${input}': No such file or directory`);
  if (node.type === 'file') return ok(state, [{ kind: 'output', text: node.name }]);
  const showHidden = flags.includes('a');
  const children = getChildren(state.fs, node.id).filter((child) => showHidden || !child.name.startsWith('.'));
  if (children.length === 0) return ok(state);
  const names = children.map((child) => (child.type === 'folder' ? `${child.name}/` : child.name));
  return ok(state, [{ kind: 'output', text: names.join('   ') }]);
}

function commandMkdir(state: ShellState, args: string[]): CommandResult {
  const parents = args.some((arg) => arg.startsWith('-') && arg.includes('p'));
  const targets = args.filter((arg) => !arg.startsWith('-'));
  if (targets.length === 0) return fail(state, 'mkdir: missing operand');
  let nextFs = state.fs;
  const errors: TerminalOutput[] = [];
  for (const target of targets) {
    const absolute = resolvePath(state.cwd, target);
    try {
      nextFs = createFolderAtPath(nextFs, absolute, parents).fs;
    } catch (error) {
      errors.push({
        kind: 'error',
        text: `mkdir: cannot create directory '${target}': ${error instanceof Error ? error.message : 'Unknown error'}`,
      });
    }
  }
  return { state: { ...state, fs: nextFs }, output: errors, clear: false };
}

function commandTouch(state: ShellState, args: string[]): CommandResult {
  if (args.length === 0) return fail(state, 'touch: missing file operand');
  let nextFs = state.fs;
  const errors: TerminalOutput[] = [];
  for (const target of args) {
    try {
      const result = ensureFileAtPath(nextFs, resolvePath(state.cwd, target));
      if (result.fs === nextFs && result.node.type === 'file') {
        const existing = result.node;
        const touched = { ...existing, updatedAt: Date.now() };
        nextFs = { ...nextFs, nodes: { ...nextFs.nodes, [existing.id]: touched } };
      } else {
        nextFs = result.fs;
      }
    } catch (error) {
      errors.push({
        kind: 'error',
        text: `touch: cannot touch '${target}': ${error instanceof Error ? error.message : 'Unknown error'}`,
      });
    }
  }
  return { state: { ...state, fs: nextFs }, output: errors, clear: false };
}

function commandEcho(state: ShellState, args: string[]): CommandResult {
  const operatorIndex = args.findIndex((arg) => arg === '>' || arg === '>>');
  if (operatorIndex === -1) {
    return ok(state, [{ kind: 'output', text: args.join(' ') }]);
  }
  const operator = args[operatorIndex];
  const text = args.slice(0, operatorIndex).join(' ');
  const rest = args.slice(operatorIndex + 1);
  if (rest.length === 0) return fail(state, `echo: syntax error near unexpected token 'newline'`);
  if (rest.length > 1) return fail(state, `echo: syntax error near unexpected token '${rest[1]}'`);
  const target = rest[0];
  const absolute = resolvePath(state.cwd, target);
  try {
    const existing = getNodeByPath(state.fs, absolute);
    if (existing) {
      if (existing.type === 'folder') return fail(state, `echo: ${target}: Is a directory`);
      const content = operator === '>>' ? `${existing.content}${text}\n` : `${text}\n`;
      return ok({ ...state, fs: writeFile(state.fs, existing.id, content) });
    }
    const { parent, name } = resolveParent(state.fs, absolute);
    const created = createFile(state.fs, parent.id, name, `${text}\n`);
    return ok({ ...state, fs: created.fs });
  } catch (error) {
    return fail(state, `echo: ${target}: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

function stripTrailingNewline(text: string): string {
  return text.endsWith('\n') ? text.slice(0, -1) : text;
}

function commandCat(state: ShellState, args: string[], stdin?: string): CommandResult {
  if (args.length === 0) {
    if (stdin !== undefined) return ok(state, [{ kind: 'output', text: stripTrailingNewline(stdin) }]);
    return fail(state, 'cat: missing file operand');
  }
  const outputs: TerminalOutput[] = [];
  for (const target of args) {
    const node = getNodeByPath(state.fs, resolvePath(state.cwd, target));
    if (!node) {
      outputs.push({ kind: 'error', text: `cat: ${target}: No such file or directory` });
      continue;
    }
    if (node.type !== 'file') {
      outputs.push({ kind: 'error', text: `cat: ${target}: Is a directory` });
      continue;
    }
    const text = stripTrailingNewline(node.content);
    outputs.push({ kind: 'output', text });
  }
  return ok(state, outputs);
}

function commandRm(state: ShellState, args: string[]): CommandResult {
  const flags = args.filter((arg) => arg.startsWith('-')).join('');
  const recursive = flags.includes('r');
  const force = flags.includes('f');
  const targets = args.filter((arg) => !arg.startsWith('-'));
  if (targets.length === 0) {
    return force ? ok(state) : fail(state, 'rm: missing operand');
  }
  let nextFs = state.fs;
  const outputs: TerminalOutput[] = [];
  for (const target of targets) {
    const absolute = resolvePath(state.cwd, target);
    const node = getNodeByPath(nextFs, absolute);
    if (!node) {
      if (!force) outputs.push({ kind: 'error', text: `rm: cannot remove '${target}': No such file or directory` });
      continue;
    }
    if (node.id === nextFs.rootId) {
      outputs.push({ kind: 'error', text: `rm: cannot remove '${target}': Permission denied` });
      continue;
    }
    if (node.type === 'folder' && !recursive) {
      outputs.push({ kind: 'error', text: `rm: cannot remove '${target}': Is a directory (use -r)` });
      continue;
    }
    nextFs = deleteNode(nextFs, node.id);
    outputs.push({ kind: 'success', text: `Removed '${target}'` });
  }
  return { state: { ...state, fs: nextFs }, output: outputs, clear: false };
}

function commandRmdir(state: ShellState, args: string[]): CommandResult {
  if (args.length === 0) return fail(state, 'rmdir: missing operand');
  let nextFs = state.fs;
  const outputs: TerminalOutput[] = [];
  for (const target of args) {
    const node = getNodeByPath(nextFs, resolvePath(state.cwd, target));
    if (!node) {
      outputs.push({ kind: 'error', text: `rmdir: failed to remove '${target}': No such file or directory` });
      continue;
    }
    if (node.type !== 'folder') {
      outputs.push({ kind: 'error', text: `rmdir: failed to remove '${target}': Not a directory` });
      continue;
    }
    if (node.id === nextFs.rootId) {
      outputs.push({ kind: 'error', text: `rmdir: failed to remove '${target}': Permission denied` });
      continue;
    }
    if (getChildren(nextFs, node.id).length > 0) {
      outputs.push({ kind: 'error', text: `rmdir: failed to remove '${target}': Directory not empty` });
      continue;
    }
    nextFs = deleteNode(nextFs, node.id);
    outputs.push({ kind: 'success', text: `Removed '${target}'` });
  }
  return { state: { ...state, fs: nextFs }, output: outputs, clear: false };
}

function commandTree(state: ShellState, args: string[]): CommandResult {
  const input = args[0] ?? '.';
  const node = getNodeByPath(state.fs, resolvePath(state.cwd, input));
  if (!node) return fail(state, `tree: ${input}: No such file or directory`);
  if (node.type === 'file') return ok(state, [{ kind: 'output', text: node.name }]);
  const lines: string[] = [relativeDisplay(getNodePath(state.fs, node.id), node.name)];
  const walk = (folderId: string, prefix: string) => {
    const children = getChildren(state.fs, folderId);
    children.forEach((child, index) => {
      const last = index === children.length - 1;
      lines.push(`${prefix}${last ? '└── ' : '├── '}${child.name}${child.type === 'folder' ? '/' : ''}`);
      if (child.type === 'folder') walk(child.id, `${prefix}${last ? '    ' : '│   '}`);
    });
  };
  walk(node.id, '');
  return ok(state, [{ kind: 'output', text: lines.join('\n') }]);
}

/** Resolve the destination for cp/mv: returns either an existing target folder or a new path in its parent. */
function resolveCopyDestination(
  fs: FileSystemState,
  cwd: string,
  destination: string,
  sourceCount: number,
): { folderId: string; name?: string } | null {
  const absolute = resolvePath(cwd, destination);
  const existing = getNodeByPath(fs, absolute);
  if (existing) {
    if (existing.type !== 'folder') return null;
    return { folderId: existing.id };
  }
  if (sourceCount > 1) return null;
  const { parent, name } = resolveParent(fs, absolute);
  return { folderId: parent.id, name };
}

function commandCp(state: ShellState, args: string[]): CommandResult {
  const flags = args.filter((arg) => arg.startsWith('-')).join('');
  const recursive = flags.includes('r') || flags.includes('R');
  const operands = args.filter((arg) => !arg.startsWith('-'));
  if (operands.length < 2) return fail(state, 'cp: missing destination file operand');
  const destination = operands[operands.length - 1];
  const sources = operands.slice(0, -1);
  let nextFs = state.fs;
  const outputs: TerminalOutput[] = [];
  for (const source of sources) {
    const node = getNodeByPath(nextFs, resolvePath(state.cwd, source));
    if (!node) {
      outputs.push({ kind: 'error', text: `cp: cannot stat '${source}': No such file or directory` });
      continue;
    }
    if (node.type === 'folder' && !recursive) {
      outputs.push({ kind: 'error', text: `cp: -r not specified; omitting directory '${source}'` });
      continue;
    }
    try {
      const target = resolveCopyDestination(nextFs, state.cwd, destination, sources.length);
      if (!target) throw new FileSystemError('Not a directory');
      nextFs = copyNode(nextFs, node.id, target.folderId, target.name ? { name: target.name } : {}).fs;
      outputs.push({ kind: 'success', text: `Copied '${source}'` });
    } catch (error) {
      outputs.push({ kind: 'error', text: `cp: cannot copy '${source}': ${error instanceof Error ? error.message : 'Unknown error'}` });
    }
  }
  return { state: { ...state, fs: nextFs }, output: outputs, clear: false };
}

function commandMv(state: ShellState, args: string[]): CommandResult {
  const operands = args.filter((arg) => !arg.startsWith('-'));
  if (operands.length < 2) return fail(state, 'mv: missing destination file operand');
  const destination = operands[operands.length - 1];
  const sources = operands.slice(0, -1);
  let nextFs = state.fs;
  const outputs: TerminalOutput[] = [];
  for (const source of sources) {
    const node = getNodeByPath(nextFs, resolvePath(state.cwd, source));
    if (!node) {
      outputs.push({ kind: 'error', text: `mv: cannot stat '${source}': No such file or directory` });
      continue;
    }
    if (node.id === nextFs.rootId) {
      outputs.push({ kind: 'error', text: `mv: cannot move '${source}': Permission denied` });
      continue;
    }
    try {
      const target = resolveCopyDestination(nextFs, state.cwd, destination, sources.length);
      if (!target) throw new FileSystemError('Not a directory');
      nextFs = moveNode(nextFs, node.id, target.folderId, target.name);
      outputs.push({ kind: 'success', text: `Moved '${source}'` });
    } catch (error) {
      outputs.push({ kind: 'error', text: `mv: cannot move '${source}': ${error instanceof Error ? error.message : 'Unknown error'}` });
    }
  }
  return { state: { ...state, fs: nextFs }, output: outputs, clear: false };
}

function readFileTexts(state: ShellState, files: string[]): { texts: Array<{ name: string; content: string }> ; errors: TerminalOutput[] } {
  const texts: Array<{ name: string; content: string }> = [];
  const errors: TerminalOutput[] = [];
  for (const target of files) {
    const node = getNodeByPath(state.fs, resolvePath(state.cwd, target));
    if (!node) {
      errors.push({ kind: 'error', text: `${target}: No such file or directory` });
      continue;
    }
    if (node.type !== 'file') {
      errors.push({ kind: 'error', text: `${target}: Is a directory` });
      continue;
    }
    texts.push({ name: target, content: node.content });
  }
  return { texts, errors };
}

function splitInput(stdin: string | undefined, content: string): string[] {
  const source = stripTrailingNewline(content);
  if (stdin !== undefined && source === '') return stdin.split('\n');
  return source === '' ? [] : source.split('\n');
}

function commandFind(state: ShellState, args: string[]): CommandResult {
  let start = '.';
  let pattern = '';
  let nameMode = false;
  const rest = [...args];
  if (rest[0] && !rest[0].startsWith('-')) start = rest.shift() as string;
  while (rest.length > 0) {
    const token = rest.shift() as string;
    if (token === '-name' || token === '-iname') {
      pattern = rest.shift() ?? '';
      nameMode = true;
    } else if (!pattern) {
      pattern = token;
    }
  }
  const node = getNodeByPath(state.fs, resolvePath(state.cwd, start));
  if (!node) return fail(state, `find: '${start}': No such file or directory`);
  const regex = nameMode
    ? new RegExp(`^${pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`, nameMode && pattern === pattern.toLowerCase() ? 'i' : '')
    : null;
  const matches = (candidate: FSNode) =>
    !pattern || (regex ? regex.test(candidate.name) : candidate.name.toLowerCase().includes(pattern.toLowerCase()));
  const results: string[] = [];
  const visit = (current: FSNode) => {
    if (matches(current)) results.push(getNodePath(state.fs, current.id));
    if (current.type === 'folder') {
      for (const child of getChildren(state.fs, current.id)) visit(child);
    }
  };
  visit(node);
  return ok(state, results.length > 0 ? [{ kind: 'output', text: results.join('\n') }] : []);
}

function commandGrep(state: ShellState, args: string[], stdin?: string): CommandResult {
  const flags = args.filter((arg) => arg.startsWith('-')).join('');
  const operands = args.filter((arg) => !arg.startsWith('-'));
  if (operands.length === 0) return fail(state, 'grep: missing pattern');
  const [pattern, ...files] = operands;
  const ignoreCase = flags.includes('i');
  const numbered = flags.includes('n');
  let matcher: (line: string) => boolean;
  try {
    const regex = new RegExp(pattern, ignoreCase ? 'i' : '');
    matcher = (line) => regex.test(line);
  } catch {
    matcher = (line) => (ignoreCase ? line.toLowerCase().includes(pattern.toLowerCase()) : line.includes(pattern));
  }
  const sources: Array<{ name: string; content: string }> = [];
  if (files.length === 0) {
    if (stdin === undefined) return fail(state, 'grep: missing file operand (or pipe text into grep)');
    sources.push({ name: '', content: stripTrailingNewline(stdin) });
  } else {
    const { texts, errors } = readFileTexts(state, files);
    if (errors.length > 0) {
      return { state, output: errors.map((entry) => ({ ...entry, text: `grep: ${entry.text}` })), clear: false };
    }
    sources.push(...texts);
  }
  const outputs: TerminalOutput[] = [];
  for (const source of sources) {
    const lines = source.content === '' ? [] : stripTrailingNewline(source.content).split('\n');
    lines.forEach((line, index) => {
      if (!matcher(line)) return;
      const prefix = files.length > 1 ? `${source.name}:` : '';
      outputs.push({ kind: 'output', text: `${prefix}${numbered ? `${index + 1}:` : ''}${line}` });
    });
  }
  return ok(state, outputs);
}

function parseCount(args: string[]): { count: number; files: string[] } {
  const files: string[] = [];
  let count = 10;
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '-n') {
      const parsed = Number.parseInt(args[index + 1] ?? '', 10);
      if (Number.isFinite(parsed) && parsed >= 0) {
        count = parsed;
        index += 1;
      }
    } else if (/^-\d+$/.test(arg)) {
      count = Number.parseInt(arg.slice(1), 10);
    } else if (!arg.startsWith('-')) {
      files.push(arg);
    }
  }
  return { count, files };
}

function commandHeadTail(state: ShellState, args: string[], stdin: string | undefined, tail: boolean): CommandResult {
  const { count, files } = parseCount(args);
  const sources: Array<{ name: string; content: string }> = [];
  if (files.length === 0) {
    if (stdin === undefined) return fail(state, `${tail ? 'tail' : 'head'}: missing file operand`);
    sources.push({ name: '', content: stripTrailingNewline(stdin) });
  } else {
    const { texts, errors } = readFileTexts(state, files);
    if (errors.length > 0) {
      return { state, output: errors.map((entry) => ({ ...entry, text: `${tail ? 'tail' : 'head'}: ${entry.text}` })), clear: false };
    }
    sources.push(...texts);
  }
  const outputs: TerminalOutput[] = [];
  for (const source of sources) {
    const lines = source.content === '' ? [] : stripTrailingNewline(source.content).split('\n');
    const slice = tail ? lines.slice(Math.max(0, lines.length - count)) : lines.slice(0, count);
    const prefix = files.length > 1 ? `==> ${source.name} <==` : '';
    if (prefix) outputs.push({ kind: 'output', text: prefix });
    outputs.push({ kind: 'output', text: slice.join('\n') });
  }
  return ok(state, outputs);
}

function commandWc(state: ShellState, args: string[], stdin?: string): CommandResult {
  const flags = args.filter((arg) => arg.startsWith('-')).join('');
  const files = args.filter((arg) => !arg.startsWith('-'));
  const sources: Array<{ name: string; content: string }> = [];
  if (files.length === 0) {
    if (stdin === undefined) return fail(state, 'wc: missing file operand');
    sources.push({ name: '', content: stdin });
  } else {
    const { texts, errors } = readFileTexts(state, files);
    if (errors.length > 0) {
      return { state, output: errors.map((entry) => ({ ...entry, text: `wc: ${entry.text}` })), clear: false };
    }
    sources.push(...texts);
  }
  const showLines = flags.includes('l');
  const showWords = flags.includes('w');
  const showBytes = flags.includes('c');
  const anyFlag = showLines || showWords || showBytes;
  const outputs: TerminalOutput[] = [];
  for (const source of sources) {
    const text = stripTrailingNewline(source.content);
    const lines = text === '' ? 0 : text.split('\n').length;
    const words = text.trim() === '' ? 0 : text.trim().split(/\s+/).length;
    const bytes = new Blob([source.content]).size;
    const parts: string[] = [];
    if (anyFlag) {
      if (showLines) parts.push(String(lines));
      if (showWords) parts.push(String(words));
      if (showBytes) parts.push(String(bytes));
    } else {
      parts.push(String(lines), String(words), String(bytes));
    }
    if (source.name) parts.push(source.name);
    outputs.push({ kind: 'output', text: parts.join(' ') });
  }
  return ok(state, outputs);
}

function commandAlias(state: ShellState, args: string[]): CommandResult {
  const aliases = { ...(state.aliases ?? {}) };
  if (args.length === 0) {
    const entries = Object.entries(aliases).sort(([a], [b]) => a.localeCompare(b));
    if (entries.length === 0) return ok(state, [{ kind: 'output', text: 'No aliases defined.' }]);
    return ok(state, entries.map(([name, value]) => ({ kind: 'output' as const, text: `${name}='${value}'` })));
  }
  const outputs: TerminalOutput[] = [];
  for (const arg of args) {
    const eq = arg.indexOf('=');
    if (eq <= 0) {
      const existing = aliases[arg];
      outputs.push(
        existing
          ? { kind: 'output', text: `${arg}='${existing}'` }
          : { kind: 'error', text: `alias: ${arg}: not found` },
      );
      continue;
    }
    const name = arg.slice(0, eq).trim();
    const value = arg.slice(eq + 1).trim();
    if (!/^[A-Za-z_][\w-]*$/.test(name) || !value) {
      outputs.push({ kind: 'error', text: `alias: invalid alias '${arg}'` });
      continue;
    }
    aliases[name] = value;
  }
  return ok({ ...state, aliases }, outputs);
}

function commandUnalias(state: ShellState, args: string[]): CommandResult {
  if (args.length === 0) return fail(state, 'unalias: missing alias name');
  const aliases = { ...(state.aliases ?? {}) };
  const outputs: TerminalOutput[] = [];
  for (const name of args) {
    if (name in aliases) delete aliases[name];
    else outputs.push({ kind: 'error', text: `unalias: ${name}: not found` });
  }
  return ok({ ...state, aliases }, outputs);
}

function commandExport(state: ShellState, args: string[]): CommandResult {
  const env = { ...envFor(state), ...(state.env ?? {}) };
  if (args.length === 0) {
    return ok(state, Object.entries(env).sort(([a], [b]) => a.localeCompare(b)).map(([name, value]) => ({ kind: 'output' as const, text: `${name}=${value}` })));
  }
  const outputs: TerminalOutput[] = [];
  for (const arg of args) {
    const eq = arg.indexOf('=');
    if (eq <= 0) {
      outputs.push(
        env[arg] !== undefined
          ? { kind: 'output', text: `${arg}=${env[arg]}` }
          : { kind: 'error', text: `export: ${arg}: not set` },
      );
      continue;
    }
    const name = arg.slice(0, eq).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
      outputs.push({ kind: 'error', text: `export: '${name}': not a valid identifier` });
      continue;
    }
    env[name] = arg.slice(eq + 1);
  }
  return ok({ ...state, env }, outputs);
}

function commandHistory(state: ShellState, args: string[]): CommandResult {
  if (args[0] === '-c') return ok({ ...state, history: [] });
  const history = state.history ?? [];
  if (history.length === 0) return ok(state, [{ kind: 'output', text: 'No commands in history.' }]);
  return ok(state, history.map((entry, index) => ({ kind: 'output' as const, text: `${String(index + 1).padStart(4)}  ${entry}` })));
}

function executeSingle(state: ShellState, rawTokens: string[], stdin?: string, depth = 0): CommandResult {
  const tokens = expandVariables(rawTokens, envFor(state));
  if (tokens.length === 0) return ok(state);
  const [command, ...args] = tokens;
  switch (command) {
    case 'help':
      return ok(state, [{ kind: 'output', text: HELP_TEXT }]);
    case 'clear':
      return { state, output: [], clear: true };
    case 'pwd':
      return ok(state, [{ kind: 'output', text: state.cwd }]);
    case 'cd':
      return commandCd(state, args);
    case 'ls':
      return commandLs(state, args);
    case 'mkdir':
      return commandMkdir(state, args);
    case 'touch':
      return commandTouch(state, args);
    case 'echo':
      return commandEcho(state, args);
    case 'cat':
      return commandCat(state, args, stdin);
    case 'rm':
      return commandRm(state, args);
    case 'rmdir':
      return commandRmdir(state, args);
    case 'tree':
      return commandTree(state, args);
    case 'cp':
      return commandCp(state, args);
    case 'mv':
      return commandMv(state, args);
    case 'find':
      return commandFind(state, args);
    case 'grep':
      return commandGrep(state, args, stdin);
    case 'head':
      return commandHeadTail(state, args, stdin, false);
    case 'tail':
      return commandHeadTail(state, args, stdin, true);
    case 'wc':
      return commandWc(state, args, stdin);
    case 'history':
      return commandHistory(state, args);
    case 'alias':
      return commandAlias(state, args);
    case 'unalias':
      return commandUnalias(state, args);
    case 'export':
      return commandExport(state, args);
    case 'env': {
      const env = { ...envFor(state), ...(state.env ?? {}) };
      return ok(state, Object.entries(env).sort(([a], [b]) => a.localeCompare(b)).map(([name, value]) => ({ kind: 'output' as const, text: `${name}=${value}` })));
    }
    case 'whoami':
      return ok(state, [{ kind: 'output', text: 'foundy' }]);
    case 'date':
      return ok(state, [{ kind: 'output', text: new Date().toString() }]);
    case 'neofetch':
      return ok(state, [{ kind: 'output', text: NEOFETCH }]);
    default: {
      const alias = state.aliases?.[command];
      if (alias && depth < 8) {
        let aliasTokens: string[];
        try {
          aliasTokens = tokenize(alias);
        } catch {
          return fail(state, `foundysh: alias '${command}' has a syntax error`);
        }
        return executeSingle(state, [...aliasTokens, ...args], stdin, depth + 1);
      }
      return fail(state, `foundysh: command not found: ${command}. Type "help" for a list of commands.`);
    }
  }
}

/**
 * Execute a shell command line. The function is pure with respect to its input:
 * filesystem changes are returned in the resulting state, never mutated in place.
 * Supports pipelines (|), variables ($NAME), aliases and redirection.
 */
export function executeCommand(input: string, state: ShellState): CommandResult {
  const trimmed = input.trim();
  if (!trimmed) return ok(state);
  let tokens: string[];
  try {
    tokens = tokenize(trimmed);
  } catch (error) {
    return fail(state, `foundysh: ${error instanceof Error ? error.message : 'syntax error'}`);
  }
  if (tokens.length === 0) return ok(state);

  const segments: string[][] = [];
  let current: string[] = [];
  for (const token of tokens) {
    if (token === '|') {
      if (current.length === 0) return fail(state, "foundysh: syntax error near unexpected token '|'");
      segments.push(current);
      current = [];
    } else {
      current.push(token);
    }
  }
  if (current.length === 0) return fail(state, "foundysh: syntax error near unexpected token '|'");
  segments.push(current);
  if (segments.length === 1) return executeSingle(state, segments[0]);

  let nextState = state;
  let stdin: string | undefined;
  const collected: TerminalOutput[] = [];
  for (let index = 0; index < segments.length; index += 1) {
    const result = executeSingle(nextState, segments[index], stdin);
    nextState = result.state;
    if (result.clear) return { state: nextState, output: collected, clear: true };
    const errors = result.output.filter((entry) => entry.kind === 'error');
    if (errors.length > 0) return { state: nextState, output: [...collected, ...errors], clear: false };
    const stdout = result.output.map((entry) => entry.text).join('\n');
    if (index < segments.length - 1) {
      stdin = stdout;
    } else {
      // The final stage's output (including success messages) is shown; pipe text becomes the result.
      collected.push(...result.output);
    }
  }
  return { state: nextState, output: collected, clear: false };
}

/** Find the deepest existing folder for a path, falling back to home. */
export function existingFolderPath(fs: FileSystemState, path: string | undefined): string {
  if (!path) return '/home/foundy';
  const node = getNodeByPath(fs, resolvePath('/', path));
  if (node && node.type === 'folder') return getNodePath(fs, node.id);
  return '/home/foundy';
}

/** Used by command completion hints and tests. */
export function childNamesFor(fs: FileSystemState, folderPath: string): string[] {
  const node = getNodeByPath(fs, folderPath);
  if (!node || node.type !== 'folder') return [];
  return getChildren(fs, node.id).map((child) => (child.type === 'folder' ? `${child.name}/` : child.name));
}

/** Return completion candidates for the token currently under the cursor. */
export function completionCandidates(input: string, state: ShellState): string[] {
  const trimmedEnd = input.trimStart();
  if (!trimmedEnd) return [...TERMINAL_COMMANDS];
  const endsWithSpace = /\s$/.test(input);
  const parts = trimmedEnd.split(/\s+/);
  const aliasNames = Object.keys(state.aliases ?? {});
  if (parts.length === 1 && !endsWithSpace) {
    return [...TERMINAL_COMMANDS, ...aliasNames].filter((command) => command.startsWith(parts[0]));
  }
  const current = endsWithSpace ? '' : parts[parts.length - 1];
  const base = (endsWithSpace ? parts : parts.slice(0, -1)).slice(-1)[0] ?? '';
  if (base === 'cd' || base === 'ls' || base === 'cat' || base === 'cp' || base === 'mv' || base === 'head' || base === 'tail' || base === 'grep' || base === 'find') {
    if (endsWithSpace) return childNamesFor(state.fs, state.cwd);
    const slash = current.lastIndexOf('/');
    const dir = slash >= 0 ? resolvePath(state.cwd, current.slice(0, slash + 1) || '.') : state.cwd;
    const fragment = slash >= 0 ? current.slice(slash + 1) : current;
    return childNamesFor(state.fs, dir)
      .filter((name) => name.toLowerCase().startsWith(fragment.toLowerCase()))
      .map((name) => (slash >= 0 ? `${current.slice(0, slash + 1)}${name}` : name));
  }
  if (base === 'alias' || base === 'unalias') return aliasNames.filter((name) => name.startsWith(current));
  if (base === 'export') return Object.keys(envFor(state)).filter((name) => name.startsWith(current));
  return [];
}

export { baseName, findChild, normalizePath, parentPath };
