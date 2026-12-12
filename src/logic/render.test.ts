import { describe, expect, it } from 'vitest';
import { setCell, toggleMute } from './edits';
import { createProject } from './project';
import { renderProject, tickToSeconds } from './render';

describe('renderProject', () => {
  it('places hits at step × ticksPerStep and converts to seconds', () => {
    let p = createProject(); // 210 bpm, 4/4, 16ths
    const pid = p.patterns[0].id;
    p = setCell(p, pid, 'kick', 0, 122);
    p = setCell(p, pid, 'snare', 4, 95);
    const r = renderProject(p);
    expect(r.notes.map((n) => n.tick)).toEqual([0, 480]);
    expect(r.notes[1].time).toBeCloseTo(60 / 210, 9);
    expect(r.totalTicks).toBe(1920);
    expect(r.totalSeconds).toBeCloseTo((4 * 60) / 210, 9);
  });

  it('expands repeats and honours slot tempo changes', () => {
    let p = createProject();
    const pid = p.patterns[0].id;
    p = setCell(p, pid, 'kick', 0, 122);
    p = {
      ...p,
      arrangement: [
        { ...p.arrangement[0], repeats: 2 },
        { id: 'slot-2', patternId: pid, repeats: 1, tempo: 105 },
      ],
    };
    const r = renderProject(p);
    expect(r.notes.map((n) => n.tick)).toEqual([0, 1920, 3840]);
    expect(r.tempos).toEqual([{ tick: 0, bpm: 210 }, { tick: 3840, bpm: 105 }]);
    expect(r.totalSeconds).toBeCloseTo((8 * 60) / 210 + (4 * 60) / 105, 9);
  });

  it('applies mute/solo for playback but not export by default', () => {
    let p = createProject();
    const pid = p.patterns[0].id;
    p = setCell(setCell(p, pid, 'kick', 0, 122), pid, 'snare', 4, 95);
    p = toggleMute(p, 'kick');
    expect(renderProject(p).notes).toHaveLength(2);
    expect(renderProject(p, { audibleOnly: true }).notes).toHaveLength(1);
    expect(renderProject(p, { excludeMuted: true }).notes).toHaveLength(1);
  });

  it('tickToSeconds handles tempo boundaries', () => {
    const tempos = [{ tick: 0, bpm: 120 }, { tick: 960, bpm: 60 }];
    expect(tickToSeconds(960, tempos)).toBeCloseTo(1, 9);
    expect(tickToSeconds(1440, tempos)).toBeCloseTo(2, 9);
  });
});

describe('secondsToTick', () => {
  it('inverts tickToSeconds across tempo changes', async () => {
    const { secondsToTick } = await import('./render');
    const tempos = [{ tick: 0, bpm: 120 }, { tick: 960, bpm: 60 }];
    for (const t of [0, 240, 960, 1200, 3000]) {
      expect(secondsToTick(tickToSeconds(t, tempos), tempos)).toBeCloseTo(t, 6);
    }
  });
});

describe('single-slot render + locate', () => {
  it('renders one slot from tick 0 with its effective tempo', async () => {
    const { locateTick } = await import('./render');
    let p = createProject();
    const pid = p.patterns[0].id;
    p = setCell(p, pid, 'kick', 0, 122);
    p = {
      ...p,
      arrangement: [
        { ...p.arrangement[0], repeats: 2, tempo: 180 },
        { id: 's2', patternId: pid, repeats: 1, tempo: null },
      ],
    };
    const r = renderProject(p, { slotIndex: 1 });
    expect(r.tempos).toEqual([{ tick: 0, bpm: 180 }]);
    expect(r.notes.map((n) => n.tick)).toEqual([0]);
    expect(r.notes[0].slotIndex).toBe(1);
    const full = renderProject(p);
    expect(locateTick(full.slots, 2000)).toEqual({ slotIndex: 0, repeatIndex: 1, tickInBar: 80 });
    expect(locateTick(full.slots, 3840)).toEqual({ slotIndex: 1, repeatIndex: 0, tickInBar: 0 });
    expect(locateTick(full.slots, 99999)).toBeNull();
  });

  it('renders a range of slots with the right tempos', () => {
    let p = createProject();
    const pid = p.patterns[0].id;
    p = setCell(p, pid, 'kick', 0, 100);
    p = {
      ...p,
      arrangement: [
        { id: 'a', patternId: pid, repeats: 1, tempo: 150 },
        { id: 'b', patternId: pid, repeats: 2, tempo: null },
        { id: 'c', patternId: pid, repeats: 1, tempo: 200 },
        { id: 'd', patternId: pid, repeats: 1, tempo: null },
      ],
    };
    const r = renderProject(p, { slotRange: [1, 2] });
    expect(r.slots.map((x) => [x.slotIndex, x.startTick])).toEqual([[1, 0], [2, 3840]]);
    expect(r.notes.map((n) => [n.slotIndex, n.tick])).toEqual([[1, 0], [1, 1920], [2, 3840]]);
    expect(r.tempos).toEqual([{ tick: 0, bpm: 150 }, { tick: 3840, bpm: 200 }]);
    // a range starting on a slot with its own tempo begins at that tempo
    expect(renderProject(p, { slotRange: [2, 3] }).tempos).toEqual([{ tick: 0, bpm: 200 }]);
    expect(() => renderProject(p, { slotRange: [3, 9] })).toThrow(/does not exist/);
  });
});
