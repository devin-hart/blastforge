import { Midi } from '@tonejs/midi';
import { describe, expect, it } from 'vitest';
import { remapPattern, setCell } from '../logic/edits';
import { createProject } from '../logic/project';
import { DRUM_CHANNEL, exportMidi, NOTE_LENGTH_TICKS } from './exporter';

function sample() {
  let p = createProject();
  const pid = p.patterns[0].id;
  for (let s = 0; s < 16; s += 2) p = setCell(p, pid, 'kick', s, 122);
  for (let s = 1; s < 16; s += 2) p = setCell(p, pid, 'snare', s, s % 4 === 1 ? 118 : 102);
  p = setCell(p, pid, 'china', 0, 127);
  p = setCell(p, pid, 'hat_closed', 3, 65);
  return { p, pid };
}

describe('exportMidi', () => {
  it('writes a parseable Type 1 file with exact ticks, notes, velocities', () => {
    const { p } = sample();
    const midi = new Midi(exportMidi(p));
    expect(midi.header.ppq).toBe(480);
    expect(midi.header.tempos[0].bpm).toBeCloseTo(210, 3);
    expect(midi.header.timeSignatures[0].timeSignature).toEqual([4, 4]);
    const drum = midi.tracks.find((t) => t.notes.length > 0)!;
    expect(drum.channel).toBe(DRUM_CHANNEL);
    expect(drum.notes).toHaveLength(18);
    const got = drum.notes
      .map((n) => [n.ticks, n.midi, Math.round(n.velocity * 127), n.durationTicks])
      .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const want = [
      ...Array.from({ length: 8 }, (_, i) => [i * 240, 36, 122, NOTE_LENGTH_TICKS]),
      ...Array.from({ length: 8 }, (_, i) => [120 + i * 240, 38, i % 2 === 0 ? 118 : 102, NOTE_LENGTH_TICKS]),
      [0, 52, 127, NOTE_LENGTH_TICKS],
      [360, 42, 65, NOTE_LENGTH_TICKS],
    ].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    expect(got).toEqual(want);
  });

  it('preserves every velocity 1–127 exactly', () => {
    let p = createProject();
    const pid = p.patterns[0].id;
    p = remapPattern(p, pid, [4, 4], '32T').project; // 48 steps
    for (let v = 1; v <= 127; v++) {
      const step = (v - 1) % 48;
      const track = ['kick', 'snare', 'ride'][Math.floor((v - 1) / 48)];
      p = setCell(p, pid, track, step, v);
    }
    const notes = new Midi(exportMidi(p)).tracks.flatMap((t) => t.notes);
    const vels = notes.map((n) => Math.round(n.velocity * 127)).sort((a, b) => a - b);
    expect(vels).toEqual(Array.from({ length: 127 }, (_, i) => i + 1));
  });

  it('writes micro offsets and clamps negative ticks to 0', () => {
    let p = createProject();
    const pid = p.patterns[0].id;
    p = setCell(p, pid, 'kick', 0, 100);
    p = setCell(p, pid, 'snare', 4, 100);
    const pat = p.patterns[0];
    p = {
      ...p,
      patterns: [{
        ...pat,
        hits: pat.hits.map((h) => ({ ...h, microTimingOffset: h.trackId === 'kick' ? -10 : 7 })),
      }],
    };
    const ticks = new Midi(exportMidi(p)).tracks.flatMap((t) => t.notes).map((n) => n.ticks).sort((a, b) => a - b);
    expect(ticks).toEqual([0, 487]);
  });

  it('can exclude muted tracks', () => {
    const { p } = sample();
    const muted = { ...p, tracks: p.tracks.map((t) => (t.id === 'kick' ? { ...t, mute: true } : t)) };
    expect(new Midi(exportMidi(muted)).tracks.flatMap((t) => t.notes)).toHaveLength(18);
    expect(new Midi(exportMidi(muted, { excludeMuted: true })).tracks.flatMap((t) => t.notes)).toHaveLength(10);
  });
});

describe('exportMidi arrangement', () => {
  it('writes repeats, slot tempo changes and meter changes', async () => {
    const { addSlot, setSlotRepeats, setSlotTempo } = await import('../logic/arrangement');
    let p = createProject();
    p = setCell(p, p.patterns[0].id, 'kick', 0, 122);
    p = setSlotRepeats(p, 0, 2);
    p = addSlot(p, 0);
    const second = p.arrangement[1].patternId;
    p = remapPattern(p, second, [6, 8], '16').project;
    p = setCell(p, second, 'snare', 0, 100);
    p = setSlotTempo(p, 1, 120);
    const midi = new Midi(exportMidi(p));
    const notes = midi.tracks.flatMap((t) => t.notes).map((n) => [n.ticks, n.midi]);
    expect(notes).toEqual([[0, 36], [1920, 36], [3840, 38]]);
    expect(midi.header.tempos.map((t) => [t.ticks, Math.round(t.bpm)])).toEqual([[0, 210], [3840, 120]]);
    expect(midi.header.timeSignatures.map((t) => [t.ticks, t.timeSignature])).toEqual([[0, [4, 4]], [3840, [6, 8]]]);
  });
});
