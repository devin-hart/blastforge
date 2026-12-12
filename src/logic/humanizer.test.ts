import { describe, expect, it } from 'vitest';
import type { HumanizeParams } from '../types/sequencer';
import { addSlot, setSlotRepeats } from './arrangement';
import { remapPattern, setCell, setHumanize } from './edits';
import { clippedGaussian, defaultHumanize, driftLimit, humanizeHit, msToTicks } from './humanizer';
import { createProject, findPattern } from './project';
import { renderProject } from './render';

const P = (over: Partial<HumanizeParams> = {}): HumanizeParams => ({ ...defaultHumanize(1234), ...over });

function blast(sub: '16' | '32' = '16') {
  let p = createProject();
  const pid = p.patterns[0].id;
  if (sub === '32') p = remapPattern(p, pid, [4, 4], '32').project;
  const n = sub === '32' ? 32 : 16;
  for (let s = 0; s < n; s++) {
    p = setCell(p, pid, 'kick', s, 110);
    p = setCell(p, pid, 'ride', s, 100);
    if (s % 2) p = setCell(p, pid, 'snare', s, 120);
  }
  return { p, pid };
}

describe('clippedGaussian', () => {
  it('is deterministic, bounded, and centred', () => {
    const vals = Array.from({ length: 4000 }, (_, i) => clippedGaussian(`k${i}`, 10));
    expect(vals.every((v) => v >= -10 && v <= 10 && Number.isInteger(v))).toBe(true);
    expect(clippedGaussian('same', 10)).toBe(clippedGaussian('same', 10));
    const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
    expect(Math.abs(mean)).toBeLessThan(0.3);
    // σ = limit/2 → ~68% within ±5
    const within = vals.filter((v) => Math.abs(v) <= 5).length / vals.length;
    expect(within).toBeGreaterThan(0.6);
    expect(within).toBeLessThan(0.8);
    expect(clippedGaussian('x', 0)).toBe(0);
  });
});

describe('humanizeHit', () => {
  const pattern = () => createProject().patterns[0];

  it('sets drift in ms (same feel at any tempo), capped at 1/4 step', () => {
    const p16 = pattern();
    const p32 = { ...p16, subdivision: '32' as const };
    const p32t = { ...p16, subdivision: '32T' as const };
    // 125 BPM: 1 ms = 1 tick
    expect(msToTicks(1, 125)).toBe(1);
    expect(driftLimit(P({ timingDrift: 15 }), p16, 125)).toBe(15);
    expect(driftLimit(P({ timingDrift: 15 }), p32, 125)).toBe(15);
    expect(driftLimit(P({ timingDrift: 15 }), p32t, 125)).toBe(10); // ¼ of 40 ticks
    // 250 BPM: 15 ms = 30 ticks; 16th cap is 30, 32nd cap 15
    expect(driftLimit(P({ timingDrift: 15 }), p16, 250)).toBe(30);
    expect(driftLimit(P({ timingDrift: 15 }), p32, 250)).toBe(15);
    expect(driftLimit(P({ timingDrift: 3 }), p32, 250)).toBe(6);
  });

  it('keeps offsets within limits (plus bias)', () => {
    const pat = { ...pattern(), subdivision: '32' as const };
    const params = P({ timingDrift: 15, velocityVariance: 25, bias: -4, flamGuard: false }); // at 125 BPM: ticks = ms
    for (let i = 0; i < 500; i++) {
      const o = humanizeHit(params, pat, { id: `h${i}`, trackId: 'kick', stepIndex: i % 32, velocity: 90, microTimingOffset: 0 }, { slotIndex: i, repeatIndex: 0, bpm: 125 });
      expect(o.tick - params.bias).toBeGreaterThanOrEqual(-15);
      expect(o.tick - params.bias).toBeLessThanOrEqual(15);
      expect(Math.abs(o.velocity)).toBeLessThanOrEqual(25);
    }
  });

  it('protects accents to ±3', () => {
    const params = P({ velocityVariance: 25 });
    for (let i = 0; i < 300; i++) {
      const o = humanizeHit(params, pattern(), { id: `a${i}`, trackId: 'snare', stepIndex: 0, velocity: 122, microTimingOffset: 0 }, { slotIndex: i, repeatIndex: 0, bpm: 125 });
      expect(Math.abs(o.velocity)).toBeLessThanOrEqual(3);
    }
  });
});

describe('humanized render', () => {
  it('is non-destructive and reproducible per seed', () => {
    const { p } = blast();
    const h = setHumanize(p, { kind: 'song' }, P());
    expect(h.patterns[0].hits).toBe(p.patterns[0].hits);
    const a = renderProject(h).notes.map((n) => [n.tick, n.velocity]);
    expect(renderProject(h).notes.map((n) => [n.tick, n.velocity])).toEqual(a);
    const plain = renderProject(p).notes.map((n) => [n.tick, n.velocity]);
    expect(a).not.toEqual(plain);
    const reroll = setHumanize(p, { kind: 'song' }, P({ seed: 99 }));
    expect(renderProject(reroll).notes.map((n) => [n.tick, n.velocity])).not.toEqual(a);
  });

  it('flam guard keeps same-step hits within 8 ms, but not locked together', () => {
    const { p } = blast('32');
    const h = setHumanize(p, { kind: 'song' }, P({ timingDrift: 15, flamGuard: true }));
    const byStep = new Map<string, number[]>();
    for (const n of renderProject(h).notes) {
      const k = `${n.repeatIndex}:${n.stepIndex}`;
      byStep.set(k, [...(byStep.get(k) ?? []), n.tick]);
    }
    const maxSpread = 2 * msToTicks(4, h.tempo);
    const spreads = [...byStep.values()].map((ticks) => Math.max(...ticks) - Math.min(...ticks));
    for (const s of spreads) expect(s).toBeLessThanOrEqual(maxSpread);
    expect(Math.max(...spreads)).toBeGreaterThan(2); // drums actually drift apart a little
  });

  it('flam guard preserves deliberate flam spacing', () => {
    let { p, pid } = blast();
    const pat = findPattern(p, pid);
    p = { ...p, patterns: [{ ...pat, hits: [...pat.hits, { id: 'grace', trackId: 'snare', stepIndex: 3, velocity: 60, microTimingOffset: -20 }] }] };
    const h = setHumanize(p, { kind: 'song' }, P({ timingDrift: 15, velocityVariance: 0 }));
    const at3 = renderProject(h).notes.filter((n) => n.stepIndex === 3 && n.trackId === 'snare');
    const grace = at3.find((n) => n.velocity <= 63)!;
    const main = at3.find((n) => n.velocity > 100)!;
    expect(main.tick - grace.tick).toBeGreaterThanOrEqual(19);
    expect(main.tick - grace.tick).toBeLessThanOrEqual(21);
  });

  it('depends on hit content and position, not generated ids', () => {
    const { p, pid } = blast();
    const h = setHumanize(p, { kind: 'song' }, P({ timingDrift: 10, velocityVariance: 20 }));
    const renamed = { ...h, patterns: h.patterns.map((x) => (x.id === pid ? { ...x, hits: x.hits.map((hit, i) => ({ ...hit, id: `other-${i}` })) } : x)) };
    const slotRenamed = { ...renamed, arrangement: renamed.arrangement.map((s) => ({ ...s, id: `${s.id}-x` })) };
    const ticks = (q: typeof h) => renderProject(q).notes.map((n) => [n.tick, n.velocity]);
    expect(ticks(slotRenamed)).toEqual(ticks(h));
  });

  it('repeats differ unless lockRepeats', () => {
    let { p } = blast();
    p = setSlotRepeats(p, 0, 2);
    const offsets = (params: HumanizeParams) => {
      const notes = renderProject(setHumanize(p, { kind: 'song' }, params)).notes;
      const rep = (r: number) => notes.filter((n) => n.repeatIndex === r).map((n) => [n.tick - r * 1920, n.velocity]);
      return [rep(0), rep(1)];
    };
    const [a, b] = offsets(P());
    expect(a).not.toEqual(b);
    const [c, d] = offsets(P({ lockRepeats: true }));
    expect(c).toEqual(d);
  });

  it('pattern settings override song settings', () => {
    let { p, pid } = blast();
    p = addSlot(p, 0);
    p = setHumanize(p, { kind: 'song' }, P({ velocityVariance: 20 }));
    p = setHumanize(p, { kind: 'pattern', patternId: pid }, P({ velocityVariance: 0, timingDrift: 0, bias: 0 }));
    const first = renderProject(p).notes.filter((n) => n.slotIndex === 0);
    expect(first.every((n) => n.tick % 120 === 0)).toBe(true);
    expect(first.filter((n) => n.trackId === 'kick').every((n) => n.velocity === 110)).toBe(true);
  });
});
