/**
 * Presets added 2026-12-16 (SPEC §10, second table). Same shape as the originals in presets.ts.
 * Positions are written per beat where the preset supports more than one grid.
 */
import type { Subdivision } from '../types/sequencer';
import { stepsPerBeat } from '../logic/timing';
import type { Preset } from './presets';

type Hit = readonly [trackId: string, step: number, velocity: number, micro?: number];
type Vel = number | ((step: number, i: number) => number);

const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const on = (track: string, steps: number[], vel: Vel): Hit[] =>
  steps.map((s, i) => [track, s, typeof vel === 'number' ? vel : vel(s, i)] as const);
/** Steps that start a quarter-note beat. */
const beats = (n: number, sub: Subdivision) => range(n).filter((s) => s % stepsPerBeat(sub) === 0);
const even = (n: number) => range(n).filter((s) => s % 2 === 0);
const odd = (n: number) => range(n).filter((s) => s % 2 === 1);
/** Velocity rising evenly from `from` to `to` across `count` hits. */
const ramp = (from: number, to: number, count: number) => (_: number, i: number) =>
  Math.round(from + ((to - from) * i) / Math.max(1, count - 1));

export const MORE_PRESETS: Preset[] = [
  // ---------- Blast Beat ----------
  {
    id: 'gravity-blast', name: 'Gravity Blast', category: 'Blast Beat',
    feel: 'snare buzzing on every 32nd, the fastest blast; kick on 8ths underneath',
    subdivisions: ['32'], timeSignature: [4, 4],
    build: (n) => [
      ...on('snare', range(n), (s) => (s % 2 === 0 ? 116 : 92)),
      ...on('kick', range(n).filter((s) => s % 4 === 0), 110),
      ['china', 0, 127],
    ],
  },
  {
    id: 'double-bass-blast', name: 'Double-Bass Blast', category: 'Blast Beat',
    feel: 'traditional blast with the kick on every step: a solid wall',
    subdivisions: ['16', '32'], timeSignature: [4, 4],
    build: (n, sub) => [
      ...on('kick', range(n), (s) => (s % stepsPerBeat(sub) === 0 ? 118 : 104)),
      ...on('snare', odd(n), (_, i) => (i % 2 === 0 ? 118 : 104)),
      ...on('ride', even(n), (s) => (s % stepsPerBeat(sub) === 0 ? 108 : 92)),
      ['china', 0, 127],
    ],
  },
  {
    id: 'snare-led-blast', name: 'Snare-Led Blast', category: 'Blast Beat',
    feel: 'snare on the beat, kick between, crash on every beat: washy and huge',
    subdivisions: ['16', '32'], timeSignature: [4, 4],
    build: (n, sub) => [
      ...on('snare', even(n), (s) => (s % stepsPerBeat(sub) === 0 ? 122 : 108)),
      ...on('kick', odd(n), 110),
      ...on('crash', beats(n, sub), 112),
    ],
  },
  // ---------- Double Bass ----------
  {
    id: 'gallop', name: 'Gallop', category: 'Double Bass',
    feel: 'kick "da-da-dum" (8th + two 16ths) every beat; snare on 2 and 4',
    subdivisions: ['16'], timeSignature: [4, 4],
    build: () => [
      ...on('kick', [0, 4, 8, 12].flatMap((b) => [b, b + 2, b + 3]), (s) => (s % 4 === 0 ? 118 : 106)),
      ...on('snare', [4, 12], 124),
      ...on('china', [0, 4, 8, 12], 116),
    ],
  },
  {
    id: 'reverse-gallop', name: 'Reverse Gallop', category: 'Double Bass',
    feel: 'kick "dum-da-da" (two 16ths + 8th) every beat; snare on 2 and 4',
    subdivisions: ['16'], timeSignature: [4, 4],
    build: () => [
      ...on('kick', [0, 4, 8, 12].flatMap((b) => [b, b + 1, b + 2]), (s) => (s % 4 === 0 ? 118 : 106)),
      ...on('snare', [4, 12], 124),
      ...on('ride', [0, 4, 8, 12], 108),
    ],
  },
  {
    id: 'triplet-double-bass', name: 'Triplet Double Bass', category: 'Double Bass',
    feel: 'rolling triplet kicks, snare on 2 and 4: a swinging, thundering feel',
    subdivisions: ['16T'], timeSignature: [4, 4],
    build: (n) => [
      ...on('kick', range(n), (s) => (s % 6 === 0 ? 118 : 102)),
      ...on('snare', [6, 18], 124),
      ...on('ride', [0, 6, 12, 18], 108),
      ['crash', 0, 120],
    ],
  },
  {
    id: 'kick-bursts', name: 'Kick Bursts', category: 'Double Bass',
    feel: 'short 16th kick bursts on beats 1 and 3, backbeat snare: punchy',
    subdivisions: ['16'], timeSignature: [4, 4],
    build: () => [
      ...on('kick', [0, 1, 2, 3, 8, 9, 10, 11], (s) => (s % 4 === 0 ? 120 : 104)),
      ...on('snare', [4, 12], 124),
      ...on('ride', even(16), (s) => (s % 4 === 0 ? 106 : 90)),
      ['crash', 0, 120],
    ],
  },
  // ---------- Groove ----------
  {
    id: 'd-beat', name: 'D-Beat', category: 'Groove',
    feel: 'crusty punk drive: kick, snare, kick-kick, snare',
    subdivisions: ['16'], timeSignature: [4, 4],
    build: () => [
      ...on('kick', [0, 6, 8], 116),
      ...on('snare', [4, 12], 124),
      ...on('crash', even(16), (s) => (s % 4 === 0 ? 110 : 94)),
    ],
  },
  {
    id: 'rock-drive', name: 'Rock Drive', category: 'Groove',
    feel: 'straight mid-tempo beat with closed hats: verses, riffs that breathe',
    subdivisions: ['16'], timeSignature: [4, 4],
    build: () => [
      ...on('kick', [0, 8, 10], 114),
      ...on('snare', [4, 12], 122),
      ...on('hat_closed', even(16).filter((s) => s !== 14), (s) => (s % 4 === 0 ? 104 : 86)),
      ['hat_open', 14, 100],
    ],
  },
  {
    id: 'tom-groove', name: 'Tom Groove', category: 'Groove',
    feel: 'pounding floor tom instead of cymbals: tribal, war-march feel',
    subdivisions: ['16'], timeSignature: [4, 4],
    build: () => [
      ...on('tom_floor', even(16), (s) => (s % 4 === 0 ? 120 : 100)),
      ...on('kick', [0, 8], 118),
      ...on('snare', [4, 12], 122),
      ...on('tom_high', [14, 15], 108),
    ],
  },
  // ---------- Slow / Atmospheric ----------
  {
    id: 'doom-half-time', name: 'Doom Half-Time', category: 'Slow / Atmospheric',
    feel: 'one snare per bar on beat 3, slow ride: heavy and dragging',
    subdivisions: ['16'], timeSignature: [4, 4],
    build: () => [
      ['kick', 0, 120],
      ['kick', 6, 100],
      ['crash', 0, 118],
      ['snare', 8, 124],
      ...on('ride', [4, 8, 12], 100),
    ],
  },
  {
    id: 'funeral-crawl', name: 'Funeral Crawl', category: 'Slow / Atmospheric',
    feel: 'almost nothing: crash and kick on 1, snare on 3, a floor tom echo',
    subdivisions: ['8', '16'], timeSignature: [4, 4],
    build: (_, sub) => {
      const b = stepsPerBeat(sub);
      return [['kick', 0, 120], ['crash', 0, 122], ['snare', 2 * b, 118], ['tom_floor', 3 * b, 96]];
    },
  },
  {
    id: 'waltz-3-4', name: '3/4 Waltz', category: 'Slow / Atmospheric',
    feel: 'three beats per bar: kick on 1, snare on 2 and 3: melancholy sway',
    subdivisions: ['16', '8'], timeSignature: [3, 4],
    build: (n, sub) => {
      const b = stepsPerBeat(sub);
      return [['kick', 0, 120], ['crash', 0, 116], ['snare', b, 112], ['snare', 2 * b, 98], ...on('ride', beats(n, sub), 100)];
    },
  },
  {
    id: 'tribal-12-8', name: '12/8 Tribal Toms', category: 'Slow / Atmospheric',
    feel: 'toms in long groups of three, ritual and hypnotic',
    subdivisions: ['16'], timeSignature: [12, 8],
    build: () => [
      ...on('tom_floor', [0, 6, 12, 18], 120),
      ...on('tom_mid', [3, 9, 15, 21], 100),
      ...on('kick', [0, 12], 118),
      ...on('tom_high', [22, 23], 106),
    ],
  },
  // ---------- Fill ----------
  {
    id: 'snare-roll-build', name: 'Snare Roll Build', category: 'Fill',
    feel: 'a bar of 16th snares getting louder, kick on the beats: leads into a new part',
    subdivisions: ['16'], timeSignature: [4, 4],
    build: () => [...on('snare', range(16), ramp(60, 127, 16)), ...on('kick', [0, 4, 8, 12], 110)],
  },
  {
    id: 'snare-roll-32', name: '32nd Snare Roll', category: 'Fill',
    feel: '16th snares that double to 32nds halfway, rising: urgent build',
    subdivisions: ['32'], timeSignature: [4, 4],
    build: () => {
      const steps = [...even(16), ...range(16).map((s) => s + 16)];
      return [...on('snare', steps, ramp(70, 127, steps.length)), ...on('kick', [0, 8, 16, 24], 110)];
    },
  },
  {
    id: 'unison-stops', name: 'Unison Stops', category: 'Fill',
    feel: 'everything hits together three times (3-3-2), then a quick snare pickup',
    subdivisions: ['16'], timeSignature: [4, 4],
    build: () => [
      ...[0, 6, 12].flatMap((s) => [['kick', s, 124], ['snare', s, 124], ['crash', s, 124]] as Hit[]),
      ...on('snare', [14, 15], 112),
    ],
  },
  {
    id: 'ending-hit', name: 'Ending Hit', category: 'Fill',
    feel: 'one big hit on beat 1 and silence: the last bar of a song or section',
    subdivisions: ['16', '8', '32'], timeSignature: [4, 4],
    build: () => [['kick', 0, 127], ['snare', 0, 124], ['crash', 0, 127], ['china', 0, 120]],
  },
  {
    id: 'tom-triplet-run', name: 'Tom Triplet Run', category: 'Fill',
    feel: 'triplets rolling down the toms to the snare',
    subdivisions: ['16T'], timeSignature: [4, 4],
    build: () => [
      ...on('tom_high', range(6), (s) => (s === 0 ? 120 : 106)),
      ...on('tom_mid', range(6).map((s) => s + 6), (s) => (s === 6 ? 120 : 106)),
      ...on('tom_floor', range(6).map((s) => s + 12), (s) => (s === 12 ? 120 : 108)),
      ...on('snare', range(6).map((s) => s + 18), ramp(108, 127, 6)),
      ...on('kick', [0, 6, 12, 18], 112),
    ],
  },
  {
    id: 'half-bar-tom-fill', name: 'Half-Bar Tom Fill', category: 'Fill',
    feel: 'two beats of plain groove, then two beats down the toms',
    subdivisions: ['16'], timeSignature: [4, 4],
    build: () => [
      ['kick', 0, 116], ['snare', 4, 122], ...on('ride', [0, 2, 4, 6], 100),
      ...on('tom_high', [8, 9], 116), ...on('tom_mid', [10, 11], 116), ...on('tom_floor', [12, 13, 14, 15], (s) => (s === 12 ? 122 : 110)),
      ...on('kick', [8, 12], 112),
    ],
  },
];
