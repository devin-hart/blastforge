import { expect, it } from 'vitest';
import { PRESETS, buildPreset } from '../data/presets';
import { createProject } from '../logic/project';
import { defaultHumanize, HUMANIZE_LIMITS } from '../logic/humanizer';
import { exportMidi } from './exporter';
import { importMidi } from './importer';
it('maxed humanize at 250 BPM re-imports on the 16th grid', () => {
  const base = createProject();
  const pat = { ...base.patterns[0], ...buildPreset(PRESETS[0], '16') };
  const p = { ...base, tempo: 250, patterns: [pat], humanize: { ...defaultHumanize(7), timingDrift: HUMANIZE_LIMITS.timingDrift, bias: 0 } };
  const back = importMidi(exportMidi(p), createProject(), 'x.mid').project;
  expect(back.patterns.map((q) => q.subdivision)).toEqual(['16']);
});
