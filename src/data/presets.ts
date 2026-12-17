/**
 * Factory presets (SPEC §10). Each builds pattern content for a given subdivision.
 * Step indices are 0-based. "Ride/Hat" choices use Ride.
 */
import type { Hit, Pattern, Subdivision, TimeSignature } from '../types/sequencer';
import { newId } from '../logic/project';
import { stepsCount, stepsPerBeat } from '../logic/timing';
import { MORE_PRESETS } from './morePresets';

type PresetHit = readonly [trackId: string, step: number, velocity: number, micro?: number];

export type PresetCategory = 'Blast Beat' | 'Double Bass' | 'Groove' | 'Slow / Atmospheric' | 'Fill';
export const PRESET_CATEGORIES: PresetCategory[] = ['Blast Beat', 'Double Bass', 'Groove', 'Slow / Atmospheric', 'Fill'];

export interface Preset {
  id: string;
  name: string;
  category: PresetCategory;
  /** One line for non-drummers: what it sounds like / where it fits. */
  feel: string;
  /** Subdivisions the preset supports; first is the default when the current grid isn't supported. */
  subdivisions: Subdivision[];
  timeSignature: TimeSignature;
  build: (steps: number, sub: Subdivision) => ReadonlyArray<PresetHit>;
}

const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const isBeat = (s: number, sub: Subdivision) => s % stepsPerBeat(sub) === 0;

const CORE_PRESETS: Preset[] = [
  {
    id: 'traditional-blast', name: 'Traditional Blast', category: 'Blast Beat',
    feel: 'the classic: kick and snare alternating fast under a ride',
    subdivisions: ['16', '32'], timeSignature: [4, 4],
    build: (n, sub) => [
      ...range(n).filter((s) => s % 2 === 0).flatMap((s) => [
        ['kick', s, 112] as const,
        ['ride', s, isBeat(s, sub) ? 108 : 92] as const,
      ]),
      ...range(n).filter((s) => s % 2 === 1).map((s, i) => ['snare', s, i % 2 === 0 ? 118 : 102] as const),
      ['china', 0, 127],
    ],
  },
  {
    id: 'hammer-blast', name: 'Hammer Blast', category: 'Blast Beat',
    feel: 'kick, snare and cymbal all together on every step: relentless',
    subdivisions: ['16', '32'], timeSignature: [4, 4],
    build: (n, sub) => range(n).flatMap((s) => {
      const v = isBeat(s, sub) ? 127 : 105;
      return [['kick', s, v], ['snare', s, v], ['ride', s, v]] as const;
    }),
  },
  {
    id: 'bomb-blast', name: 'Bomb Blast', category: 'Blast Beat',
    feel: 'kick on every step, snare and ride on every other: dense and pummeling',
    subdivisions: ['16', '32'], timeSignature: [4, 4],
    build: (n, sub) => [
      ...range(n).map((s) => ['kick', s, 110] as const),
      ...range(n).filter((s) => s % 2 === 0).flatMap((s) => [
        ['snare', s, isBeat(s, sub) ? 120 : 108] as const,
        ['ride', s, isBeat(s, sub) ? 108 : 94] as const,
      ]),
    ],
  },
  {
    id: 'euro-skank-blast', name: 'Euro / Skank Blast', category: 'Blast Beat',
    feel: 'alternating blast with a slower ride: a bit looser and lighter',
    subdivisions: ['16', '32'], timeSignature: [4, 4],
    build: (n, sub) => [
      ...range(n).filter((s) => s % 2 === 0).map((s) => ['kick', s, 112] as const),
      ...range(n).filter((s) => s % 2 === 1).map((s) => ['snare', s, 112] as const),
      ...range(n).filter((s) => s % 4 === 0).map((s) => ['ride', s, isBeat(s, sub) ? 110 : 96] as const),
    ],
  },
  {
    id: 'classic-skank', name: 'Classic Skank Beat', category: 'Groove',
    feel: 'kick on the beat, snare on the off-beat: the bouncy thrash/punk beat',
    subdivisions: ['16'], timeSignature: [4, 4],
    build: () => [
      ...[0, 4, 8, 12].map((s) => ['kick', s, 115] as const),
      ...[2, 6, 10, 14].map((s) => ['snare', s, 120] as const),
      ...range(16).filter((s) => s % 2 === 0).map((s) => ['ride', s, s % 4 === 0 ? 108 : 92] as const),
    ],
  },
  {
    id: 'atmospheric-6-8', name: '6/8 Atmospheric Tremolo', category: 'Slow / Atmospheric',
    feel: 'sparse 6/8 pulse that leaves room for tremolo riffs',
    subdivisions: ['16'], timeSignature: [6, 8],
    build: () => [
      ['kick', 0, 118],
      ['crash', 0, 120],
      ['ride', 0, 100],
      ['ride', 6, 100],
      ['snare', 6, 124],
      ['snare', 11, 60],
    ],
  },
  {
    id: 'mid-tempo-stomp', name: 'Mid-Tempo Stomp', category: 'Double Bass',
    feel: 'constant 16th kicks, snare on 2 and 4, china on the beats',
    subdivisions: ['16'], timeSignature: [4, 4],
    build: () => [
      ...range(16).map((s) => ['kick', s, s % 4 === 0 ? 118 : 104] as const),
      ...[4, 12].map((s) => ['snare', s, 124] as const),
      ...[0, 4, 8, 12].map((s) => ['china', s, 118] as const),
    ],
  },
  {
    id: 'descending-tom-roll', name: 'Descending Tom Roll', category: 'Fill',
    feel: 'down the toms to a snare flam and crash: classic end-of-section fill',
    subdivisions: ['16'], timeSignature: [4, 4],
    build: () => [
      ...[0, 1, 2, 3].map((s) => ['tom_high', s, s === 0 ? 120 : 108] as const),
      ...[4, 5, 6, 7].map((s) => ['tom_mid', s, s === 4 ? 120 : 108] as const),
      ...[8, 9, 10, 11].map((s) => ['tom_floor', s, s === 8 ? 120 : 110] as const),
      ['snare', 12, 60, -20], // flam grace note
      ...[12, 13, 14, 15].map((s) => ['snare', s, s === 12 ? 124 : 112] as const),
      ['crash', 15, 124],
    ],
  },
];

export const PRESETS: Preset[] = [...CORE_PRESETS, ...MORE_PRESETS];

export function presetSubdivision(preset: Preset, current: Subdivision): Subdivision {
  return preset.subdivisions.includes(current) ? current : preset.subdivisions[0];
}

/** Pattern content for a preset, keeping the current grid when the preset supports it. */
export function buildPreset(preset: Preset, current: Subdivision): Pick<Pattern, 'timeSignature' | 'subdivision' | 'hits'> {
  const subdivision = presetSubdivision(preset, current);
  const steps = stepsCount(preset.timeSignature, subdivision);
  if (steps === null) throw new Error(`Preset ${preset.name}: ${subdivision} does not fit ${preset.timeSignature.join('/')}`);
  const hits: Hit[] = preset.build(steps, subdivision).map(([trackId, stepIndex, velocity, micro]) => ({
    id: newId('h'), trackId, stepIndex, velocity, microTimingOffset: micro ?? 0,
  }));
  return { timeSignature: preset.timeSignature, subdivision, hits };
}
