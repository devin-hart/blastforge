import { describe, expect, it } from 'vitest';
import { buildPreset, PRESETS } from '../data/presets';
import { replacePatternContent } from '../logic/arrangement';
import { createProject } from '../logic/project';
import { CLIP_MAGIC, decodeMidiClip, encodeMidiClip } from './clipboard';
import { exportMidi } from './exporter';

const song = () => {
  const p = createProject();
  return replacePatternContent(p, p.patterns[0].id, buildPreset(PRESETS[0], '16'));
};

describe('Reaper clipboard clip', () => {
  it('round-trips the exported bytes exactly', () => {
    const bytes = exportMidi(song());
    const text = encodeMidiClip(bytes, 'Blast\nTitle');
    expect(text.startsWith(`${CLIP_MAGIC} 1\nBlast Title\n`)).toBe(true);
    expect(text.split('\n').slice(2).every((l) => l.length <= 76)).toBe(true);
    expect(decodeMidiClip(text)).toEqual({ title: 'Blast Title', bytes });
  });

  it('survives CRLF line endings (Wine / Windows clipboard)', () => {
    const bytes = exportMidi(song());
    expect(decodeMidiClip(encodeMidiClip(bytes, 'x').replace(/\n/g, '\r\n')).bytes).toEqual(bytes);
  });

  it('rejects other clipboard text', () => {
    expect(() => decodeMidiClip('hello')).toThrow(/not hold a BlastForge clip/);
    expect(() => decodeMidiClip(`${CLIP_MAGIC} 9\nx\nAAAA`)).toThrow(/version 9/);
    expect(() => decodeMidiClip(`${CLIP_MAGIC} 1\nx\nAAAA`)).toThrow(/no MIDI header/);
  });
});
