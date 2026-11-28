export type History<T> = { past: T[]; present: T; future: T[]; lastChange: number };

export const COALESCE_MS = 600;
export const HISTORY_LIMIT = 100;

export function createHistory<T>(present: T): History<T> {
  return { past: [], present, future: [], lastChange: 0 };
}

export function record<T>(history: History<T>, next: T, now: number): History<T> {
  if (Object.is(next, history.present)) return history;
  const coalesce = history.past.length > 0 && now - history.lastChange < COALESCE_MS;
  return {
    past: coalesce ? history.past : [...history.past, history.present].slice(-HISTORY_LIMIT),
    present: next,
    future: [],
    lastChange: now,
  };
}

export function undo<T>(history: History<T>): History<T> {
  const previous = history.past.at(-1);
  if (previous === undefined) return history;
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future],
    lastChange: 0,
  };
}

export function redo<T>(history: History<T>): History<T> {
  const [next, ...rest] = history.future;
  if (next === undefined) return history;
  return { past: [...history.past, history.present], present: next, future: rest, lastChange: 0 };
}
