import { Midi } from '@tonejs/midi';
import { describe, expect, it } from 'vitest';
import { buildPreset, PRESETS } from '../data/presets';
import { exportMidi } from '../midi/exporter';
import { importMidi } from '../midi/importer';
import { addSlot, replacePatternContent, setSlotPattern, setSlotRepeats, setSlotTempo } from './arrangement';
import { remapPattern, setHumanize, toggleMute } from './edits';
import { defaultHumanize } from './humanizer';
import { createProject } from './project';
import { decodeShare, encodeShare, fromCompact, SHARE_VERSION, toCompact } from './share';

const notesOf = (bytes: Uint8Array) =>
  new Midi(bytes).tracks.flatMap((t) => t.notes).map((n) => [n.ticks, n.midi, Math.round(n.velocity * 127)]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);

/** Everything except generated ids. */
function shape(p: ReturnType<typeof createProject>) {
  const pat = new Map(p.patterns.map((x, i) => [x.id, i]));
  return {
    ...p,
    patterns: p.patterns.map(({ id: _id, hits, ...rest }) => ({ ...rest, hits: hits.map(({ id: _h, ...h }) => h) })),
    arrangement: p.arrangement.map(({ id: _id, patternId, ...rest }) => ({ ...rest, pattern: pat.get(patternId) })),
  };
}

function song() {
  let p = createProject();
  p = replacePatternContent(p, p.patterns[0].id, buildPreset(PRESETS[0], '16'));
  p = setSlotRepeats(p, 0, 4);
  p = addSlot(p, 0);
  p = replacePatternContent(p, p.arrangement[1].patternId, buildPreset(PRESETS.find((x) => x.id === 'descending-tom-roll')!, '16'));
  p = setSlotTempo(p, 1, 180);
  p = addSlot(p, 1);
  p = remapPattern(p, p.arrangement[2].patternId, [7, 8], '16').project;
  p = setHumanize(p, { kind: 'song' }, defaultHumanize(77));
  p = setHumanize(p, { kind: 'pattern', patternId: p.arrangement[1].patternId }, { ...defaultHumanize(5), lockRepeats: true, bias: -3 });
  p = toggleMute(p, 'china');
  return { ...p, title: 'Shared — Ψ test' };
}

describe('share links', () => {
  it('round-trips a song exactly (minus ids)', async () => {
    const p = song();
    const hash = await encodeShare(p);
    expect(hash).toMatch(/^#s=[A-Za-z0-9_-]+$/);
    const back = await decodeShare(hash);
    expect(shape(back)).toEqual(shape(p));
    expect(notesOf(exportMidi(back))).toEqual(notesOf(exportMidi(p)));
  });

  it('stores the default track list as 0 and keeps custom rows', async () => {
    expect(toCompact(createProject()).k).toBe(0);
    expect(toCompact(createProject()).f).toBeUndefined();
    // a song with an unmapped note row (as produced by import)
    const midi = new Midi();
    const t = midi.addTrack();
    t.addNote({ midi: 36, ticks: 0, durationTicks: 60, velocity: 1 });
    t.addNote({ midi: 99, ticks: 240, durationTicks: 60, velocity: 0.5 });
    const imported = importMidi(midi.toArray(), createProject()).project;
    const c = toCompact(imported);
    expect(Array.isArray(c.k) && c.k[c.k.length - 1]).toEqual(['note-99', 'Note 99', 99, '']);
    expect(shape(await decodeShare(await encodeShare(imported)))).toEqual(shape(imported));
  });

  it('leaves unused patterns out of links', async () => {
    let p = song();
    p = setSlotPattern(p, 1, p.arrangement[0].patternId); // bar 2's own pattern becomes unused
    expect(p.patterns).toHaveLength(3);
    const back = await decodeShare(await encodeShare(p));
    expect(back.patterns).toHaveLength(2);
    expect(notesOf(exportMidi(back))).toEqual(notesOf(exportMidi(p)));
  });

  it('is much shorter than the raw project', async () => {
    const p = song();
    expect((await encodeShare(p)).length).toBeLessThan(JSON.stringify(p).length / 4);
  });

  it('rejects damaged, cut-off and newer links with clear messages', async () => {
    const hash = await encodeShare(song());
    await expect(decodeShare(hash.slice(0, hash.length - 12))).rejects.toThrow(/damaged or was cut off/);
    await expect(decodeShare('#s=@@@')).rejects.toThrow(/invalid characters/);
    await expect(decodeShare('#s=')).rejects.toThrow(/empty/);
    await expect(decodeShare('#other')).rejects.toThrow(/Not a BlastForge share link/);
    const c = toCompact(song());
    expect(() => fromCompact({ ...c, v: SHARE_VERSION + 1 })).toThrow(/newer version/);
    expect(() => fromCompact({ ...c, a: [[9, 1, 0]] })).toThrow(/missing pattern 9/);
    expect(() => fromCompact({ ...c, p: [[...c.p[0].slice(0, 5), [99, 0, 100, 0]] as never, ...c.p.slice(1)] })).toThrow(/unknown track 99/);
    expect(() => fromCompact({ ...c, p: [[...c.p[0].slice(0, 5), [0, 999, 100, 0]] as never, ...c.p.slice(1)] })).toThrow(/Invalid project/);
  });
});
