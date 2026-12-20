import type { FileSystemState } from '../types';
import {
  baseName,
  createFile,
  createFolderAtPath,
  deleteNode,
  ensureFileAtPath,
  findChild,
  getChildren,
  getNodeByPath,
  getNodePath,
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
] as const;

const HELP_TEXT = `FoundyOS Shell — available commands

  help                  Show this help text
  ls [path]             List the contents of a folder
  cd [path]             Change the current folder (no path goes home)
  pwd                   Print the current folder
  mkdir [-p] <name>     Create a folder (-p creates parent folders)
  touch <file>          Create an empty file (or update its timestamp)
  echo <text>           Print text; use > or >> to write to a file
  cat <file>            Print a file's contents
  rm [-rf] <path>       Remove files or, with -r, folders
  rmdir <path>          Remove an empty folder
  tree [path]           Show a folder as a tree
  clear                 Clear the terminal screen
  whoami                Show the current user
  date                  Show the current date and time
  neofetch              Show FoundyOS information

Paths can be absolute (/home/foundy), relative (../Documents) or use ~.
Use the Up and Down arrow keys to browse command history.`;

const NEOFETCH = `        ██████  FoundyOS 1.0 "Glasswave"
      ██      ██  -------------------------
    ██    ██    ██  OS:      FoundyOS (browser edition)
    ██  ██      ██  Shell:   foundysh
    ██    ██    ██  Desktop: Glass
      ██      ██  Theme:   Your choice
        ██████  Files:   Virtual, stored locally

Type "help" to explore the available commands.`;

function ok(state: ShellState, output: TerminalOutput[] = []): CommandResult {
  return { state, output, clear: false };
}

function fail(state: ShellState, text: string): CommandResult {
  return { state, output: [{ kind: 'error', text }], clear: false };
}

/** Split a command line into arguments, keeping quoted text together and separating > / >>. */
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
        // Touch an existing file: bump its modification time.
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

function commandCat(state: ShellState, args: string[]): CommandResult {
  if (args.length === 0) return fail(state, 'cat: missing file operand');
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
    const text = node.content.endsWith('\n') ? node.content.slice(0, -1) : node.content;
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

/**
 * Execute a single shell command. The function is pure with respect to its input:
 * filesystem changes are returned in the resulting state, never mutated in place.
 * User-facing mistakes are returned as terminal output rather than thrown.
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
      return commandCat(state, args);
    case 'rm':
      return commandRm(state, args);
    case 'rmdir':
      return commandRmdir(state, args);
    case 'tree':
      return commandTree(state, args);
    case 'whoami':
      return ok(state, [{ kind: 'output', text: 'foundy' }]);
    case 'date':
      return ok(state, [{ kind: 'output', text: new Date().toString() }]);
    case 'neofetch':
      return ok(state, [{ kind: 'output', text: NEOFETCH }]);
    default:
      return fail(state, `foundysh: command not found: ${command}. Type "help" for a list of commands.`);
  }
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

export { baseName, findChild };
