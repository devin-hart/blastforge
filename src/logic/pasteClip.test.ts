import { describe, expect, it } from 'vitest';
import { Midi } from '@tonejs/midi';
import { addSlot } from './arrangement';
import { setCell, setTempo } from './edits';
import { createProject, findPattern, validateProject } from './project';
import { effectiveTempo } from './render';
import { exportMidi } from '../midi/exporter';
import { importMidi } from '../midi/importer';
import { insertClip } from './pasteClip';

/** A 3-bar song at 150 BPM with a kick on step 0 of every bar. */
function song() {
  let p = setTempo(createProject(), 150);
  p = addSlot(addSlot(p, 0), 1);
  for (const s of p.arrangement) p = setCell(p, s.patternId, 'kick', 0, 100);
  return p;
}

/** Clip: 2 different bars at `bpm` (snare, then ride). */
function clipBytes(bpm: number) {
  let c = setTempo(createProject(), bpm);
  c = addSlot(c, 0);
  c = setCell(c, c.arrangement[0].patternId, 'snare', 4, 120);
  c = setCell(c, c.arrangement[1].patternId, 'ride', 0, 90);
  return exportMidi(c);
}

describe('insertClip', () => {
  it('adds the clip after the chosen bar at its own tempo and keeps the rest of the song', () => {
    const p = song();
    const imported = importMidi(clipBytes(200), p, 'clip').project;
    const { project: q, first, count } = insertClip(p, imported, 1, 'Reaper riff');

    expect([first, count]).toEqual([2, 2]);
    expect(q.arrangement.map((s) => s.id).filter((id) => p.arrangement.some((o) => o.id === id))).toEqual(p.arrangement.map((s) => s.id));
    expect(q.arrangement[2].tempo).toBe(200);
    expect(effectiveTempo(q, 3)).toBe(200);
    expect(q.arrangement[4].tempo).toBe(150); // bar after the clip keeps its old tempo
    expect(effectiveTempo(q, 0)).toBe(150);
    expect(q.patterns.length).toBe(p.patterns.length + 2);
    expect(findPattern(q, q.arrangement[2].patternId).name).toBe('Reaper riff 1');
    expect(findPattern(q, q.arrangement[2].patternId).hits.map((h) => [h.trackId, h.stepIndex])).toEqual([['snare', 4]]);
    expect(findPattern(q, q.arrangement[3].patternId).hits.map((h) => h.trackId)).toEqual(['ride']);
    expect(() => validateProject(q)).not.toThrow();
  });

  it('adds no tempo changes when the clip matches the song tempo', () => {
    const p = song();
    const { project: q } = insertClip(p, importMidi(clipBytes(150), p, 'clip').project, 2, 'x');
    expect(q.arrangement.map((s) => s.tempo)).toEqual([null, null, null, null, null]);
  });

  it('appends rows for notes the kit does not have, without touching existing rows', () => {
    const p = { ...song(), tracks: song().tracks.map((t) => (t.id === 'snare' ? { ...t, mute: true } : t)) };
    const midi = new Midi(clipBytes(150));
    midi.tracks[0].addNote({ midi: 99, ticks: 0, durationTicks: 60, velocity: 0.5 });
    const { project: q } = insertClip(p, importMidi(midi.toArray(), p, 'clip').project, 0, 'x');
    expect(q.tracks.slice(0, p.tracks.length)).toEqual(p.tracks);
    expect(q.tracks.map((t) => t.id)).toContain('note-99');
  });

  it('rejects a missing bar', () => {
    const p = song();
    expect(() => insertClip(p, importMidi(clipBytes(150), p, 'c').project, 9, 'x')).toThrow(/does not exist/);
  });
});
