import { describe, expect, it } from 'vitest';
import {
  copyName,
  addSlot, deleteSlot, ensureSlots, renameSlotPattern, selectionAfterDelete, duplicateSlot, fillRow, fillSteps, moveSlot, patternUses, removeUnusedPatterns, renamePattern,
  setSlotPattern, unusedPatterns, setSlotRepeats, setSlotTempo,
} from './arrangement';
import { remapPattern, setCell } from './edits';
import { createProject, findPattern } from './project';

const rowSteps = (p: ReturnType<typeof createProject>, pid: string, track: string) =>
  findPattern(p, pid).hits.filter((h) => h.trackId === track).map((h) => h.stepIndex).sort((a, b) => a - b);

describe('slots', () => {
  it('ensureSlots appends empty bars matching the last bar', () => {
    let p = createProject();
    p = { ...p, patterns: [{ ...p.patterns[0], timeSignature: [6, 8], subdivision: '16' }] };
    const q = ensureSlots(p, 3);
    expect(q.arrangement).toHaveLength(4);
    const pats = q.arrangement.map((s) => findPattern(q, s.patternId));
    expect(new Set(pats.map((x) => x.id)).size).toBe(4);
    expect(pats.slice(1).every((x) => x.hits.length === 0 && x.timeSignature[0] === 6)).toBe(true);
    expect(ensureSlots(q, 2)).toBe(q);
    expect(() => ensureSlots(q, -1)).toThrow();
  });

  it('adds an empty slot inheriting meter/grid', () => {
    let p = createProject();
    p = remapPattern(p, p.patterns[0].id, [6, 8], '16').project;
    p = addSlot(p, 0);
    expect(p.arrangement).toHaveLength(2);
    const added = findPattern(p, p.arrangement[1].patternId);
    expect(added.timeSignature).toEqual([6, 8]);
    expect(added.hits).toHaveLength(0);
    expect(added.name).toBe('Pattern 2');
  });

  it('duplicates as an independent copy', () => {
    let p = createProject();
    const pid = p.patterns[0].id;
    p = setCell(p, pid, 'kick', 0, 122);
    p = setSlotRepeats(p, 0, 4);
    p = duplicateSlot(p, 0);
    const copyId = p.arrangement[1].patternId;
    expect(copyId).not.toBe(pid);
    expect(p.arrangement[1].repeats).toBe(4);
    p = setCell(p, copyId, 'snare', 4, 95);
    expect(findPattern(p, pid).hits).toHaveLength(1);
    expect(findPattern(p, copyId).hits).toHaveLength(2);
    expect(findPattern(p, copyId).hits[0].id).not.toBe(findPattern(p, pid).hits[0].id);
  });

  it('reorders, clamps repeats/tempo, and refuses to delete the last slot', () => {
    let p = addSlot(createProject(), 0);
    const [a, b] = p.arrangement.map((s) => s.id);
    p = moveSlot(p, 0, 1);
    expect(p.arrangement.map((s) => s.id)).toEqual([b, a]);
    expect(moveSlot(p, 1, 1)).toBe(p);
    p = setSlotRepeats(p, 0, 999);
    expect(p.arrangement[0].repeats).toBe(64);
    p = setSlotTempo(p, 0, 180);
    expect(p.arrangement[0].tempo).toBe(180);
    p = setSlotTempo(p, 0, null);
    expect(p.arrangement[0].tempo).toBeNull();
    p = deleteSlot(p, 0);
    expect(p.arrangement).toHaveLength(1);
    expect(p.patterns).toHaveLength(2); // the deleted bar's pattern stays as unused
    expect(unusedPatterns(p)).toHaveLength(1);
    expect(() => deleteSlot(p, 0)).toThrow(/only bar/);
  });

  it('keeps the same bar selected after deleting another one', () => {
    expect(selectionAfterDelete(2, 0)).toBe(1); // earlier bar removed: selection shifts left with its bar
    expect(selectionAfterDelete(2, 3)).toBe(2); // later bar removed: unchanged
    expect(selectionAfterDelete(2, 2)).toBe(1); // selected bar removed: the one before it
    expect(selectionAfterDelete(0, 0)).toBe(0);
  });

  it('renames the pattern a song bar plays', () => {
    let p = addSlot(createProject(), 0);
    p = renameSlotPattern(p, 1, '  Outro  ');
    expect(findPattern(p, p.arrangement[1].patternId).name).toBe('Outro');
    expect(findPattern(p, p.arrangement[0].patternId).name).not.toBe('Outro');
    expect(renameSlotPattern(p, 1, '   ')).toBe(p); // blank keeps the old name
  });

  it('links slots to a shared pattern without deleting the old one', () => {
    let p = addSlot(createProject(), 0);
    const first = p.arrangement[0].patternId;
    const second = p.arrangement[1].patternId;
    p = setSlotPattern(p, 1, first);
    expect(p.arrangement[1].patternId).toBe(first);
    expect(patternUses(p, first)).toBe(2);
    expect(unusedPatterns(p).map((x) => x.id)).toEqual([second]);
    // switching back is possible because the pattern is still there
    p = setSlotPattern(p, 1, second);
    expect(unusedPatterns(p)).toEqual([]);
  });

  it('removes unused patterns only when asked', () => {
    let p = addSlot(createProject(), 0);
    p = setSlotPattern(p, 1, p.arrangement[0].patternId);
    const cleaned = removeUnusedPatterns(p);
    expect(cleaned.patterns).toHaveLength(1);
    expect(removeUnusedPatterns(cleaned)).toBe(cleaned);
  });

  it('renames, ignoring blank names', () => {
    let p = createProject();
    const pid = p.patterns[0].id;
    p = renamePattern(p, pid, '  Intro Blast ');
    expect(findPattern(p, pid).name).toBe('Intro Blast');
    expect(renamePattern(p, pid, '   ')).toBe(p);
  });
});

describe('fillRow', () => {
  it('computes fill steps per subdivision', () => {
    const p = createProject();
    expect(fillSteps(p.patterns[0], 'quarters')).toEqual([0, 4, 8, 12]);
    const t = remapPattern(p, p.patterns[0].id, [4, 4], '16T').project;
    expect(fillSteps(t.patterns[0], 'quarters')).toEqual([0, 6, 12, 18]);
  });

  it('sets the row exactly, keeping existing velocities', () => {
    let p = createProject();
    const pid = p.patterns[0].id;
    p = setCell(p, pid, 'kick', 0, 127);
    p = setCell(p, pid, 'kick', 1, 60);
    p = setCell(p, pid, 'snare', 3, 95);
    p = fillRow(p, pid, 'kick', 'even');
    expect(rowSteps(p, pid, 'kick')).toEqual([0, 2, 4, 6, 8, 10, 12, 14]);
    expect(findPattern(p, pid).hits.find((h) => h.trackId === 'kick' && h.stepIndex === 0)!.velocity).toBe(127);
    expect(findPattern(p, pid).hits.find((h) => h.trackId === 'kick' && h.stepIndex === 2)!.velocity).toBe(95);
    expect(rowSteps(p, pid, 'snare')).toEqual([3]);
    p = fillRow(p, pid, 'kick', 'clear');
    expect(rowSteps(p, pid, 'kick')).toEqual([]);
    expect(fillRow(p, pid, 'kick', 'clear')).toBe(p);
  });

  it('copies are named "X copy", "X copy 2", … never "X copy copy"', () => {
    let p = createProject();
    const first = findPattern(p, p.arrangement[0].patternId).name;
    p = duplicateSlot(p, 0); // copy of the original
    p = duplicateSlot(p, 1); // copy of the copy
    p = duplicateSlot(p, 0); // another copy of the original
    const names = p.arrangement.map((s) => findPattern(p, s.patternId).name);
    expect(names).toEqual([first, `${first} copy 3`, `${first} copy`, `${first} copy 2`]);
    expect(copyName(p, 'drums-ok copy copy copy')).toBe('drums-ok copy');
  });
});
