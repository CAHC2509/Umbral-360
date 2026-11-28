import { describe, expect, it } from 'vitest';
import { COALESCE_MS, createHistory, record, redo, undo } from './history';

describe('editor history', () => {
  it('undoes and redoes separate edits', () => {
    let history = createHistory('a');
    history = record(history, 'b', 1_000);
    history = record(history, 'c', 5_000);
    history = undo(history);
    expect(history.present).toBe('b');
    history = undo(history);
    expect(history.present).toBe('a');
    history = redo(history);
    expect(history.present).toBe('b');
  });

  it('groups rapid changes such as a drag into one step', () => {
    let history = createHistory(0);
    history = record(history, 1, 1_000);
    for (let step = 2; step <= 30; step++) history = record(history, step, 1_000 + step * 16);
    expect(history.present).toBe(30);
    expect(undo(history).present).toBe(0);
  });

  it('starts a new step after a pause', () => {
    let history = createHistory(0);
    history = record(history, 1, 1_000);
    history = record(history, 2, 1_000 + COALESCE_MS + 1);
    expect(undo(history).present).toBe(1);
  });

  it('drops the redo stack after a new edit', () => {
    let history = record(record(createHistory('a'), 'b', 1_000), 'c', 9_000);
    history = undo(history);
    history = record(history, 'd', 20_000);
    expect(redo(history).present).toBe('d');
  });

  it('ignores no-op changes and empty stacks', () => {
    const history = createHistory('a');
    expect(record(history, 'a', 1)).toBe(history);
    expect(undo(history)).toBe(history);
    expect(redo(history)).toBe(history);
  });
});
