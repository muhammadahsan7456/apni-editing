import { describe, expect, it } from 'vitest';
import { createHistory, pushHistory, redo, undo, HISTORY_LIMIT } from '../../src/engine/history';

describe('history', () => {
  it('undoes and redoes', () => {
    let h = createHistory(1);
    h = pushHistory(h, 2);
    h = pushHistory(h, 3);
    h = undo(h);
    expect(h.present).toBe(2);
    h = redo(h);
    expect(h.present).toBe(3);
    h = undo(undo(h));
    h = pushHistory(h, 9);
    expect(h.future).toHaveLength(0);
  });
  it('caps history length', () => {
    let h = createHistory(0);
    for (let i = 1; i <= HISTORY_LIMIT + 20; i++) h = pushHistory(h, i);
    expect(h.past.length).toBe(HISTORY_LIMIT);
  });
});
