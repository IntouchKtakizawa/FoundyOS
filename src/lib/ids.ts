let counter = 0;

/** Generate a short, collision-resistant id that works in browsers and tests. */
export function uid(prefix = 'id'): string {
  counter += 1;
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now().toString(36)}-${counter.toString(36)}-${randomPart}`;
}
