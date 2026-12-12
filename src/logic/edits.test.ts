import { describe, expect, it } from 'vitest';
import { maxNudge, remapPattern, setCell, setNudge, subdivisionFor } from './edits';
import { createProject, hitsAt, nextCycleVelocity, VELOCITY } from './project';

const base = () => {
  const p = createProject();
  return { p, pid: p.patterns[0].id };
};

describe('cell cycling', () => {
  it('cycles off → accent → normal → ghost → off', () => {
    expect(nextCycleVelocity(null)).toBe(VELOCITY.accent);
    expect(nextCycleVelocity(VELOCITY.accent)).toBe(VELOCITY.normal);
    expect(nextCycleVelocity(VELOCITY.normal)).toBe(VELOCITY.ghost);
    expect(nextCycleVelocity(VELOCITY.ghost)).toBeNull();
  });

  it('snaps non-tier velocities by band', () => {
    expect(nextCycleVelocity(127)).toBe(VELOCITY.normal);
    expect(nextCycleVelocity(87)).toBe(VELOCITY.ghost);
    expect(nextCycleVelocity(40)).toBeNull();
  });
});

describe('setCell', () => {
  it('adds, updates and clears without mutating input', () => {
    const { p, pid } = base();
    const a = setCell(p, pid, 'kick', 0, 122);
    expect(p.patterns[0].hits).toHaveLength(0);
    expect(hitsAt(a.patterns[0], 'kick', 0)[0].velocity).toBe(122);
    const b = setCell(a, pid, 'kick', 0, 95);
    expect(b.patterns[0].hits).toHaveLength(1);
    expect(b.patterns[0].hits[0].velocity).toBe(95);
    expect(setCell(b, pid, 'kick', 0, null).patterns[0].hits).toHaveLength(0);
  });

  it('returns the same object when nothing changes', () => {
    const { p, pid } = base();
    expect(setCell(p, pid, 'kick', 3, null)).toBe(p);
  });

  it('rejects out-of-range steps', () => {
    const { p, pid } = base();
    expect(() => setCell(p, pid, 'kick', 16, 100)).toThrow(/out of range/);
  });
});

describe('setNudge', () => {
  it('moves a hit early/late within half a step and leaves empty cells alone', () => {
    let p = createProject();
    const pid = p.patterns[0].id;
    p = setCell(p, pid, 'kick', 2, 100);
    expect(maxNudge(p.patterns[0])).toBe(60);
    expect(hitsAt(setNudge(p, pid, 'kick', 2, -17).patterns[0], 'kick', 2)[0].microTimingOffset).toBe(-17);
    expect(hitsAt(setNudge(p, pid, 'kick', 2, 500).patterns[0], 'kick', 2)[0].microTimingOffset).toBe(60);
    expect(setNudge(p, pid, 'kick', 3, 10)).toBe(p);
    expect(() => setNudge(p, pid, 'kick', 99, 10)).toThrow(/out of range/);
  });

  it('moves a flam grace note with its main hit', () => {
    let p = createProject();
    const pid = p.patterns[0].id;
    p = setCell(p, pid, 'snare', 4, 120);
    const pat = p.patterns[0];
    p = { ...p, patterns: [{ ...pat, hits: [...pat.hits, { id: 'g', trackId: 'snare', stepIndex: 4, velocity: 60, microTimingOffset: -20 }] }] };
    const offs = hitsAt(setNudge(p, pid, 'snare', 4, 8).patterns[0], 'snare', 4).map((h) => h.microTimingOffset).sort((a, b) => a - b);
    expect(offs).toEqual([-12, 8]);
    // a drag sets the cell many times: the main hit stays the anchor, so it doesn't run away
    let q = p;
    for (const t of [26, 30, 34, 20]) q = setNudge(q, pid, 'snare', 4, t);
    expect(hitsAt(q.patterns[0], 'snare', 4).map((h) => h.microTimingOffset).sort((a, b) => a - b)).toEqual([0, 20]);
  });
});

describe('remapPattern', () => {
  it('16 → 32 keeps every hit on the grid', () => {
    const { p, pid } = base();
    let q = p;
    for (const s of [0, 3, 8, 15]) q = setCell(q, pid, 'snare', s, 100);
    const r = remapPattern(q, pid, [4, 4], '32');
    expect(r.offGrid).toBe(0);
    expect(r.dropped).toBe(0);
    expect(r.project.patterns[0].hits.map((h) => h.stepIndex).sort((a, b) => a - b)).toEqual([0, 6, 16, 30]);
  });

  it('16 → 16T keeps exact timing as micro offsets', () => {
    const { p, pid } = base();
    const q = setCell(p, pid, 'kick', 1, 100); // tick 120
    const r = remapPattern(q, pid, [4, 4], '16T');
    const h = r.project.patterns[0].hits[0];
    expect(r.offGrid).toBe(1);
    expect(h.stepIndex * 80 + h.microTimingOffset).toBe(120);
  });

  it('drops hits beyond a shorter bar', () => {
    const { p, pid } = base();
    const q = setCell(setCell(p, pid, 'kick', 2, 100), pid, 'kick', 14, 100);
    const r = remapPattern(q, pid, [3, 4], '16');
    expect(r.dropped).toBe(1);
    expect(r.project.patterns[0].hits).toHaveLength(1);
  });

  it('picks a valid subdivision after a meter change', () => {
    expect(subdivisionFor([5, 16], '16T')).toBe('16');
    expect(subdivisionFor([4, 4], '32T')).toBe('32T');
  });
});
