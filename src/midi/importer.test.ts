import { Midi } from '@tonejs/midi';
import { describe, expect, it } from 'vitest';
import { buildPreset, PRESETS } from '../data/presets';
import { addSlot, replacePatternContent, setSlotRepeats, setSlotTempo } from '../logic/arrangement';
import { remapPattern, setCell, setHumanize } from '../logic/edits';
import { defaultHumanize } from '../logic/humanizer';
import { createProject, findPattern, validateProject } from '../logic/project';
import { exportMidi } from './exporter';
import { chooseSubdivision, importMidi } from './importer';

const notesOf = (bytes: Uint8Array) =>
  new Midi(bytes).tracks.flatMap((t) => t.notes)
    .map((n) => [n.ticks, n.midi, Math.round(n.velocity * 127)])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);

function song() {
  let p = createProject();
  const first = p.patterns[0].id;
  p = replacePatternContent(p, first, buildPreset(PRESETS[0], '16')); // traditional blast
  p = setSlotRepeats(p, 0, 3);
  p = addSlot(p, 0);
  const second = p.arrangement[1].patternId;
  p = replacePatternContent(p, second, buildPreset(PRESETS.find((x) => x.id === 'descending-tom-roll')!, '16')); // has a flam
  p = setSlotTempo(p, 1, 180);
  p = addSlot(p, 1);
  const third = p.arrangement[2].patternId;
  p = remapPattern(p, third, [6, 8], '16').project;
  p = replacePatternContent(p, third, buildPreset(PRESETS.find((x) => x.id === 'atmospheric-6-8')!, '16'));
  return p;
}

describe('chooseSubdivision', () => {
  it('picks the coarsest grid that fits, tolerating humanize drift', () => {
    expect(chooseSubdivision([4, 4], [0, 120, 240])).toBe('16');
    expect(chooseSubdivision([4, 4], [0, 80, 160])).toBe('16T');
    expect(chooseSubdivision([4, 4], [0, 60, 120])).toBe('32');
    expect(chooseSubdivision([4, 4], [0, 40, 120])).toBe('32T');
    expect(chooseSubdivision([4, 4], [3, 118, 245])).toBe('16'); // humanized 16ths stay 16ths
    expect(chooseSubdivision([4, 4], [])).toBe('16');
  });
});

describe('importMidi', () => {
  it('round-trips export → import → export with identical notes', () => {
    const p = song();
    const first = exportMidi(p);
    const imported = importMidi(first, createProject()).project;
    validateProject(imported);
    expect(notesOf(exportMidi(imported))).toEqual(notesOf(first));
  });

  it('round-trips humanized songs (feel kept as micro offsets)', () => {
    let p = song();
    p = setHumanize(p, { kind: 'song' }, { ...defaultHumanize(42), timingDrift: 12, velocityVariance: 20 });
    const first = exportMidi(p);
    const r = importMidi(first, createProject());
    expect(notesOf(exportMidi(r.project))).toEqual(notesOf(first));
    expect(r.project.patterns.some((pat) => pat.hits.some((h) => h.microTimingOffset !== 0))).toBe(true);
  });

  it('rebuilds structure: grids, meters, tempos, repeats', () => {
    const r = importMidi(exportMidi(song()), createProject());
    const { project } = r;
    expect(project.arrangement.map((s) => s.repeats)).toEqual([3, 1, 1]);
    expect(project.arrangement.map((s) => s.tempo)).toEqual([null, 180, null]);
    expect(project.tempo).toBe(210);
    const pats = project.arrangement.map((s) => findPattern(project, s.patternId));
    expect(pats.map((x) => x.subdivision)).toEqual(['16', '16', '16']);
    expect(pats.map((x) => x.timeSignature)).toEqual([[4, 4], [4, 4], [6, 8]]);
    expect(r.barCount).toBe(5);
    // the flam grace note survives as a stacked hit with a negative offset
    expect(pats[1].hits.filter((h) => h.trackId === 'snare' && h.stepIndex === 12).map((h) => h.microTimingOffset).sort((a, b) => a - b)).toEqual([-20, 0]);
  });

  it('scales other PPQs and adds rows for unmapped notes', () => {
    const midi = new Midi();
    midi.header.setTempo(140);
    const track = midi.addTrack();
    track.addNote({ midi: 36, ticks: 0, durationTicks: 60, velocity: 1 });
    track.addNote({ midi: 99, ticks: 480, durationTicks: 60, velocity: 0.5 });
    const r = importMidi(midi.toArray(), createProject(), 'groove.mid');
    expect(r.unmapped).toEqual([99]);
    const row = r.project.tracks.find((t) => t.midiNote === 99)!;
    expect(row).toMatchObject({ id: 'note-99', sampleKey: '' });
    const hits = r.project.patterns[0].hits;
    expect(hits.find((h) => h.trackId === 'note-99')).toMatchObject({ stepIndex: 4, velocity: 63 });
    expect(r.project.tempo).toBe(140);
    expect(r.project.title).toBe('groove');
  });

  it('scales a 96-PPQ file to 480', () => {
    // Hand-built SMF: format 0, 1 track, 96 PPQ; kick at 0, snare one quarter later.
    const track = [0x00, 0x99, 36, 100, 0x30, 0x89, 36, 0, 0x30, 0x99, 38, 90, 0x30, 0x89, 38, 0, 0x00, 0xff, 0x2f, 0x00];
    const bytes = new Uint8Array([
      0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0, 96,
      0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, track.length, ...track,
    ]);
    const hits = importMidi(bytes, createProject()).project.patterns[0].hits;
    expect(hits.map((h) => [h.trackId, h.stepIndex, h.velocity, h.microTimingOffset])).toEqual([
      ['kick', 0, 100, 0],
      ['snare', 4, 90, 0],
    ]);
  });

  it('snaps a note that rounds past the bar end to the next bar', () => {
    let p = createProject();
    p = setCell(p, p.patterns[0].id, 'kick', 0, 100);
    p = addSlot(p, 0);
    p = setCell(p, p.arrangement[1].patternId, 'snare', 0, 100);
    const pat = findPattern(p, p.arrangement[1].patternId);
    p = { ...p, patterns: p.patterns.map((x) => (x.id === pat.id ? { ...x, hits: x.hits.map((h) => ({ ...h, microTimingOffset: -5 })) } : x)) };
    const imported = importMidi(exportMidi(p), createProject()).project;
    const second = findPattern(imported, imported.arrangement[1].patternId);
    expect(second.hits[0]).toMatchObject({ trackId: 'snare', stepIndex: 0, microTimingOffset: -5 });
  });

  it('rejects files with no notes', () => {
    expect(() => importMidi(new Midi().toArray(), createProject())).toThrow(/no notes/);
  });
});
