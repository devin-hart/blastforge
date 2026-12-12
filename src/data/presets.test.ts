import { describe, expect, it } from 'vitest';
import { defaultTracks } from './drumMaps';
import { buildPreset, PRESETS } from './presets';
import { stepsCount } from '../logic/timing';

const trackIds = new Set(defaultTracks().map((t) => t.id));
const steps = (hits: { trackId: string; stepIndex: number }[], track: string) =>
  hits.filter((h) => h.trackId === track).map((h) => h.stepIndex).sort((a, b) => a - b);

describe('presets', () => {
  it('has the 8 SPEC presets', () => {
    expect(PRESETS).toHaveLength(8);
  });

  for (const preset of PRESETS) {
    for (const sub of preset.subdivisions) {
      it(`${preset.name} @ ${sub} is valid`, () => {
        const c = buildPreset(preset, sub);
        const n = stepsCount(c.timeSignature, c.subdivision)!;
        expect(c.hits.length).toBeGreaterThan(0);
        for (const h of c.hits) {
          expect(trackIds.has(h.trackId)).toBe(true);
          expect(h.stepIndex).toBeGreaterThanOrEqual(0);
          expect(h.stepIndex).toBeLessThan(n);
          expect(h.velocity).toBeGreaterThanOrEqual(1);
          expect(h.velocity).toBeLessThanOrEqual(127);
        }
      });
    }
  }

  it('Traditional Blast alternates kick/snare with china on 1', () => {
    const c = buildPreset(PRESETS[0], '32');
    expect(c.subdivision).toBe('32');
    expect(steps(c.hits, 'kick')).toEqual(Array.from({ length: 16 }, (_, i) => i * 2));
    expect(steps(c.hits, 'snare')).toEqual(Array.from({ length: 16 }, (_, i) => i * 2 + 1));
    expect(c.hits.filter((h) => h.trackId === 'snare').map((h) => h.velocity).slice(0, 2)).toEqual([118, 102]);
    expect(c.hits.find((h) => h.trackId === 'china')).toMatchObject({ stepIndex: 0, velocity: 127 });
  });

  it('falls back to the default grid when the current one is unsupported', () => {
    expect(buildPreset(PRESETS[0], '16T').subdivision).toBe('16');
  });

  it('6/8 preset is 12 steps at 16ths', () => {
    const c = buildPreset(PRESETS.find((p) => p.id === 'atmospheric-6-8')!, '32');
    expect(c.timeSignature).toEqual([6, 8]);
    expect(stepsCount(c.timeSignature, c.subdivision)).toBe(12);
  });

  it('Tom Roll has a flam grace note before the snare on step 12', () => {
    const c = buildPreset(PRESETS.find((p) => p.id === 'descending-tom-roll')!, '16');
    const at12 = c.hits.filter((h) => h.trackId === 'snare' && h.stepIndex === 12);
    expect(at12.map((h) => h.microTimingOffset).sort((a, b) => a - b)).toEqual([-20, 0]);
  });
});
