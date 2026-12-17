import { describe, expect, it } from 'vitest';
import { buildPreset, PRESETS } from '../data/presets';
import { previewProject } from './preview';
import { renderProject } from './render';
import { addSlot, setSlotTempo } from './arrangement';
import { createProject, validateProject } from './project';

describe('previewProject', () => {
  it('plays only the preset, at the selected bar’s tempo, without changing the song', () => {
    let song = createProject();
    song = addSlot(song, 0);
    song = setSlotTempo(song, 1, 96);
    const before = JSON.stringify(song);
    const content = buildPreset(PRESETS.find((p) => p.id === 'gallop')!, '16');
    const p = previewProject(song, 1, content);
    expect(p.tempo).toBe(96);
    expect(p.arrangement).toHaveLength(1);
    expect(() => validateProject(p)).not.toThrow();
    expect(renderProject(p).notes).toHaveLength(content.hits.length);
    expect(JSON.stringify(song)).toBe(before);
  });

  it('throws for a bar that does not exist', () => {
    expect(() => previewProject(createProject(), 3, buildPreset(PRESETS[0], '16'))).toThrow(/bar 4/);
  });
});
