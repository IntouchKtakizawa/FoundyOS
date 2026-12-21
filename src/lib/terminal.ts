import type { FileSystemState, FSNode, Settings, ThemeMode } from '../types';
import {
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
  getTrashedNodes,
  moveNode,
  nodeByteSize,
  resolveParent,
  resolvePath,
  writeFile,
} from './vfs';
import { FOUNDYOS_CODENAME, FOUNDYOS_VERSION, SHELL_NAME, SHELL_VERSION } from './version';

export type TerminalOutputKind = 'output' | 'error' | 'success' | 'system';

export interface TerminalOutput {
  kind: TerminalOutputKind;
  text: string;
}

export interface ShellEnv {
  /** Browser-reported viewport, for example "1440×900". */
  viewport?: string;
  /** Whether the browser reports an online connection. */
  online?: boolean;
}

export interface ShellState {
  fs: FileSystemState;
  cwd: string;
  /** Current theme, used by the `theme` command. */
  theme?: ThemeMode;
  /** Recent commands, used by the `history` command. */
  history?: string[];
  /** Extra read-only environment values reported by the host shell. */
  env?: ShellEnv;
}

export interface CommandResult {
  state: ShellState;
  output: TerminalOutput[];
  clear: boolean;
  /** Present when the command changes a persisted setting (e.g. `theme`). */
  settingsPatch?: Partial<Settings>;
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
  'cp',
  'mv',
  'rm',
  'rmdir',
  'tree',
  'grep',
  'find',
  'head',
  'tail',
  'wc',
  'history',
  'clear',
  'whoami',
  'date',
  'sysinfo',
  'neofetch',
  'theme',
] as const;

const THEME_NAMES: ThemeMode[] = ['dark', 'light', 'system'];

const HELP_TEXT = `FoundyOS Shell ${SHELL_VERSION} — available commands

  help                    Show this help text
  ls [path]               List the contents of a folder
  cd [path]               Change the current folder (no path goes home)
  pwd                     Print the current folder
  mkdir [-p] <name>       Create a folder (-p creates parent folders)
  touch <file>            Create an empty file (or update its timestamp)
  echo <text>             Print text; use > or >> to write to a file
  cat <file>              Print a file's contents
  cp [-r] <src> <dest>    Copy files, or folders with -r, into a folder or new name
  mv <src> <dest>         Move or rename files and folders
  rm [-rf] <path>         Permanently remove files or, with -r, folders
  rmdir <path>            Remove an empty folder
  tree [path]             Show a folder as a tree
  grep [-in] <p> <file>   Print lines that contain <p> (-i ignores case, -n shows line numbers)
  find [path] [pattern]   List matching paths below a folder (supports * and ? in pattern)
  head [-n N] <file>      Print the first N lines (default 10)
  tail [-n N] <file>      Print the last N lines (default 10)
  wc <file>               Count lines, words and bytes in a file
  history                 Show recent commands
  clear                   Clear the terminal screen
  whoami                  Show the current user
  date                    Show the current date and time
  sysinfo                 Show FoundyOS system information
  neofetch                Show FoundyOS information
  theme [dark|light|system]  Show or change the desktop theme

Paths can be absolute (/home/foundy), relative (../Documents) or use ~.
Use the Up and Down arrow keys to browse command history, and Tab to complete
commands and paths. Everything runs inside the virtual FoundyOS environment.`;

function neofetchText(theme?: ThemeMode): string {
  return `        ██████  FoundyOS ${FOUNDYOS_VERSION} "${FOUNDYOS_CODENAME}"
      ██      ██  -------------------------
    ██    ██    ██  OS:      FoundyOS (browser edition)
    ██  ██      ██  Shell:   ${SHELL_NAME}
    ██    ██    ██  Desktop: Glass
      ██      ██  Theme:   ${theme ?? 'dark'}
        ██████  Files:   Virtual, stored locally

Type "help" to explore the available commands.`;
}

function ok(state: ShellState, output: TerminalOutput[] = []): CommandResult {
  return { state, output, clear: false };
}

function fail(state: ShellState, text: string): CommandResult {
  return { state, output: [{ kind: 'error', text }], clear: false };
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'Unknown error';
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

/** Lines of a file without the trailing newline, or [] for an empty file. */
function fileLines(content: string): string[] {
  if (content === '') return [];
  const trimmed = content.endsWith('\n') ? content.slice(0, -1) : content;
  return trimmed.split('\n');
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
        text: `mkdir: cannot create directory '${target}': ${messageOf(error)}`,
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
        text: `touch: cannot touch '${target}': ${messageOf(error)}`,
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
    return fail(state, `echo: ${target}: ${messageOf(error)}`);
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

function commandCp(state: ShellState, args: string[]): CommandResult {
  const recursive = args.some((arg) => arg.startsWith('-') && arg.includes('r'));
  const targets = args.filter((arg) => !arg.startsWith('-'));
  if (targets.length < 2) return fail(state, 'cp: missing destination file operand');
  const destInput = targets[targets.length - 1];
  const sources = targets.slice(0, -1);
  const destPath = resolvePath(state.cwd, destInput);
  const destNode = getNodeByPath(state.fs, destPath);
  if (!destNode && sources.length > 1) {
    return fail(state, `cp: target '${destInput}' is not a directory`);
  }
  let nextFs = state.fs;
  const outputs: TerminalOutput[] = [];
  for (const source of sources) {
    const sourceNode = getNodeByPath(nextFs, resolvePath(state.cwd, source));
    if (!sourceNode) {
      outputs.push({ kind: 'error', text: `cp: cannot stat '${source}': No such file or directory` });
      continue;
    }
    if (sourceNode.type === 'folder' && !recursive) {
      outputs.push({ kind: 'error', text: `cp: -r not specified; omitting directory '${source}'` });
      continue;
    }
    try {
      if (destNode?.type === 'folder') {
        nextFs = copyNode(nextFs, sourceNode.id, destNode.id).fs;
        outputs.push({ kind: 'success', text: `Copied '${source}' to '${destInput}'` });
      } else if (destNode) {
        outputs.push({ kind: 'error', text: `cp: cannot create regular file '${destInput}': File exists` });
      } else {
        const { parent, name } = resolveParent(nextFs, destPath);
        nextFs = copyNode(nextFs, sourceNode.id, parent.id, { name }).fs;
        outputs.push({ kind: 'success', text: `Copied '${source}' to '${destInput}'` });
      }
    } catch (error) {
      outputs.push({ kind: 'error', text: `cp: cannot copy '${source}': ${messageOf(error)}` });
    }
  }
  return { state: { ...state, fs: nextFs }, output: outputs, clear: false };
}

function commandMv(state: ShellState, args: string[]): CommandResult {
  const targets = args.filter((arg) => !arg.startsWith('-'));
  const flags = args.filter((arg) => arg.startsWith('-'));
  if (flags.length > 0) return fail(state, `mv: invalid option: ${flags[0]}`);
  if (targets.length < 2) return fail(state, 'mv: missing destination file operand');
  const destInput = targets[targets.length - 1];
  const sources = targets.slice(0, -1);
  const destPath = resolvePath(state.cwd, destInput);
  const destNode = getNodeByPath(state.fs, destPath);
  if (!destNode && sources.length > 1) {
    return fail(state, `mv: target '${destInput}' is not a directory`);
  }
  let nextFs = state.fs;
  const outputs: TerminalOutput[] = [];
  for (const source of sources) {
    const sourceNode = getNodeByPath(nextFs, resolvePath(state.cwd, source));
    if (!sourceNode) {
      outputs.push({ kind: 'error', text: `mv: cannot stat '${source}': No such file or directory` });
      continue;
    }
    try {
      if (destNode?.type === 'folder') {
        nextFs = moveNode(nextFs, sourceNode.id, destNode.id).fs;
        outputs.push({ kind: 'success', text: `Moved '${source}' to '${destInput}'` });
      } else if (destNode) {
        outputs.push({ kind: 'error', text: `mv: cannot move '${source}' to '${destInput}': File exists` });
      } else {
        const { parent, name } = resolveParent(nextFs, destPath);
        nextFs = moveNode(nextFs, sourceNode.id, parent.id, { name }).fs;
        outputs.push({ kind: 'success', text: `Moved '${source}' to '${destInput}'` });
      }
    } catch (error) {
      outputs.push({ kind: 'error', text: `mv: cannot move '${source}': ${messageOf(error)}` });
    }
  }
  return { state: { ...state, fs: nextFs }, output: outputs, clear: false };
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

function commandGrep(state: ShellState, args: string[]): CommandResult {
  const flags = args.filter((arg) => arg.startsWith('-')).join('');
  const ignoreCase = flags.includes('i');
  const showNumbers = flags.includes('n');
  const rest = args.filter((arg) => !arg.startsWith('-'));
  if (rest.length < 2) return fail(state, 'grep: usage: grep [-in] <pattern> <file...>');
  const [pattern, ...files] = rest;
  if (!pattern) return fail(state, 'grep: empty pattern');
  const needle = ignoreCase ? pattern.toLowerCase() : pattern;
  const outputs: TerminalOutput[] = [];
  for (const target of files) {
    const node = getNodeByPath(state.fs, resolvePath(state.cwd, target));
    if (!node) {
      outputs.push({ kind: 'error', text: `grep: ${target}: No such file or directory` });
      continue;
    }
    if (node.type !== 'file') {
      outputs.push({ kind: 'error', text: `grep: ${target}: Is a directory` });
      continue;
    }
    fileLines(node.content).forEach((line, index) => {
      const hay = ignoreCase ? line.toLowerCase() : line;
      if (!hay.includes(needle)) return;
      const prefix = files.length > 1 ? `${target}:` : '';
      outputs.push({
        kind: 'output',
        text: `${prefix}${showNumbers ? `${index + 1}:` : ''}${line}`,
      });
    });
  }
  return ok(state, outputs);
}

function wildcardTest(pattern: string, name: string): boolean {
  if (!pattern.includes('*') && !pattern.includes('?')) return name.includes(pattern);
  const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
  return new RegExp(`^${escaped}$`).test(name);
}

function commandFind(state: ShellState, args: string[]): CommandResult {
  let pathArg = '.';
  let hasPath = false;
  let pattern: string | null = null;
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '-name') {
      pattern = args[index + 1] ?? null;
      index += 1;
      if (!pattern) return fail(state, "find: missing argument to '-name'");
      continue;
    }
    if (arg.startsWith('-')) return fail(state, `find: unknown option: ${arg}`);
    if (!hasPath) {
      pathArg = arg;
      hasPath = true;
    } else if (pattern === null) {
      pattern = arg;
    } else {
      return fail(state, `find: unexpected argument: ${arg}`);
    }
  }
  const node = getNodeByPath(state.fs, resolvePath(state.cwd, pathArg));
  if (!node) return fail(state, `find: '${pathArg}': No such file or directory`);
  const basePath = getNodePath(state.fs, node.id);
  const matches = (name: string) => (pattern === null ? true : wildcardTest(pattern.toLowerCase(), name.toLowerCase()));
  if (node.type === 'file') {
    return matches(node.name) ? ok(state, [{ kind: 'output', text: basePath }]) : ok(state);
  }
  const results: string[] = [];
  if (pattern === null) results.push(basePath);
  const walk = (folder: FSNode, currentPath: string) => {
    for (const child of getChildren(state.fs, folder.id)) {
      const childPath = currentPath === '/' ? `/${child.name}` : `${currentPath}/${child.name}`;
      if (matches(child.name)) results.push(childPath);
      if (child.type === 'folder') walk(child, childPath);
    }
  };
  walk(node, basePath);
  if (results.length === 0) return ok(state);
  return ok(state, [{ kind: 'output', text: results.join('\n') }]);
}

function sliceFileLines(state: ShellState, args: string[], which: 'head' | 'tail'): CommandResult {
  let count = 10;
  const targets: string[] = [];
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '-n') {
      const raw = args[index + 1];
      const parsed = Number(raw);
      if (raw === undefined || !Number.isInteger(parsed) || parsed < 0) {
        return fail(state, `${which}: invalid number of lines: '${raw ?? ''}'`);
      }
      count = parsed;
      index += 1;
      continue;
    }
    if (/^-\d+$/.test(arg)) {
      count = Number(arg.slice(1));
      continue;
    }
    if (arg.startsWith('-')) return fail(state, `${which}: invalid option: ${arg}`);
    targets.push(arg);
  }
  if (targets.length === 0) return fail(state, `${which}: missing file operand`);
  const outputs: TerminalOutput[] = [];
  for (const target of targets) {
    const node = getNodeByPath(state.fs, resolvePath(state.cwd, target));
    if (!node) {
      outputs.push({ kind: 'error', text: `${which}: cannot open '${target}' for reading: No such file or directory` });
      continue;
    }
    if (node.type !== 'file') {
      outputs.push({ kind: 'error', text: `${which}: cannot open '${target}' for reading: Is a directory` });
      continue;
    }
    const lines = fileLines(node.content);
    const selected = count === 0 ? [] : which === 'head' ? lines.slice(0, count) : lines.slice(-count);
    if (selected.length > 0) outputs.push({ kind: 'output', text: selected.join('\n') });
  }
  return ok(state, outputs);
}

function commandWc(state: ShellState, args: string[]): CommandResult {
  const targets = args.filter((arg) => !arg.startsWith('-'));
  if (targets.length === 0) return fail(state, 'wc: missing file operand');
  const outputs: TerminalOutput[] = [];
  let totalLines = 0;
  let totalWords = 0;
  let totalBytes = 0;
  let counted = 0;
  for (const target of targets) {
    const node = getNodeByPath(state.fs, resolvePath(state.cwd, target));
    if (!node) {
      outputs.push({ kind: 'error', text: `wc: ${target}: No such file or directory` });
      continue;
    }
    if (node.type !== 'file') {
      outputs.push({ kind: 'error', text: `wc: ${target}: Is a directory` });
      continue;
    }
    const lines = fileLines(node.content).length;
    const words = node.content.trim() ? node.content.trim().split(/\s+/).length : 0;
    const bytes = nodeByteSize(node);
    totalLines += lines;
    totalWords += words;
    totalBytes += bytes;
    counted += 1;
    outputs.push({ kind: 'output', text: `${lines} ${words} ${bytes} ${target}` });
  }
  if (counted > 1) {
    outputs.push({ kind: 'output', text: `${totalLines} ${totalWords} ${totalBytes} total` });
  }
  return ok(state, outputs);
}

function commandHistory(state: ShellState): CommandResult {
  const history = state.history ?? [];
  if (history.length === 0) return ok(state, [{ kind: 'output', text: 'No commands in history yet.' }]);
  const start = Math.max(0, history.length - 100);
  const lines = history.slice(start).map((entry, index) => `${String(start + index + 1).padStart(4)}  ${entry}`);
  return ok(state, [{ kind: 'output', text: lines.join('\n') }]);
}

function commandSysinfo(state: ShellState): CommandResult {
  const nodes = Object.values(state.fs.nodes);
  let files = 0;
  let folders = 0;
  for (const node of nodes) {
    const trashed = node.trashedAt !== undefined || (node.parentId ? Boolean(state.fs.nodes[node.parentId]?.trashedAt) : false);
    if (trashed) continue;
    if (node.type === 'file') files += 1;
    else if (node.id !== state.fs.rootId) folders += 1;
  }
  const trashed = getTrashedNodes(state.fs).length;
  const kb = Math.round((nodes.reduce((sum, node) => sum + (node.type === 'file' ? nodeByteSize(node) : 0), 0) / 1024) * 10) / 10;
  const lines = [
    `FoundyOS ${FOUNDYOS_VERSION} "${FOUNDYOS_CODENAME}" (browser edition)`,
    `Shell: ${SHELL_NAME} ${SHELL_VERSION} · virtual environment`,
    `Files: ${files} · Folders: ${folders} · In Trash: ${trashed}`,
    `Virtual file contents: ${kb} KB`,
    `Theme: ${state.theme ?? 'dark'}`,
  ];
  if (state.env?.viewport) lines.push(`Viewport: ${state.env.viewport} (browser-reported)`);
  if (typeof state.env?.online === 'boolean') lines.push(`Network: ${state.env.online ? 'online' : 'offline'} (browser-reported)`);
  lines.push('FoundyOS runs in a browser tab and does not control your real device.');
  return ok(state, [{ kind: 'output', text: lines.join('\n') }]);
}

function commandTheme(state: ShellState, args: string[]): CommandResult {
  if (args.length === 0) {
    return ok(state, [
      {
        kind: 'output',
        text: `Current theme: ${state.theme ?? 'dark'}\nUsage: theme <dark|light|system>`,
      },
    ]);
  }
  if (args.length > 1) return fail(state, 'theme: too many arguments');
  const next = args[0].toLowerCase();
  if (!THEME_NAMES.includes(next as ThemeMode)) {
    return fail(state, `theme: unknown theme '${args[0]}'. Use dark, light or system.`);
  }
  return {
    state,
    output: [{ kind: 'success', text: `Theme set to ${next}.` }],
    clear: false,
    settingsPatch: { theme: next as ThemeMode },
  };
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
    case 'cp':
      return commandCp(state, args);
    case 'mv':
      return commandMv(state, args);
    case 'rm':
      return commandRm(state, args);
    case 'rmdir':
      return commandRmdir(state, args);
    case 'tree':
      return commandTree(state, args);
    case 'grep':
      return commandGrep(state, args);
    case 'find':
      return commandFind(state, args);
    case 'head':
      return sliceFileLines(state, args, 'head');
    case 'tail':
      return sliceFileLines(state, args, 'tail');
    case 'wc':
      return commandWc(state, args);
    case 'history':
      return commandHistory(state);
    case 'sysinfo':
      return commandSysinfo(state);
    case 'whoami':
      return ok(state, [{ kind: 'output', text: 'foundy' }]);
    case 'date':
      return ok(state, [{ kind: 'output', text: new Date().toString() }]);
    case 'neofetch':
      return ok(state, [{ kind: 'output', text: neofetchText(state.theme) }]);
    case 'theme':
      return commandTheme(state, args);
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

export interface CompletionResult {
  /** The full input value to use when exactly one candidate matched. */
  value: string;
  /** Matching candidates (display names with trailing "/" for folders). */
  candidates: string[];
  /** True when Tab resolved a unique completion. */
  completed: boolean;
}

/** Tab completion for command names and paths (first argument onward). */
export function completeInput(fs: FileSystemState, cwd: string, input: string): CompletionResult {
  const leading = input.length - input.trimStart().length;
  const trimmed = input.trimStart();
  if (!trimmed) return { value: input, candidates: [...TERMINAL_COMMANDS], completed: false };

  if (!/\s/.test(trimmed)) {
    const matches = TERMINAL_COMMANDS.filter((command) => command.startsWith(trimmed));
    if (matches.length === 1) {
      return { value: `${' '.repeat(leading)}${matches[0]} `, candidates: matches, completed: true };
    }
    return { value: input, candidates: [...matches], completed: false };
  }

  const lastSpace = trimmed.lastIndexOf(' ');
  const before = trimmed.slice(0, lastSpace + 1);
  const token = trimmed.slice(lastSpace + 1);
  const slash = token.lastIndexOf('/');
  const dirPart = slash >= 0 ? token.slice(0, slash + 1) : '';
  const base = slash >= 0 ? token.slice(slash + 1) : token;
  const lookup = resolvePath(cwd, dirPart || '.');
  const dirNode = getNodeByPath(fs, lookup);
  if (!dirNode || dirNode.type !== 'folder') return { value: input, candidates: [], completed: false };
  const lowered = base.toLowerCase();
  const matches = getChildren(fs, dirNode.id)
    .filter((child) => !child.name.startsWith('.') || base.startsWith('.'))
    .filter((child) => child.name.toLowerCase().startsWith(lowered));
  const display = (node: FSNode) => (node.type === 'folder' ? `${node.name}/` : node.name);
  if (matches.length === 1) {
    const only = matches[0];
    const suffix = only.type === 'folder' ? '/' : ' ';
    return {
      value: `${' '.repeat(leading)}${before}${dirPart}${only.name}${suffix}`,
      candidates: [display(only)],
      completed: true,
    };
  }
  return { value: input, candidates: matches.map(display), completed: false };
}

export { baseName, findChild };
