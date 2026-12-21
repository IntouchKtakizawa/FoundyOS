export interface ErrorEntry {
  id: string;
  message: string;
  source: 'error' | 'unhandledrejection' | 'app';
  time: number;
}

const MAX_ENTRIES = 20;
let entries: ErrorEntry[] = [];
let counter = 0;
let installed = false;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function push(message: string, source: ErrorEntry['source']) {
  counter += 1;
  const entry: ErrorEntry = {
    id: `err-${Date.now()}-${counter}`,
    message: message.slice(0, 400),
    source,
    time: Date.now(),
  };
  entries = [entry, ...entries].slice(0, MAX_ENTRIES);
  emit();
}

/** Record an application error, for example an app render failure. */
export function recordError(message: string): void {
  push(message, 'app');
}

export function getErrors(): ErrorEntry[] {
  return entries;
}

export function clearErrors(): void {
  entries = [];
  emit();
}

export function subscribeErrors(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Attach global listeners once. Safe to call more than once. */
export function installErrorLogging(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  window.addEventListener('error', (event) => {
    if (event.message) push(event.message, 'error');
  });
  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason;
    const message = reason instanceof Error ? reason.message : typeof reason === 'string' ? reason : 'Unhandled rejection';
    push(message, 'unhandledrejection');
  });
}

/** Test hook: clear entries and reset the install flag. */
export function resetErrorLogForTests(): void {
  entries = [];
  counter = 0;
  installed = false;
  listeners.clear();
}
