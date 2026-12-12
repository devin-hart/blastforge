import { describe, expect, it } from 'vitest';
import { setCell, setTempo } from './edits';
import { createStore } from './history';
import { createProject } from './project';

describe('store history', () => {
  it('undoes and redoes edits', () => {
    const s = createStore(createProject());
    s.dispatch((p) => setTempo(p, 180));
    s.dispatch((p) => setTempo(p, 240));
    s.undo();
    expect(s.get().tempo).toBe(180);
    s.undo();
    expect(s.get().tempo).toBe(210);
    expect(s.canUndo()).toBe(false);
    s.redo();
    expect(s.get().tempo).toBe(180);
  });

  it('collapses a grouped gesture into one undo step', () => {
    const s = createStore(createProject());
    const pid = s.get().patterns[0].id;
    for (let i = 0; i < 8; i++) s.dispatch((p) => setCell(p, pid, 'kick', i, 122), 'paint');
    s.endGroup();
    expect(s.get().patterns[0].hits).toHaveLength(8);
    s.undo();
    expect(s.get().patterns[0].hits).toHaveLength(0);
  });

  it('ignores no-op edits and clears redo on new edits', () => {
    const s = createStore(createProject());
    s.dispatch((p) => p);
    expect(s.canUndo()).toBe(false);
    s.dispatch((p) => setTempo(p, 200));
    s.undo();
    s.dispatch((p) => setTempo(p, 190));
    expect(s.canRedo()).toBe(false);
  });
});

describe('cancelGroup', () => {
  it('discards an open preview group and nothing else', () => {
    const s = createStore(createProject());
    s.dispatch((p) => setTempo(p, 200));
    s.dispatch((p) => setTempo(p, 150), 'preview');
    s.dispatch((p) => setTempo(p, 140), 'preview');
    s.cancelGroup('preview');
    expect(s.get().tempo).toBe(200);
    s.cancelGroup('preview'); // no-op once closed
    expect(s.get().tempo).toBe(200);
    s.undo();
    expect(s.get().tempo).toBe(210);
  });
});
